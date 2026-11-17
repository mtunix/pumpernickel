// Nutrition history and the weekly check-in: per day eaten vs that day's target (dayEnergy, so each day uses the
// profile version and weight in force then), weekly averages, the adaptive estimate per week, and diet phases.
// GET /api/nutrition-history?from&to, GET /api/check-in/:date.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { adaptiveInputs, adaptiveSummary, estimateEnding, firstLoggedDate, windowDays, type AdaptiveInput } from './adaptive.ts'
import { weightOn, type Profile } from './body.ts'
import { addDays, weekOf } from './dates.ts'
import { eatenByDate, noNutrients, type Nutrients } from './eaten.ts'
import { dayEnergy, roundNutrients } from './energy-api.ts'
import { kcalPerKg, macroTargets, nutrientTargets } from './energy.ts'

const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
const nutrientKeys = Object.keys(noNutrients) as (keyof Nutrients)[]
const round = (value: number) => Math.round(value)
const round1 = (value: number) => Math.round(value * 10) / 10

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
  return eatenByDate(db, from, to).map(({ date, ...eaten }) => {
    const input = byDate.get(date)!
    const day = dayEnergy(db, date)
    let targets: DayTargets | null = null
    if (day.ready) {
      const macros = macroTargets(day.profile, day.target, day.weight.kg)
      const limits = nutrientTargets(day.profile, day.target)
      targets = {
        kcal: round(day.target),
        protein: round(macros.proteinG),
        carbs: round(macros.carbsG),
        fat: round(macros.fatG),
        fibre: round(limits.fibreMinG),
        sugar: round(limits.sugarMaxG),
        saturatedFat: round(limits.saturatedFatMaxG),
        salt: round1(limits.saltMaxG),
      }
    }
    const rounded = roundNutrients(eaten)
    return {
      date,
      logged: input.logged,
      complete: input.complete,
      eaten: rounded,
      targets,
      proteinHit: input.logged && targets ? rounded.protein >= targets.protein : null,
      formulaBase: day.ready ? round(day.bmr * day.profile.pal) : null,
      base: day.ready ? round(day.base) : null,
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

/** Goal pace per week in % of body weight and kg, signed (losing is negative). */
function goalPace(profile: Profile, kg: number) {
  if (profile.goal === 'maintain') return { pctPerWeek: 0, kgPerWeek: 0 }
  const sign = profile.goal === 'cut' ? -1 : 1
  const kgPerWeek = profile.goalMode === 'rate' ? (profile.ratePct / 100) * kg : (profile.fixedKcal * 7) / kcalPerKg
  const round2 = (value: number) => Math.round(value * 100) / 100
  return { pctPerWeek: round2((sign * kgPerWeek * 100) / kg), kgPerWeek: round2(sign * kgPerWeek) }
}

/** Last week (Mon–Sun before the week of date): weight change vs goal, intake vs target, protein days, adaptive estimate. */
export function checkIn(db: DatabaseSync, date: string) {
  const end = addDays(weekOf(date).start, -1)
  const start = addDays(end, -6)
  const inputs = adaptiveInputs(db, start, end)
  const summary = weekSummary(start, end, historyDays(db, start, end, inputs))
  const weight = weightOn(db, end)
  const energy = dayEnergy(db, end)
  return {
    date,
    week: summary,
    weight: weight
      ? { kg: round1(weight.kg), asOf: weight.asOf, changeKg: weight.changeKg === null ? null : Math.round(weight.changeKg * 100) / 100, changePct: weight.changePct === null ? null : Math.round(weight.changePct * 100) / 100 }
      : null,
    goal: energy.ready ? { goal: energy.profile.goal, ...goalPace(energy.profile, energy.weight.kg) } : null,
    adaptive: adaptiveSummary(db, date),
  }
}

export function registerNutritionHistoryRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/nutrition-history', (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD).' })
    if (from < addDays(to, -370)) return res.status(400).json({ error: 'At most a year at a time.' })
    res.json(nutritionHistory(db, from, to))
  })

  app.get('/api/check-in/:date', (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(checkIn(db, req.params.date))
  })
}
