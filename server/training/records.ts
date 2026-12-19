// Personal records and milestones. A milestone is something reached, entered by hand: a set (an exercise with reps or
// seconds and/or kg, e.g. a max pull from before the app) or just a note ("First 7A boulder"). An exercise's personal
// record is its best set (shared/training/rules.ts: the harder setting for exercises with one, then heaviest, then most
// reps), from logged sets and milestones together. A set or milestone counts at the setting in effect on its date.
// Through the ORM, as log.ts says: rows are written natively and read with find; the sets that count are put in order
// in TypeScript, as SQL ordered them.
import type { Express, Response } from 'express'
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightUnit, type UnitSystem } from '../../shared/units.ts'
import { loadWeightLog } from '../body/weight.ts'
import { SetDetail, setDetailsOf } from './log.ts'
import { beats, bestOf, isKg, isReps, type Setting, type SetValues } from '../../shared/training/rules.ts'
import { settingChanges, settingIn, settingOf } from './setting.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { compareText, DayType, FlagType, RealType, rowId } from '../platform/orm-types.ts'
import { Exercise } from './plan.ts'
import { owner } from '../platform/owner.ts'

/** A milestone: a record set by hand or by a harder setting (levelUp), or a note not about one exercise. */
export const Milestone = defineEntity({
  name: 'Milestone',
  tableName: 'milestones',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    // NULL: not about one exercise, the note says what.
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').nullable().deleteRule('cascade').updateRule('no action'),
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    note: p.text().default(''),
    levelUp: p.type(FlagType).default(0), // 1: made from a harder setting (training/setting.ts)
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'milestones_user', properties: ['userId'] }],
})

export const recordTables = ['milestones']

type Milestone = { id: number; date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** A set that counts for records: a logged set or a milestone (milestoneId). */
type RecordSet = SetValues & { date: string; milestoneId: number | null; setting: number | null }

/** A milestone as the API sends it (without level_up). */
const milestoneOf = (row: InferEntity<typeof Milestone>): Milestone => ({
  id: row.id,
  date: row.date,
  exerciseId: row.exerciseId ?? null,
  reps: row.reps ?? null,
  weightKg: row.weightKg ?? null,
  note: row.note,
})

const noted = (row: { reps?: number | null; weightKg?: number | null; easierReps?: number | null; timedReps?: number | null }) =>
  (row.reps ?? null) !== null || (row.weightKg ?? null) !== null || (row.easierReps ?? null) !== null || (row.timedReps ?? null) !== null

/**
 * The logged sets and milestones of an exercise with something noted, before `before` if given, each at the setting
 * of its date. Oldest first; within a date the milestones (the newest first), then the sets by number: the order SQL
 * gave (ORDER BY date, milestoneId DESC over the sets in their key's order), which decides between equal sets.
 */
async function recordSets(em: EntityManager, exerciseId: number, before = '9999-12-31'): Promise<RecordSet[]> {
  const changes = (await settingChanges(em, exerciseId)).map(({ date, value }) => ({ date: String(date), value }))
  const sets = (await setDetailsOf(em, exerciseId, before)).filter(noted).map((d) => {
    const date = String(d.setLog[1])
    const set: RecordSet = {
      date,
      reps: d.reps ?? null,
      weightKg: d.weightKg ?? null,
      easierReps: d.easierReps ?? null,
      timedReps: d.timedReps ?? null,
      milestoneId: null,
      setting: settingIn(changes, date),
    }
    return { set, order: d.setNumber }
  })
  const milestones = (await em.find(Milestone, { exerciseId, date: { $lt: before } }))
    .filter((m) => noted(m))
    .map((m) => {
      const set: RecordSet = {
        date: m.date,
        reps: m.reps ?? null,
        weightKg: m.weightKg ?? null,
        easierReps: null,
        timedReps: null,
        milestoneId: m.id,
        setting: settingIn(changes, m.date),
      }
      return { set, order: -m.id }
    })
  return [...milestones, ...sets]
    .sort((a, b) => compareText(a.set.date, b.set.date) || Number(a.set.milestoneId === null) - Number(b.set.milestoneId === null) || a.order - b.order)
    .map(({ set }) => set)
}

/** The personal record of an exercise before date (logged sets and milestones), to beat on that date. */
export async function recordBefore(em: EntityManager, exerciseId: number, date: string) {
  const best = bestOf(await recordSets(em, exerciseId, date), (await settingOf(em, exerciseId))?.harder ?? null)
  return (
    best && {
      date: best.date,
      reps: best.reps,
      weightKg: best.weightKg,
      easierReps: best.easierReps,
      timedReps: best.timedReps,
      setting: best.setting,
    }
  )
}

/** Each day's best that beat everything before it, oldest first: how the record of an exercise went up. */
export function recordSteps(sets: RecordSet[], harder: Setting['harder'] | null = null) {
  const steps: RecordSet[] = []
  for (const date of new Set(sets.map((set) => set.date))) {
    const dayBest = bestOf(
      sets.filter((set) => set.date === date),
      harder,
    )
    if (dayBest && (!steps.length || beats(dayBest, steps.at(-1)!, harder))) steps.push(dayBest)
  }
  return steps
}

function milestoneFrom(body: Record<string, unknown> | undefined, units: UnitSystem) {
  const { date, exerciseId = null, reps = null, weightKg = null, note = '' } = body ?? {}
  if (!isDate(date)) return { error: 'The date is YYYY-MM-DD.' }
  if (exerciseId !== null && !Number.isInteger(exerciseId)) return { error: 'exerciseId is a number or null.' }
  if (!isReps(reps) || !isKg(weightKg)) return { error: t().training.reps(weightUnit(units)) }
  if (typeof note !== 'string') return { error: 'The note is text.' }
  if (exerciseId === null && !note.trim()) return { error: t().training.milestone }
  return { milestone: { date, exerciseId: exerciseId as number | null, reps, weightKg, note: note.trim() } }
}

export function registerRecordRoutes(app: Express) {
  /** Whether the exercise exists (one no row can have does not, as SQLite found none). */
  async function exerciseExists(em: EntityManager, exerciseId: number) {
    const id = rowId(exerciseId)
    return id !== undefined && !!(await em.findOne(Exercise, { id }))
  }

  /** Sends 400 for a body that is no milestone; else the milestone to store. */
  async function parse(body: Record<string, unknown> | undefined, res: Response) {
    const em = requestEm()
    const { milestone, error } = milestoneFrom(body, await unitsOf(em))
    if (milestone && milestone.exerciseId !== null && !(await exerciseExists(em, milestone.exerciseId))) {
      res.status(400).json({ error: t().training.noSuchExercise })
      return null
    }
    if (!milestone) res.status(400).json({ error })
    return milestone ?? null
  }

  // Newest first.
  app.get('/api/milestones', async (_req, res) => {
    const rows = await requestEm().find(Milestone, {}, { orderBy: [{ date: 'desc' }, { id: 'desc' }] })
    res.json(rows.map(milestoneOf))
  })

  app.post('/api/milestones', async (req, res) => {
    const m = await parse(req.body, res)
    if (!m) return
    const em = requestEm()
    const id = Number(await em.insert(Milestone, { date: m.date, exerciseId: m.exerciseId, reps: m.reps, weightKg: m.weightKg, note: m.note }))
    res.status(201).json(milestoneOf((await em.findOne(Milestone, { id }))!))
  })

  app.put('/api/milestones/:id', async (req, res) => {
    const m = await parse(req.body, res)
    if (!m) return
    const em = requestEm()
    const id = rowId(req.params.id)
    const changed =
      id !== undefined &&
      (await em.nativeUpdate(Milestone, { id }, { date: m.date, exerciseId: m.exerciseId, reps: m.reps, weightKg: m.weightKg, note: m.note }))
    if (!changed) return res.status(404).json({ error: t().training.noSuchMilestone })
    res.json(milestoneOf((await em.findOne(Milestone, { id }))!))
  })

  app.delete('/api/milestones/:id', async (req, res) => {
    const id = rowId(req.params.id)
    if (id !== undefined) await requestEm().nativeDelete(Milestone, { id })
    res.status(204).end()
  })

  // Per exercise with anything noted: how its record went up (steps, oldest first; the last is the record).
  // Exercises with the newest record first.
  app.get('/api/records', async (_req, res) => {
    const em = requestEm()
    const ids = new Set([
      ...(await em.find(SetDetail, {})).filter(noted).map((d) => Number(d.setLog[2])),
      ...(await em.find(Milestone, { exerciseId: { $ne: null } })).filter((m) => noted(m)).map((m) => m.exerciseId!),
    ])
    // By id: the order SQLite gave (the IN list, a sorted index); it decides between names that compare equal below.
    const exercises = await em.find(Exercise, { id: { $in: [...ids] } }, { orderBy: { id: 'asc' } })
    const weights = await loadWeightLog(em)
    const bodyKg = (date: string) => weights.current(date)?.kg ?? null // for % of body weight
    const records = []
    for (const { id, name } of exercises)
      records.push({
        exerciseId: id,
        name,
        steps: recordSteps(await recordSets(em, id), (await settingOf(em, id))?.harder ?? null).map((step) => ({
          ...step,
          bodyKg: bodyKg(step.date),
        })),
      })
    records.sort((a, b) => b.steps.at(-1)!.date.localeCompare(a.steps.at(-1)!.date) || a.name.localeCompare(b.name))
    res.json(records)
  })
}
