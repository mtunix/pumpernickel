// What going to another step of a skill changes in the plan, to show it before the tap; the server does the same
// (docs/reference/how-it-counts.md, "Skills"). Pure.
import type { Exercise, PlanEntry } from '../types.ts'

/** Yours that a library exercise is (all that are linked to it), by id. */
export const linkedTo = (exercises: readonly Pick<Exercise, 'id' | 'libraryId'>[], libraryId: string) =>
  exercises.filter((exercise) => exercise.libraryId === libraryId).map(({ id }) => id)

/**
 * What of a plan's entries changes when one step takes the place of another (their exercises' ids).
 * - replaced: the entries of the old step that get the new one;
 * - dropped: those that go, as their day has the new one already.
 */
export function movedIn(entries: readonly PlanEntry[], from: readonly number[], to: readonly number[]) {
  const old = entries.filter((entry) => from.includes(entry.exerciseId)).sort((a, b) => a.weekday - b.weekday)
  const hasNew = (weekday: number) => entries.some((entry) => entry.weekday === weekday && to.includes(entry.exerciseId))
  return { replaced: old.filter((entry) => !hasNew(entry.weekday)), dropped: old.filter((entry) => hasNew(entry.weekday)) }
}
