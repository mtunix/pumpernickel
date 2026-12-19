// Activities: the Compendium search, manual activities per date, and "From training" (done sets → minutes → kcal).
import type { Express } from 'express'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDate, localDate } from '../../shared/dates.ts'
import { activityKcal } from '../../shared/energy.ts'
import { requestEm } from '../platform/request-em.ts'
import { trainingSources, trainingSourcesFrom } from '../training/log.ts'
import { Exercise } from '../training/entities.ts'
import { loadWeightLog } from '../body/index.ts'
import { curatedCodes } from './curated.ts'
import { fromTraining, type TrainingInputs } from '../../shared/activities/from-training.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import { DayType, groupBy, RealType, rowId } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

export type CompendiumActivity = { code: string; met: number; heading: string; description: string }

export const compendium: CompendiumActivity[] = JSON.parse(readFileSync(join(import.meta.dirname, 'compendium-2024.json'), 'utf8'))
const byCode = new Map(compendium.map((activity) => [activity.code, activity]))

/** Minutes of activity on a day (logged, set by hand, per set): a number from 0 to a day's 1440. */
const isDayMinutes = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1440

export function compendiumActivity(code: string) {
  return byCode.get(code)
}

/** Activities whose code, heading or description contain all words of query, the curated ones first (at most limit). Without a query: the curated list. */
export function searchCompendium(query: string, limit = 50) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (code: string) => (curatedCodes.includes(code) ? curatedCodes.indexOf(code) : curatedCodes.length)
  const found = words.length
    ? compendium.filter((a) => words.every((word) => `${a.code} ${a.heading} ${a.description}`.toLowerCase().includes(word)))
    : curatedCodes.map((code) => byCode.get(code)!)
  return found
    .toSorted((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
    .slice(0, words.length ? limit : undefined)
    .map((a) => ({ ...a, curated: curatedCodes.includes(a.code) }))
}

/** Activities entered by hand. kcal is a snapshot taken with the current weight when it was entered. */
export const Activity = defineEntity({
  name: 'Activity',
  tableName: 'activities',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    code: p.text(), // 2024 Adult Compendium code
    minutes: p.type(RealType),
    kcal: p.type(RealType),
    note: p.text().default(''),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'activities_user', properties: ['userId'] }],
  checks: [{ name: 'activities_minutes_check', expression: 'minutes > 0' }],
})

/** Minutes of a training activity on one date set by hand, instead of done sets × minutes per set. */
export const TrainingMinutes = defineEntity({
  name: 'TrainingMinutes',
  tableName: 'training_minutes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(),
    activityCode: p.text().primary(),
    minutes: p.type(RealType),
  },
  checks: [{ name: 'training_minutes_minutes_check', expression: 'minutes >= 0' }],
})

export type DayActivity = {
  source: 'training' | 'manual'
  id: number | null // manual activities only
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null for training activities before the first weigh-in
  note: string // manual: the note; training: the exercises it comes from
  setMinutes: number | null // training: done sets × minutes per set
  overridden: boolean // training: minutes set by hand for this date
}

/** What the date's "From training" is worked out from: the exercises' sets, minutes set by hand, their activities. */
export async function trainingInputs(em: EntityManager, date: string): Promise<TrainingInputs> {
  const overrides = await em.find(TrainingMinutes, { date }, { orderBy: { activityCode: 'asc' } })
  return trainingInputsOf(
    date,
    await trainingSources(em, date),
    overrides.map(({ activityCode, minutes }) => ({ code: activityCode, minutes })),
  )
}

/** The inputs of date; its plan's sessions still to come count as Planned only on today (the server's date). */
function trainingInputsOf(date: string, sources: TrainingInputs['sources'], overrides: TrainingInputs['overrides']): TrainingInputs {
  const codes: TrainingInputs['codes'] = {}
  for (const code of [...sources.map((s) => s.code), ...overrides.map((o) => o.code)]) {
    const activity = byCode.get(code)
    if (activity) codes[code] = { description: activity.description, met: activity.met }
  }
  return { sources, overrides, codes, planned: date === localDate() }
}

type ManualRow = { id: number; code: string; minutes: number; kcal: number; note: string }

/** Training and manual activities of a date; training kcal with the weight given. */
export async function dayActivities(em: EntityManager, date: string, kg: number | undefined, training: TrainingInputs) {
  const manual = await em.find(Activity, { date }, { orderBy: { id: 'asc' } })
  return dayActivitiesOf(training, kg, manual)
}

/**
 * trainingInputs and dayActivities of every date from..to, read at once (the day energy of a range, the adaptive
 * TDEE's inputs): each date's answers as those give them.
 */
export async function activitiesFrom(em: EntityManager, from: string, to: string) {
  const range = { date: { $gte: from, $lte: to } }
  const sources = await trainingSourcesFrom(em, from, to)
  const overrides = groupBy(await em.find(TrainingMinutes, range, { orderBy: { date: 'asc', activityCode: 'asc' } }), (row) => row.date)
  const manual = groupBy(await em.find(Activity, range, { orderBy: { id: 'asc' } }), (row) => row.date)
  return {
    training: (date: string) =>
      trainingInputsOf(
        date,
        sources(date),
        (overrides.get(date) ?? []).map(({ activityCode, minutes }) => ({ code: activityCode, minutes })),
      ),
    activities: (date: string, kg: number | undefined, training: TrainingInputs) => dayActivitiesOf(training, kg, manual.get(date) ?? []),
  }
}

function dayActivitiesOf(training: TrainingInputs, kg: number | undefined, manual: ManualRow[]): DayActivity[] {
  const fromSets: DayActivity[] = fromTraining(training, kg)
  return [
    ...fromSets,
    ...manual.map((row): DayActivity => ({
      source: 'manual',
      id: row.id,
      code: row.code,
      description: byCode.get(row.code)?.description ?? String(row.code),
      met: byCode.get(row.code)?.met ?? 0,
      minutes: row.minutes,
      kcal: row.kcal,
      note: row.note,
      setMinutes: null,
      overridden: false,
    })),
  ]
}

export type NewActivity = { date: string; code: string; minutes: number; kcal: number; note: string }

/** Adds a manual activity (kcal as worked out by the caller); returns its id. */
export async function insertActivity(em: EntityManager, activity: NewActivity) {
  return Number(await em.insert(Activity, activity))
}

/** Deletes a manual activity; an id no activity has deletes nothing. */
export async function deleteActivity(em: EntityManager, id: number) {
  const key = rowId(id)
  if (key !== undefined) await em.nativeDelete(Activity, { id: key })
}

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
