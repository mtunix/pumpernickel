// Nutrition history and the weekly check-in: per day eaten vs that day's target (the day energy, so each day uses
// the profile version and weight in force then), weekly averages, the adaptive estimate per week, and diet phases.
// GET /api/nutrition-history?from&to, GET /api/check-in/:date.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { adaptiveInputs, adaptiveSummary, estimateEnding, firstLoggedDate, windowDays, type AdaptiveInput } from './adaptive.ts'
import type { Profile } from './body.ts'
import { addDays, isDate, weekOf } from './dates.ts'
import { energyDay, energyDays } from './day-energy.ts'
import { noNutrients, type Eaten as Nutrients } from './diary/rules.ts'
import { supplementAdherenceSync } from './supplements.ts'
import { t } from './i18n/index.ts'

const nutrientKeys = Object.keys(noNutrients) as (keyof Nutrients)[]
const round = (value: number) => Math.round(value)
const round1 = (value: number) => Math.round(value * 10) / 10
const round2 = (value: number) => Math.round(value * 100) / 100

/** The targets of a day: kcal, macros, and the label nutrients' minimum (fibre) or maximum (the others). */
export type DayTargets = {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre: number // at least
  sugar: number // at most
  saturatedFat: number // at most
  salt: number // at most
}

export type HistoryDay = {
  date: string
  logged: boolean // has diary entries
  complete: boolean // marked complete
  eaten: Nutrients
  targets: DayTargets | null // null before the profile and the first weigh-in
  proteinHit: boolean | null // eaten protein reached the target (logged days with a target)
  formulaBase: number | null // BMR × PAL of that day
  base: number | null // the base in use (the accepted estimate in adaptive mode)
}

function historyDays(db: DatabaseSync, from: string, to: string, inputs: AdaptiveInput[]): HistoryDay[] {
  const byDate = new Map(inputs.map((input) => [input.date, input]))
  return energyDays(db, from, to).map((day) => {
    const input = byDate.get(day.date)!
    const targets: DayTargets | null = day.ready
      ? {
          kcal: day.target,
          protein: day.macros.proteinG,
          carbs: day.macros.carbsG,
          fat: day.macros.fatG,
          fibre: day.nutrients.fibreMinG,
          sugar: day.nutrients.sugarMaxG,
          saturatedFat: day.nutrients.saturatedFatMaxG,
          salt: day.nutrients.saltMaxG,
        }
      : null
    return {
      date: day.date,
      logged: input.logged,
      complete: input.complete,
      eaten: day.eaten,
      targets,
      proteinHit: input.logged && targets ? day.eaten.protein >= targets.protein : null,
      formulaBase: day.ready ? day.formulaBase : null,
      base: day.ready ? day.base : null,
    }
  })
}

function mean<T>(items: T[], value: (item: T) => number) {
  return items.length ? items.reduce((sum, item) => sum + value(item), 0) / items.length : null
}

/** Averages per logged day of a week: eaten vs targets, protein days hit, logged and complete days. */
function weekSummary(start: string, end: string, days: HistoryDay[]) {
  const logged = days.filter((day) => day.logged)
  const withTargets = logged.filter((day) => day.targets)
  const average = (pick: (day: HistoryDay) => Nutrients | DayTargets, list: HistoryDay[], digits: (key: string) => number) =>
    list.length
      ? (Object.fromEntries(
          nutrientKeys.map((key) => {
            const value = mean(list, (day) => pick(day)[key])!
            const factor = 10 ** digits(key)
            return [key, Math.round(value * factor) / factor]
          }),
        ) as Nutrients)
      : null
  const digits = (key: string) => (key === 'salt' ? 1 : 0)
  const formulaBase = mean(days.filter((day) => day.formulaBase !== null), (day) => day.formulaBase!)
  const base = mean(days.filter((day) => day.base !== null), (day) => day.base!)
  return {
    start,
    end,
    days: days.length,
    loggedDays: logged.length,
    completeDays: days.filter((day) => day.complete).length,
    proteinDaysHit: logged.filter((day) => day.proteinHit).length,
    eaten: average((day) => day.eaten, logged, digits), // per logged day
    targets: average((day) => day.targets!, withTargets, digits), // the same days' targets
    formulaBase: formulaBase === null ? null : round(formulaBase),
    base: base === null ? null : round(base),
  }
}

export type DietPhase = {
  from: string // valid_from of the first version of the phase
  to: string | null // the day before the next phase, null for the current one
  goal: Profile['goal']
  goalMode: Profile['goalMode']
  ratePct: number
  fixedKcal: number
}

/** Diet phases: the profile versions merged while the goal (and its pace) stays the same. */
export function dietPhases(db: DatabaseSync): DietPhase[] {
  const versions = db
    .prepare('SELECT valid_from AS validFrom, goal, goal_mode AS goalMode, rate_pct AS ratePct, fixed_kcal AS fixedKcal FROM profile ORDER BY valid_from')
    .all() as Pick<Profile, 'validFrom' | 'goal' | 'goalMode' | 'ratePct' | 'fixedKcal'>[]
  const key = (v: (typeof versions)[number]) =>
    v.goal === 'maintain' ? 'maintain' : `${v.goal} ${v.goalMode} ${v.goalMode === 'rate' ? v.ratePct : v.fixedKcal}`
  const phases: DietPhase[] = []
  for (const [i, version] of versions.entries()) {
    if (i > 0 && key(version) === key(versions[i - 1])) continue
    if (phases.length) phases[phases.length - 1].to = addDays(version.validFrom, -1)
    const { validFrom, goal, goalMode, ratePct, fixedKcal } = version
    phases.push({ from: validFrom, to: null, goal, goalMode, ratePct, fixedKcal })
  }
  return phases
}

/** Days, weeks (Mon–Sun, cut to from..to) and the adaptive estimate at the end of each week. */
export function nutritionHistory(db: DatabaseSync, from: string, to: string) {
  const inputs = adaptiveInputs(db, addDays(from, 1 - windowDays), to)
  const firstLogged = firstLoggedDate(db)
  const days = historyDays(db, from, to, inputs)
  const weeks = []
  for (let start = weekOf(from).start; start <= to; start = addDays(start, 7)) {
    const end = addDays(start, 6)
    const inWeek = days.filter((day) => day.date >= start && day.date <= end)
    // A finished week is estimated up to its Sunday, the running one up to the day before `to` (as on the profile page).
    const estimateEnd = end < to ? end : addDays(to, -1)
    weeks.push({ ...weekSummary(start, end, inWeek), adaptive: estimateEnding(inputs, estimateEnd, firstLogged) })
  }
  return { from, to, days, weeks, phases: dietPhases(db) }
}

/** Last week (Mon–Sun before the week of date): weight change vs goal, intake vs target, protein days, adaptive estimate. */
export function checkIn(db: DatabaseSync, date: string) {
  const end = addDays(weekOf(date).start, -1)
  const start = addDays(end, -6)
  const inputs = adaptiveInputs(db, start, end)
  const summary = weekSummary(start, end, historyDays(db, start, end, inputs))
  const day = energyDay(db, end)
  const { weight } = day
  return {
    date,
    week: summary,
    weight: weight
      ? {
          kg: round1(weight.kg),
          asOf: weight.asOf,
          changeKg: weight.changeKg === null ? null : round2(weight.changeKg),
          changePct: weight.changePct === null ? null : round2(weight.changePct),
          water: weight.water && {
            kg: round2(weight.water.kg),
            changeKg: weight.water.changeKg === null ? null : round2(weight.water.changeKg), // without the water
          },
        }
      : null,
    goal: day.ready ? { goal: day.profile.goal, ...day.pace } : null,
    goalWeight: day.ready ? day.goalWeight : null,
    adaptive: adaptiveSummary(db, date),
    supplements: supplementAdherenceSync(db, start, end), // days complete and partial last week
  }
}

export function registerNutritionHistoryRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/nutrition-history', (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD).' })
    if (from < addDays(to, -370)) return res.status(400).json({ error: t().nutritionHistory.atMostAYear })
    res.json(nutritionHistory(db, from, to))
  })

  app.get('/api/check-in/:date', (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(checkIn(db, req.params.date))
  })
}
