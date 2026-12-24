// The exercises' routes (/api/exercises, and copying one; exercises.ts reads and writes them): the checks of what they
// are sent and the statuses.
import type { Express } from 'express'
import { localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { exerciseNameProblem, isSetting, isTimer, maxExerciseName } from '../../shared/training/rules.ts'
import { isRestSeconds, restLimits } from '../../shared/training/rest.ts'
import { assertBindable } from '../platform/orm-types.ts'
import { requestEm } from '../platform/request-em.ts'
import { addExercise, changeExercise, copyExercise, deleteExercise, type ExerciseChange, exercisesOf, isLibraryId, linkExercise, tracks } from './exercises.ts'

/** An exercise's groups as a request gives them: a list of ids (numbers, or digits as text; none: an empty list). */
const isGroupIds = (value: unknown): value is number[] => Array.isArray(value) && value.every((id) => typeof id === 'number' || typeof id === 'string')
const groupIdsError = 'groupIds is a list of muscle group ids (none: an empty list).'

/** What a name that can't be answers (400): `blank` for a blank one or no text, else the limit. */
const nameError = (problem: 'blank' | 'long', blank: string) => (problem === 'blank' ? blank : t().training.exerciseNameLong(maxExerciseName))

/**
 * Why a changed exercise's body is none (400), or undefined: its groups as a list, its name as text (changeExercise
 * says whether it may have it); the rest may be left out.
 */
function changeProblem(body: Record<string, unknown>) {
  if (!isGroupIds(body.groupIds)) return groupIdsError
  if (typeof body.name !== 'string') return t().training.exerciseName
  if (body.track !== undefined && !(tracks as readonly unknown[]).includes(body.track)) return `track must be one of ${tracks.join(', ')}.`
  if (body.easier !== undefined && body.easier !== null && typeof body.easier !== 'string') return 'easier must be a name or null.'
  for (const flag of ['assisted', 'bodyweight', 'ownEffort', 'countsReps'])
    if (body[flag] !== undefined && typeof body[flag] !== 'boolean') return `${flag} is true or false.`
  if (body.timer !== undefined && body.timer !== null && !isTimer(body.timer)) return t().training.timer
  if (body.setting !== undefined && body.setting !== null && !isSetting(body.setting)) return t().training.setting
  if (body.restSeconds !== undefined && body.restSeconds !== null && !isRestSeconds(body.restSeconds))
    return `restSeconds is a whole number of seconds from ${restLimits.min} to ${restLimits.max}, or null.`
  return undefined
}

export function registerExerciseRoutes(app: Express) {
  app.get('/api/exercises', async (_req, res) => {
    res.json(await exercisesOf(requestEm()))
  })

  // Its name trimmed, 1–80 characters; its groups a list of ids.
  app.post('/api/exercises', async (req, res) => {
    const problem = exerciseNameProblem(req.body?.name)
    if (problem) return res.status(400).json({ error: nameError(problem, t().training.exerciseName) })
    const { name, groupIds } = req.body
    if (!isGroupIds(groupIds)) return res.status(400).json({ error: groupIdsError })
    res.status(201).json(await addExercise(requestEm(), { name: name.trim(), groupIds }))
  })

  app.post('/api/exercises/:id/copy', async (req, res) => {
    const problem = exerciseNameProblem(req.body?.name)
    if (problem) return res.status(400).json({ error: nameError(problem, t().training.copyName) })
    const copy = await copyExercise(requestEm(), req.params.id, req.body.name.trim())
    if ('refused' in copy) return res.status(404).json({ error: t().training.noSuchExercise })
    res.status(201).json(copy)
  })

  // Name, groups, measure and archived every time; the rest left out stays as it is.
  app.put('/api/exercises/:id', async (req, res) => {
    const problem = changeProblem(req.body)
    if (problem) return res.status(400).json({ error: problem })
    const { name, groupIds, measure, archived, track, assisted, easier, bodyweight, ownEffort, timer, setting, restSeconds, countsReps } = req.body
    assertBindable(measure) // (the rest are checked above, or made here)
    const change: ExerciseChange = {
      name,
      groupIds,
      measure,
      archived: !!archived,
      track,
      assisted,
      easier,
      bodyweight,
      ownEffort,
      timer,
      setting,
      restSeconds,
      countsReps,
    }
    const exercise = await changeExercise(requestEm(), req.params.id, change, localDate())
    if ('refused' in exercise) {
      if (exercise.refused === 'name') return res.status(400).json({ error: nameError(exercise.problem, t().training.exerciseName) })
      return res.status(404).json({ error: t().training.noSuchExercise })
    }
    res.json(exercise)
  })

  // Which library exercise it is; null: none. A route of its own, so saving an exercise can't change it.
  app.put('/api/exercises/:id/library', async (req, res) => {
    const libraryId: unknown = req.body?.libraryId
    if (libraryId !== null && !isLibraryId(libraryId)) return res.status(400).json({ error: 'libraryId is the id of a library exercise, or null.' })
    const exercise = await linkExercise(requestEm(), req.params.id, libraryId)
    if ('refused' in exercise) return res.status(404).json({ error: t().training.noSuchExercise })
    res.json(exercise)
  })

  app.delete('/api/exercises/:id', async (req, res) => {
    await deleteExercise(requestEm(), req.params.id)
    res.status(204).end()
  })
}
