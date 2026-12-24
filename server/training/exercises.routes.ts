// The exercises' routes (/api/exercises, and copying one; exercises.ts reads and writes them): the checks of what they
// are sent and the statuses.
import type { Express } from 'express'
import { localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { isSetting, isTimer } from '../../shared/training/rules.ts'
import { assertBindable } from '../platform/orm-types.ts'
import { requestEm } from '../platform/request-em.ts'
import { addExercise, changeExercise, copyExercise, deleteExercise, type ExerciseChange, exercisesOf, tracks } from './exercises.ts'

/** An exercise's groups as a request gives them: a list of ids (numbers, or digits as text; none: an empty list). */
const isGroupIds = (value: unknown): value is number[] => Array.isArray(value) && value.every((id) => typeof id === 'number' || typeof id === 'string')
const groupIdsError = 'groupIds is a list of muscle group ids (none: an empty list).'

/** Why a changed exercise's body is none (400), or undefined: its groups as a list; the rest may be left out. */
function changeProblem(body: Record<string, unknown>) {
  if (!isGroupIds(body.groupIds)) return groupIdsError
  if (body.track !== undefined && !(tracks as readonly unknown[]).includes(body.track)) return `track must be one of ${tracks.join(', ')}.`
  if (body.easier !== undefined && body.easier !== null && typeof body.easier !== 'string') return 'easier must be a name or null.'
  for (const flag of ['bodyweight', 'ownEffort', 'countsReps'])
    if (body[flag] !== undefined && typeof body[flag] !== 'boolean') return `${flag} is true or false.`
  if (body.timer !== undefined && body.timer !== null && !isTimer(body.timer)) return t().training.timer
  if (body.setting !== undefined && body.setting !== null && !isSetting(body.setting)) return t().training.setting
  return undefined
}

export function registerExerciseRoutes(app: Express) {
  app.get('/api/exercises', async (_req, res) => {
    res.json(await exercisesOf(requestEm()))
  })

  // Its name trimmed, not blank; its groups a list of ids.
  app.post('/api/exercises', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name) return res.status(400).json({ error: t().training.exerciseName })
    const { groupIds } = req.body
    if (!isGroupIds(groupIds)) return res.status(400).json({ error: groupIdsError })
    res.status(201).json(await addExercise(requestEm(), { name, groupIds }))
  })

  app.post('/api/exercises/:id/copy', async (req, res) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name) return res.status(400).json({ error: t().training.copyName })
    const copy = await copyExercise(requestEm(), req.params.id, name)
    if ('refused' in copy) return res.status(404).json({ error: t().training.noSuchExercise })
    res.status(201).json(copy)
  })

  // Name, groups, measure and archived every time; the rest left out stays as it is.
  app.put('/api/exercises/:id', async (req, res) => {
    const problem = changeProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { name, groupIds, measure, archived, track, easier, bodyweight, ownEffort, timer, setting, countsReps } = req.body
    assertBindable(name, measure) // (the rest are checked above, or made here)
    const change: ExerciseChange = { name, groupIds, measure, archived: !!archived, track, easier, bodyweight, ownEffort, timer, setting, countsReps }
    const exercise = await changeExercise(requestEm(), req.params.id, change, localDate())
    if ('refused' in exercise) return res.status(404).json({ error: t().training.noSuchExercise })
    res.json(exercise)
  })

  app.delete('/api/exercises/:id', async (req, res) => {
    await deleteExercise(requestEm(), req.params.id)
    res.status(204).end()
  })
}
