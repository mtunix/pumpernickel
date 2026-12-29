// An exercise's muscle groups on Exercises (ExercisesPage.tsx): the primary ones, which it is done for, and the
// secondary ones, which only help; and what the library says of one linked to it.
import type { LocalStarterExercise } from '../../../shared/training/starter/localized.ts'
import { everyStarter, standardGroup } from '../../../shared/training/starter/localized.ts'
import type { Exercise, Group } from '../types.ts'

/** All its groups, and those of them that only help (missing in a list saved on the phone before there were any). */
export type Muscles = Pick<Exercise, 'groupIds' | 'secondaryGroupIds'>

/** Those that only help. */
export const helpingGroups = ({ secondaryGroupIds }: Muscles) => secondaryGroupIds ?? []

/** Those it is done for. */
export const mainGroups = (muscles: Muscles) => muscles.groupIds.filter((id) => !helpingGroups(muscles).includes(id))

/** The names of some of your groups, in the order of your list: "Chest, Triceps". */
export const groupNames = (groups: Group[], ids: number[]) =>
  groups
    .filter(({ id }) => ids.includes(id))
    .map((group) => group.name)
    .join(', ')

/**
 * An exercise's groups after a tap on one: off → primary → secondary → off. A single primary one can't become
 * secondary: alone it goes off at once, and while others help it stays (null), as an exercise is done for something.
 */
export function tapGroup({ groupIds, secondaryGroupIds }: Muscles, groupId: number): Muscles | null {
  const without = (ids: number[]) => ids.filter((id) => id !== groupId)
  const helping = secondaryGroupIds ?? [] // (missing ones stay missing below, so the server keeps those it has)
  if (!groupIds.includes(groupId)) return { groupIds: [...groupIds, groupId], secondaryGroupIds }
  if (helping.includes(groupId) || groupIds.length === 1)
    return { groupIds: without(groupIds), secondaryGroupIds: secondaryGroupIds && without(secondaryGroupIds) }
  const onlyPrimary = groupIds.length === helping.length + 1
  return onlyPrimary ? null : { groupIds, secondaryGroupIds: [...helping, groupId] }
}

/** The library's groups among yours, and an exercise's muscles with them: its groups with a name of your own stay. */
export type LibraryMuscles = { primary: number[]; secondary: number[]; muscles: Muscles }

/**
 * The muscle groups the library gives the exercise that this one is linked to, by your groups, when it has others or
 * others help; undefined when it has the same or is linked to none. Your groups are known by the standard names (of two
 * for the same muscle, "Chest" and "Brust", the one it has, else the first); those with a name of your own stay as they
 * are, and the library's you don't have are left out (with none for its primary muscles there is nothing to offer).
 */
export function libraryMuscles(exercise: Muscles & Pick<Exercise, 'libraryId'>, groups: Group[]): LibraryMuscles | undefined {
  const [english] = everyStarter()
  const library: LocalStarterExercise | undefined = english.exercises.find(({ id }) => id === exercise.libraryId)
  if (!library) return undefined
  const { groupIds, secondaryGroupIds = [] } = exercise
  const standard = new Map(groups.map((group) => [group.id, standardGroup(group.name)]))
  const yours = (names: string[]) =>
    names.flatMap((name) => {
      const same = groups.map((group) => group.id).filter((id) => standard.get(id) === english.groups.indexOf(name))
      return same.find((id) => groupIds.includes(id)) ?? same[0] ?? []
    })
  const primary = yours(library.primary)
  if (!primary.length) return undefined
  const own = groupIds.filter((id) => standard.get(id) === -1)
  const secondary = yours(library.secondary)
  const muscles = { groupIds: [...own, ...primary, ...secondary], secondaryGroupIds: [...own.filter((id) => secondaryGroupIds.includes(id)), ...secondary] }
  const same = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id))
  return same(muscles.groupIds, groupIds) && same(muscles.secondaryGroupIds, secondaryGroupIds) ? undefined : { primary, secondary, muscles }
}
