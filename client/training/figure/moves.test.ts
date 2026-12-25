// Every library exercise has its figure, and the muscles that light up are the ones the library names. Whether each
// movement could be done for real is `npm run figures:check` (docs/reference/figure.md, "Working on one"): too long for here.
import { starterExercises } from '../../../shared/training/starter/exercises.ts'
import type { StarterGroup } from '../../../shared/training/starter/groups.ts'
import { moves } from './moves.ts'
import { type MuscleGroup, muscles } from './muscles.ts'

/** The figure's muscle groups that make up one of the library's. */
const parts: Record<StarterGroup, MuscleGroup[]> = {
  Chest: ['chest'],
  Shoulders: ['shoulders'],
  Triceps: ['triceps'],
  'Back & lats': ['lats', 'traps', 'lowback'],
  Biceps: ['biceps'],
  Quads: ['quads'],
  Glutes: ['glutes'],
  Hamstrings: ['hams'],
  Calves: ['calves'],
  Core: ['abs', 'obliques', 'lowback'],
  'Fingers & forearms': ['forearms'],
  'Rotator cuff': ['cuff'],
}
const known = new Set(Object.values(parts).flat())

/** The groups of these muscles or groups; a name that is none stays as it is, to be seen. */
const groupsOf = (names: string[]) => names.map((name) => muscles.find((m) => m.name === name || m.g === name)?.g ?? name)

test('every library exercise has a figure, and there is none for anything else', () => {
  expect(Object.keys(moves).sort()).toEqual(starterExercises.map(({ id }) => id).sort())
})

test('the muscles lit are the ones the library names: its main ones, and those that help', () => {
  const wrong = starterExercises.flatMap(({ id, primary, secondary }) => {
    const move = moves[id]
    if (!move) return []
    return (
      [
        ['main', move.main, primary],
        ['help', move.help, secondary],
      ] as const
    ).flatMap(([role, lit, named]) => {
      const groups = groupsOf(lit)
      // (what helps may be the rest of a main group too: the abs beside the obliques)
      const allowed = (role === 'main' ? named : [...primary, ...named]).flatMap((group: StarterGroup) => parts[group])
      return [
        ...named.filter((group) => !parts[group].some((part) => groups.includes(part))).map((group) => `${id}: ${role} shows nothing of ${group}`),
        // (muscles the library has no group for, like the adductors, may help anywhere)
        ...groups
          .filter((group) => (known.has(group as MuscleGroup) || role === 'main') && !allowed.includes(group as MuscleGroup))
          .map((group) => `${id}: ${role} shows ${group}`),
      ]
    })
  })
  expect(wrong).toEqual([])
})
