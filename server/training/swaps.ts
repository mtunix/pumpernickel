// An exercise done instead of a planned one on one day (a swap): the planned one is skipped, the other put on the day as
// an extra, and the skip says which (skipped_exercises.instead_id), so that the other takes over what was planned
// (shared/training/instead.ts) and the swap is undone as one, on any device. The picking is shared/training/swaps.ts.
// Read by the Training day (day.ts), the week (week.ts), the check-in (review.ts) and the activities (sources.ts); the
// routes are in log.routes.ts. Through the ORM, as log.ts says.
import type { EntityManager } from '@mikro-orm/core'
import type { Counts } from '../../shared/training/instead.ts'
import { Exercise, SkippedExercise } from './entities.ts'
import { addExtra, takeOffExtra, unskip } from './log.ts'
import { plainRows } from '../platform/orm-types.ts'

/** A swap: on date, `instead` is done for `planned` (exercise ids), which count what `to` and `from` say. */
export type SwapMade = { date: string; planned: number; instead: number; from: Counts; to: Counts }

/**
 * Does an exercise instead of a planned one on a date: that one is skipped, with the sets it has, and the other put on
 * the day without a set, or as it is there already. It stands in for one a day, the last it was picked for. The same
 * again changes nothing. One transaction.
 */
export async function swapIn(em: EntityManager, date: string, exerciseId: number, insteadId: number): Promise<'swapped' | 'itself'> {
  if (exerciseId === insteadId) return 'itself'
  await em.transactional(async (em) => {
    await addExtra(em, date, insteadId)
    await em.nativeUpdate(SkippedExercise, { date, insteadId, exerciseId: { $ne: exerciseId } }, { insteadId: null })
    await em.upsert(SkippedExercise, { date, exerciseId, insteadId })
  })
  return 'swapped'
}

/**
 * Takes a swap back: the one swapped in goes off the day, and the planned one is to do again. Once the other has sets
 * nothing is taken back ('has sets'); a swap that isn't there (any more) is as wanted. One transaction.
 */
export async function swapBack(em: EntityManager, date: string, exerciseId: number, insteadId: number): Promise<'swapped back' | 'has sets'> {
  return em.transactional(async (em) => {
    if (!(await em.count(SkippedExercise, { date, exerciseId, insteadId }))) return 'swapped back'
    if ((await takeOffExtra(em, date, insteadId)) === 'has sets') return 'has sets'
    await unskip(em, date, exerciseId)
    return 'swapped back'
  })
}

/** The swaps made from..to, by date, each with what its two exercises count (askedInstead); read at once. */
export async function swapsMade(em: EntityManager, from: string, to: string): Promise<SwapMade[]> {
  const where = { date: { $gte: from, $lte: to }, insteadId: { $ne: null } }
  const rows = await plainRows(em, SkippedExercise, where, { fields: ['date', 'exerciseId', 'insteadId'], orderBy: { date: 'asc', exerciseId: 'asc' } })
  if (!rows.length) return []
  const ids = [...new Set(rows.flatMap(({ exerciseId, insteadId }) => [exerciseId, insteadId!]))]
  const exercises = await plainRows(em, Exercise, { id: { $in: ids } }, { fields: ['id', 'measure', 'track'] })
  const counts = new Map(exercises.map(({ id, measure, track }) => [id, { measure, track }]))
  return rows.map(({ date, exerciseId, insteadId }) => ({
    date,
    planned: exerciseId,
    instead: insteadId!,
    from: counts.get(exerciseId)!,
    to: counts.get(insteadId!)!,
  }))
}
