// The activities' routes (activities.ts reads and writes them): the Compendium search (/api/activities/search), a
// date's activities and the manual ones (/api/days/:date/activities, /api/activities/:id), the minutes of a training
// activity set by hand (/api/days/:date/training-minutes/:code) and each exercise's activity (/api/training-activities).
import type { Express } from 'express'
import { isDate } from '../../shared/dates.ts'
import { activityKcal } from '../../shared/energy.ts'
import { requestEm } from '../platform/request-em.ts'
import { Exercise } from '../training/index.ts'
import { loadWeightLog } from '../body/index.ts'
import { t } from '../../shared/i18n/index.ts'
import { rowId } from '../platform/orm-types.ts'
import { TrainingMinutes } from './entities.ts'
import { byCode, dayActivities, deleteActivity, insertActivity, searchCompendium, trainingInputs } from './activities.ts'

/** Minutes of activity on a day (logged, set by hand, per set): a number from 0 to a day's 1440. */
const isDayMinutes = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1440

export function registerActivityRoutes(app: Express) {
  // ?q= searches all Compendium activities; without it the curated short list.
  app.get('/api/activities/search', (req, res) => {
    res.json(searchCompendium(String(req.query.q ?? '')))
  })

  app.get('/api/days/:date/activities', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const em = requestEm()
    const kg = (await loadWeightLog(em)).current(date)?.kg
    res.json(await dayActivities(em, date, kg, await trainingInputs(em, date)))
  })

  app.post('/api/days/:date/activities', async (req, res) => {
    const { date } = req.params
    const { code, minutes, note = '' } = req.body
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (typeof note !== 'string') return res.status(400).json({ error: 'The note is text.' })
    const activity = byCode.get(code)
    if (!activity) return res.status(400).json({ error: t().activities.unknown })
    if (!isDayMinutes(minutes) || minutes === 0) return res.status(400).json({ error: t().activities.minutes })
    const em = requestEm()
    const kg = (await loadWeightLog(em)).current(date)?.kg
    if (kg === undefined) return res.status(400).json({ error: t().activities.weightFirst })
    const kcal = activityKcal(activity.met, kg, minutes)
    const id = await insertActivity(em, { date, code, minutes, kcal, note })
    res.status(201).json({ id, date, code, minutes, kcal, note })
  })

  app.delete('/api/activities/:id', async (req, res) => {
    // An :id no row can have (abc, 1.5, beyond Postgres's integer) deletes nothing, as SQLite found nothing.
    await deleteActivity(requestEm(), Number(req.params.id))
    res.status(204).end()
  })

  app.put('/api/days/:date/training-minutes/:code', async (req, res) => {
    const { minutes } = req.body
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (!byCode.has(req.params.code)) return res.status(400).json({ error: t().activities.unknown })
    if (!isDayMinutes(minutes)) return res.status(400).json({ error: t().activities.minutes })
    await requestEm().upsert(TrainingMinutes, { date: req.params.date, activityCode: req.params.code, minutes })
    res.status(204).end()
  })

  // Back to done sets × minutes per set.
  app.delete('/api/days/:date/training-minutes/:code', async (req, res) => {
    // Only real dates are stored, so nothing else can be there; Postgres would refuse it or take 'today' for a date.
    if (isDate(req.params.date)) await requestEm().nativeDelete(TrainingMinutes, { date: req.params.date, activityCode: req.params.code })
    res.status(204).end()
  })

  // Per exercise: the activity its sets count as and the minutes per set incl. rest (activityCode null = not counted).
  app.get('/api/training-activities', async (_req, res) => {
    const exercises = await requestEm().find(Exercise, {}, { orderBy: { id: 'asc' } })
    res.json(exercises.map(({ id, activityCode, minutesPerSet }) => ({ exerciseId: id, activityCode: activityCode ?? null, minutesPerSet })))
  })

  app.put('/api/training-activities/:exerciseId', async (req, res) => {
    const exerciseId = Number(req.params.exerciseId)
    const { activityCode, minutesPerSet } = req.body
    if (activityCode !== null && !byCode.has(activityCode)) return res.status(400).json({ error: t().activities.unknown })
    if (!isDayMinutes(minutesPerSet)) return res.status(400).json({ error: t().activities.minutesPerSet })
    // An :exerciseId no row can have changes nothing, as SQLite found nothing; the answer is as before (abc: null).
    const id = rowId(req.params.exerciseId)
    if (id !== undefined) await requestEm().nativeUpdate(Exercise, { id }, { activityCode, minutesPerSet })
    res.json({ exerciseId, activityCode, minutesPerSet })
  })
}
