// The adaptive TDEE in the app: the estimate of energy.ts (adaptiveTdee) over the last 28 days, worked out each time
// it is asked for, and accepting it (or going back to the formula) as a new profile version.
// GET /api/adaptive-tdee/:date, POST /api/adaptive-tdee/:date/accept, POST /api/adaptive-tdee/:date/formula.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { dayActivitiesSync } from './activities/activities.ts'
import { profileOn, saveProfile } from './body.ts'
import { addDays, isDate } from './dates.ts'
import { energyDay } from './day-energy.ts'
import { requestEm } from './request-em.ts'
import { completeDatesSync as completeDates, diaryTotalsSync as diaryTotals } from './diary/diary.ts'
import { adaptiveBase, adaptiveRules, adaptiveTdee } from './energy.ts'
import { weightLogSync } from './weight.ts'
import { t } from './i18n/index.ts'

export const windowDays = 28

/** What the estimate needs per date. */
export type AdaptiveInput = {
  date: string
  intakeKcal: number
  logged: boolean // has diary entries
  complete: boolean
  weightAvg: number | null // mean of the weigh-ins date−6..date without creatine water (weight.ts), null without any
  activityKcal: number // training and manual activities, as the day energy counts them
}

/** Per date from..to (oldest first, every date): intake, logged, complete, 7-day weight average, activity kcal. */
export function adaptiveInputs(db: DatabaseSync, from: string, to: string): AdaptiveInput[] {
  const eaten = diaryTotals(db, from, to)
  const complete = new Set(completeDates(db, from, to))
  const logged = new Set(
    db
      .prepare('SELECT DISTINCT date FROM diary_entries WHERE date BETWEEN ? AND ?')
      .all(from, to)
      .map((row) => String(row.date)),
  )
  const weights = weightLogSync(db)
  return eaten.map((day) => ({
    date: day.date,
    intakeKcal: day.kcal,
    logged: logged.has(day.date),
    complete: complete.has(day.date),
    weightAvg: weights.averageWithoutWater(day.date), // creatine filling up is no surplus, stopping it no deficit
    activityKcal: dayActivitiesSync(db, day.date, weights.current(day.date)?.kg).reduce((sum, a) => sum + (a.kcal ?? 0), 0),
  }))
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
  meanActivityKcal: number | null // daily mean of the window's activity kcal, which the TDEE already holds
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
    meanActivityKcal: result.tdee === null ? null : Math.round(result.meanActivityKcal),
    days: result.days,
    completeDays: result.completeDays,
    weightDays: days.filter((day) => day.weightAvg !== null).length,
    rules: adaptiveRules,
  }
}

/** The suggestion differs from the base in use when they are more than this apart. */
export const suggestAbove = 100

/**
 * The estimate for the 28 days before date (ending yesterday) next to the daily base in force on date. suggestedBase
 * is the base accepting it would give (adaptiveBase with the activity share in force); differs compares that.
 */
export function adaptiveSummary(db: DatabaseSync, date: string) {
  const end = addDays(date, -1)
  const estimate = estimateEnding(adaptiveInputs(db, addDays(end, 1 - windowDays), end), end, firstLoggedDate(db))
  const day = energyDay(db, date)
  const current = day.ready
    ? {
        tdeeMode: day.profile.tdeeMode,
        base: day.base,
        formulaBase: day.formulaBase,
        adaptiveBaseKcal: day.profile.adaptiveBaseKcal,
        adaptiveActivityKcal: day.profile.adaptiveActivityKcal,
        activityShare: day.profile.activityShare,
      }
    : null
  const suggestedBase =
    estimate.tdee === null || current === null
      ? null
      : Math.round(adaptiveBase({ tdee: estimate.tdee, meanActivityKcal: estimate.meanActivityKcal!, activityShare: current.activityShare }))
  const differs = suggestedBase !== null && Math.abs(suggestedBase - current!.base) > suggestAbove
  return { date, estimate, suggestedBase, current, differs }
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
  async function newVersion(date: string, changes: Record<string, unknown>) {
    const em = requestEm()
    const profile = await profileOn(em, date)
    if (!profile) return { error: t().adaptive.profileFirst }
    return saveProfile(em, { ...profile, ...changes, validFrom: date })
  }

  // "Use this estimate": from :date the base is adaptiveBase of the estimate (worked out again here, never taken from
  // the client).
  app.post('/api/adaptive-tdee/:date/accept', async (req, res) => {
    const { date } = req.params
    const { estimate } = adaptiveSummary(db, date)
    if (estimate.tdee === null) return res.status(400).json({ error: t().adaptive.noEstimate })
    const saved = await newVersion(date, { tdeeMode: 'adaptive', adaptiveBaseKcal: estimate.tdee, adaptiveActivityKcal: estimate.meanActivityKcal })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(adaptiveSummary(db, date))
  })

  // "Back to formula": from :date the base is BMR × PAL again (the accepted value stays stored on the version).
  app.post('/api/adaptive-tdee/:date/formula', async (req, res) => {
    const saved = await newVersion(req.params.date, { tdeeMode: 'formula' })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(adaptiveSummary(db, req.params.date))
  })
}
