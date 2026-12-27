// The exercises' routes (/api/exercises, and copying one; exercises.ts reads and writes them): the checks of what they
// are sent and the statuses.
import type { Express } from 'express'
import { localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { exerciseNameProblem, isSetting, isTimer, maxExerciseName, tracks } from '../../shared/training/rules.ts'
import { isRestSeconds, restLimits } from '../../shared/training/rest.ts'
import { equipmentProblem } from '../../shared/training/starter/equipment.ts'
import { assertBindable } from '../platform/orm-types.ts'
import { requestEm } from '../platform/request-em.ts'
import { addExercise, changeExercise, copyExercise, deleteExercise, type ExerciseChange, exercisesOf, isLibraryId, linkExercise } from './exercises.ts'

/** An exercise's groups as a request gives them: a list of ids (numbers, or digits as text; none: an empty list). */
const isGroupIds = (value: unknown): value is number[] => Array.isArray(value) && value.every((id) => typeof id === 'number' || typeof id === 'string')
const idsError = (field: string) => `${field} is a list of muscle group ids (none: an empty list).`

/** Why a body's muscle groups are none (400), or undefined: groupIds and secondaryGroupIds (may be left out) are lists. */
function groupsProblem({ groupIds, secondaryGroupIds }: Record<string, unknown>) {
  if (!isGroupIds(groupIds)) return idsError('groupIds')
  return secondaryGroupIds === undefined || isGroupIds(secondaryGroupIds) ? undefined : idsError('secondaryGroupIds')
}

/**
 * The same for a new exercise, whose secondary groups (those that only help) are also some of its groups, but not all:
 * it is done for at least one. A change isn't refused for them: an app still open from before there were any sends the
 * old list along with the groups changed (musclesOf puts it right).
 */
function newGroupsProblem(body: Record<string, unknown>) {
  const problem = groupsProblem(body)
  if (problem) return problem
  const { groupIds, secondaryGroupIds = [] } = body as { groupIds: number[]; secondaryGroupIds?: number[] }
  const all = new Set(groupIds.map(String))
  if (!secondaryGroupIds.every((id) => all.has(String(id)))) return 'secondaryGroupIds is a list of ids out of groupIds.'
  if (all.size > 0 && new Set(secondaryGroupIds.map(String)).size === all.size)
    return 'An exercise with muscle groups has at least one that is not in secondaryGroupIds.'
  return undefined
}

/** What a name that can't be answers (400): `blank` for a blank one or no text, else the limit. */
const nameError = (problem: 'blank' | 'long', blank: string) => (problem === 'blank' ? blank : t().training.exerciseNameLong(maxExerciseName))

/**
 * Why a changed exercise's body is none (400), or undefined: its groups as a list, its name as text (changeExercise
 * says whether it may have it); the rest may be left out.
 */
function changeProblem(body: Record<string, unknown>) {
  const groups = groupsProblem(body)
  if (groups) return groups
  if (typeof body.name !== 'string') return t().training.exerciseName
  if (body.track !== undefined && !(tracks as readonly unknown[]).includes(body.track)) return `track must be one of ${tracks.join(', ')}.`
  if (body.easier !== undefined && body.easier !== null && typeof body.easier !== 'string') return 'easier must be a name or null.'
  for (const flag of ['assisted', 'bodyweight', 'ownEffort', 'countsReps'])
    if (body[flag] !== undefined && typeof body[flag] !== 'boolean') return `${flag} is true or false.`
  if (body.timer !== undefined && body.timer !== null && !isTimer(body.timer)) return t().training.timer
  if (body.setting !== undefined && body.setting !== null && !isSetting(body.setting)) return t().training.setting
  if (body.restSeconds !== undefined && body.restSeconds !== null && !isRestSeconds(body.restSeconds))
    return `restSeconds is a whole number of seconds from ${restLimits.min} to ${restLimits.max}, or null.`
  return equipmentProblem(body.equipment)
}

export function registerExerciseRoutes(app: Express) {
  app.get('/api/exercises', async (_req, res) => {
    res.json(await exercisesOf(requestEm(), localDate()))
  })

  // Its name trimmed, 1–80 characters; its groups a list of ids, and which of them only help (left out: none); what it
  // needs (left out: not said).
  app.post('/api/exercises', async (req, res) => {
    const problem = exerciseNameProblem(req.body?.name)
    if (problem) return res.status(400).json({ error: nameError(problem, t().training.exerciseName) })
    const refused = newGroupsProblem(req.body) ?? equipmentProblem(req.body.equipment)
    if (refused) return res.status(400).json({ error: refused })
    const { name, groupIds, secondaryGroupIds, equipment } = req.body
    res.status(201).json(await addExercise(requestEm(), { name: name.trim(), groupIds, secondaryGroupIds, equipment }))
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
    const {
      name,
      groupIds,
      secondaryGroupIds,
      measure,
      archived,
      track,
      assisted,
      easier,
      bodyweight,
      ownEffort,
      timer,
      setting,
      restSeconds,
      countsReps,
      equipment,
    } = req.body
    assertBindable(measure) // (the rest are checked above, or made here)
    const change: ExerciseChange = {
      name,
      groupIds,
      secondaryGroupIds,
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
      equipment,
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
    const exercise = await linkExercise(requestEm(), req.params.id, libraryId, localDate())
    if ('refused' in exercise) return res.status(404).json({ error: t().training.noSuchExercise })
    res.json(exercise)
  })

  // With all that is logged of it; ?unused=1: only while nothing is, else 409.
  app.delete('/api/exercises/:id', async (req, res) => {
    const deleted = await deleteExercise(requestEm(), req.params.id, req.query.unused === '1' ? localDate() : undefined)
    if (deleted === 'used') return res.status(409).json({ error: t().training.exerciseUsed })
    res.status(204).end()
  })
}
