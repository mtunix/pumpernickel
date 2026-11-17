// The adaptive TDEE in the app: the estimate of energy.ts (adaptiveTdee) over the last 28 days, worked out each time
// it is asked for, and accepting it (or going back to the formula) as a new profile version.
// GET /api/adaptive-tdee/:date, POST /api/adaptive-tdee/:date/accept, POST /api/adaptive-tdee/:date/formula.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { profileOn, saveProfile } from './body.ts'
import { addDays, isDate } from './dates.ts'
import { completeDates } from './diary/diary.ts'
import { eatenByDate } from './eaten.ts'
import { dayEnergy } from './energy-api.ts'
import { adaptiveRules, adaptiveTdee } from './energy.ts'

export const windowDays = 28

/** What the estimate needs per date. */
export type AdaptiveInput = {
  date: string
  intakeKcal: number
  logged: boolean // has diary entries
  complete: boolean
  weightAvg: number | null // mean of the weigh-ins date−6..date, null without any
}

/** Per date from..to (oldest first, every date): intake, logged, complete, 7-day weight average. A few queries for any range. */
export function adaptiveInputs(db: DatabaseSync, from: string, to: string): AdaptiveInput[] {
  const eaten = eatenByDate(db, from, to)
  const complete = new Set(completeDates(db, from, to))
  const logged = new Set(
    db
      .prepare('SELECT DISTINCT date FROM diary_entries WHERE date BETWEEN ? AND ?')
      .all(from, to)
      .map((row) => String(row.date)),
  )
  const weighIns = db
    .prepare('SELECT date, kg FROM weights WHERE date BETWEEN ? AND ? ORDER BY date')
    .all(addDays(from, -6), to) as { date: string; kg: number }[]
  return eaten.map((day) => {
    const window = weighIns.filter((w) => w.date > addDays(day.date, -7) && w.date <= day.date)
    return {
      date: day.date,
      intakeKcal: day.kcal,
      logged: logged.has(day.date),
      complete: complete.has(day.date),
      weightAvg: window.length ? window.reduce((sum, w) => sum + w.kg, 0) / window.length : null,
    }
  })
}

/** The first date with diary entries or marked complete; the estimate's window never starts before it. */
export function firstLoggedDate(db: DatabaseSync) {
  const row = db
    .prepare(
      `SELECT min(date) AS date FROM (SELECT min(date) AS date FROM diary_entries
                                      UNION ALL SELECT min(date) FROM day_status WHERE complete = 1)`,
    )
    .get()
  return (row?.date as string | null) ?? null
}

export type Estimate = {
  from: string | null // the window, null when nothing was logged by its end
  to: string
  tdee: number | null
  reason: 'tooFewDays' | 'tooFewCompleteDays' | 'tooFewWeights' | null
  meanIntake: number | null
  kgPerWeek: number | null
  days: number
  completeDays: number
  weightDays: number // days with a 7-day weight average
  rules: typeof adaptiveRules
}

/**
 * The estimate over the 28 days up to end (fewer when logging started later), from inputs covering that window.
 * Rounded for the API.
 */
export function estimateEnding(inputs: AdaptiveInput[], end: string, firstLogged: string | null): Estimate {
  const start = addDays(end, 1 - windowDays)
  const from = firstLogged === null || firstLogged > end ? null : firstLogged > start ? firstLogged : start
  const days = from === null ? [] : inputs.filter((day) => day.date >= from && day.date <= end)
  const result = adaptiveTdee(days)
  const round1 = (value: number) => Math.round(value * 100) / 100
  return {
    from,
    to: end,
    tdee: result.tdee === null ? null : Math.round(result.tdee),
    reason: result.tdee === null ? result.reason : null,
    meanIntake: result.tdee === null ? null : Math.round(result.meanIntake),
    kgPerWeek: result.tdee === null ? null : round1(result.kgPerWeek),
    days: result.days,
    completeDays: result.completeDays,
    weightDays: days.filter((day) => day.weightAvg !== null).length,
    rules: adaptiveRules,
  }
}

/** The suggestion differs from the base in use when they are more than this apart. */
export const suggestAbove = 100

/** The estimate for the 28 days before date (ending yesterday) next to the daily base in force on date. */
export function adaptiveSummary(db: DatabaseSync, date: string) {
  const end = addDays(date, -1)
  const estimate = estimateEnding(adaptiveInputs(db, addDays(end, 1 - windowDays), end), end, firstLoggedDate(db))
  const day = dayEnergy(db, date)
  const current = day.ready
    ? {
        tdeeMode: day.profile.tdeeMode,
        base: Math.round(day.base),
        formulaBase: Math.round(day.bmr * day.profile.pal),
        adaptiveBaseKcal: day.profile.adaptiveBaseKcal,
      }
    : null
  const differs = estimate.tdee !== null && current !== null && Math.abs(estimate.tdee - current.base) > suggestAbove
  return { date, estimate, current, differs }
}

export function registerAdaptiveRoutes(app: Express, db: DatabaseSync) {
  // Every route here takes a date.
  app.use('/api/adaptive-tdee/:date', (req, res, next) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    next()
  })

  app.get('/api/adaptive-tdee/:date', (req, res) => {
    res.json(adaptiveSummary(db, req.params.date))
  })

  /** Saves a copy of the settings in force on :date as a new version from :date, with the changes given. */
  function newVersion(date: string, changes: Record<string, unknown>) {
    const profile = profileOn(db, date)
    if (!profile) return { error: 'Set up your profile first.' }
    return saveProfile(db, { ...profile, ...changes, validFrom: date })
  }

  // "Use this estimate": from :date the base is the estimate (worked out again here, never taken from the client).
  app.post('/api/adaptive-tdee/:date/accept', (req, res) => {
    const { date } = req.params
    const { estimate } = adaptiveSummary(db, date)
    if (estimate.tdee === null) return res.status(400).json({ error: 'There is no estimate yet.' })
    const saved = newVersion(date, { tdeeMode: 'adaptive', adaptiveBaseKcal: estimate.tdee })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(adaptiveSummary(db, date))
  })

  // "Back to formula": from :date the base is BMR × PAL again (the accepted value stays stored on the version).
  app.post('/api/adaptive-tdee/:date/formula', (req, res) => {
    const saved = newVersion(req.params.date, { tdeeMode: 'formula' })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(adaptiveSummary(db, req.params.date))
  })
}
