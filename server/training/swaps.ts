// An exercise done instead of a planned one on one day (a swap): the planned one is skipped, the other put on the day as
// an extra, and the skip says which (skipped_exercises.instead_id), so that the other takes over what was planned
// (shared/training/instead.ts) and the swap is undone as one, on any device. The picking is shared/training/swaps.ts.
// What a day then asks for is worked out in asks.ts; the routes are in log.routes.ts. Through the ORM, as log.ts says.
import type { EntityManager } from '@mikro-orm/core'
import { SkippedExercise } from './entities.ts'
import { addExtra, takeOffExtra, unskip } from './log.ts'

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
