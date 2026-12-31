// The milestones (/api/milestones) and the personal records (/api/records): records.ts stores and works them out; here
// are the checks of a milestone sent.
import type { Express, Response } from 'express'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { weightUnit, type UnitSystem } from '../../shared/units.ts'
import { hasExercise } from './exercises.ts'
import { isKg, isReps } from '../../shared/training/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { addMilestone, allRecords, changeMilestone, deleteMilestone, milestonesOf } from './records.ts'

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
  /** Sends 400 for a body that is no milestone; else the milestone to store. */
  async function parse(body: Record<string, unknown> | undefined, res: Response) {
    const em = requestEm()
    const { milestone, error } = milestoneFrom(body, await unitsOf(em))
    if (milestone && milestone.exerciseId !== null && !(await hasExercise(em, milestone.exerciseId))) {
      res.status(400).json({ error: t().training.noSuchExercise })
      return null
    }
    if (!milestone) res.status(400).json({ error })
    return milestone ?? null
  }

  // Newest first.
  app.get('/api/milestones', async (_req, res) => {
    res.json(await milestonesOf(requestEm()))
  })

  app.post('/api/milestones', async (req, res) => {
    const milestone = await parse(req.body, res)
    if (milestone) res.status(201).json(await addMilestone(requestEm(), milestone))
  })

  app.put('/api/milestones/:id', async (req, res) => {
    const milestone = await parse(req.body, res)
    if (!milestone) return
    const changed = await changeMilestone(requestEm(), req.params.id, milestone)
    if (!changed) return res.status(404).json({ error: t().training.noSuchMilestone })
    res.json(changed)
  })

  app.delete('/api/milestones/:id', async (req, res) => {
    await deleteMilestone(requestEm(), req.params.id)
    res.status(204).end()
  })

  // Per exercise with anything noted: how its record went up (steps, oldest first; the last is the record).
  // Exercises with the newest record first.
  app.get('/api/records', async (_req, res) => {
    res.json(await allRecords(requestEm()))
  })
}
