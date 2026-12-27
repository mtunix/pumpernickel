// The milestones (/api/milestones) and the personal records (/api/records): what records.ts works out, and the
// checks of a milestone sent.
import type { Express, Response } from 'express'
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightUnit, type UnitSystem } from '../../shared/units.ts'
import { loadWeightLog } from '../body/index.ts'
import { Exercise, Milestone, SetDetail } from './entities.ts'
import { isKg, isReps, noted, rankingOf } from '../../shared/training/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { rowId } from '../platform/orm-types.ts'
import { recordSets, recordSteps } from './records.ts'
import { loggingOf } from './stall.ts'
import { bandsOf } from './bands.ts'

type Milestone = { id: number; date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** A milestone as the API sends it (without level_up). */
const milestoneOf = (row: InferEntity<typeof Milestone>): Milestone => ({
  id: row.id,
  date: row.date,
  exerciseId: row.exerciseId ?? null,
  reps: row.reps ?? null,
  weightKg: row.weightKg ?? null,
  note: row.note,
})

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
    const bands = await bandsOf(em) // sets with bands rank by them as they are now
    const records = []
    for (const exercise of exercises) {
      const { id, name } = exercise
      const steps = recordSteps(await recordSets(em, id), rankingOf(loggingOf(exercise), bands))
      records.push({ exerciseId: id, name, steps: steps.map((step) => ({ ...step, bodyKg: bodyKg(step.date) })) })
    }
    records.sort((a, b) => b.steps.at(-1)!.date.localeCompare(a.steps.at(-1)!.date) || a.name.localeCompare(b.name))
    res.json(records)
  })
}
