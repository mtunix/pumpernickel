// Which library exercise is the next harder or easier variation of which: families, each from easy to hard. Shown in an
// exercise's info and named by the next-step hint ("a harder variation, such as Archer push-up"). An exercise is in at
// most one. Only orders nobody argues about: where it depends on the height, the band, the kg or the person (incline
// and knee push-ups, chin-ups and pull-ups, band-assisted and negative pull-ups, archer and weighted pull-ups, rows
// under a table or on rings), an exercise is left out. So is one that trains something else (narrow push-ups: the
// triceps, not the chest), and one with a risk of its own (max hangs, Copenhagen planks, back bends, dragon flags,
// handstands without a wall, levers and planches, which strain the elbows): no hint should talk anyone into them. Wall
// push-ups are left out too: a swap's first choice is the easiest of a family, and for a bench press they are none.
// `easier` (exercises.ts) is something else, though the names meet: what a set ends with once no clean rep is left, copied
// to the person's exercise as a text they can change, and logged. It need not be the step just below (archer push-ups
// end in push-ups) nor in the library (negative chin-ups), but it is never a harder one of the family (families.test.ts).
import type { StarterExerciseId } from '../starter/exercises.ts'

export const families: StarterExerciseId[][] = [
  // Legs
  ['bodyweight-squat', 'split-squat', 'bulgarian-split-squat'],
  ['box-pistol', 'pistol-squat'],
  ['beginner-shrimp-squat', 'intermediate-shrimp-squat', 'shrimp-squat'],
  ['forward-lunge', 'dumbbell-lunge'],
  ['glute-bridge', 'single-leg-glute-bridge'],
  ['sliding-leg-curl', 'single-leg-sliding-leg-curl', 'negative-nordic-curl', 'nordic-curl'],
  ['bodyweight-calf-raise', 'single-leg-calf-raise'],
  // Push
  ['knee-push-up', 'push-up', 'decline-push-up', 'archer-push-up', 'one-arm-push-up'],
  ['pike-push-up', 'elevated-pike-push-up', 'negative-handstand-push-up', 'handstand-push-up', 'deep-handstand-push-up'],
  ['negative-dip', 'dip', 'ring-dip'],
  // Pull
  ['scapular-pull-up', 'negative-pull-up', 'pull-up', 'weighted-pull-up'],
  ['inverted-row', 'elevated-row', 'archer-row', 'one-arm-row'],
  // Core
  ['hanging-knee-raise', 'hanging-leg-raise', 'toes-to-bar'],
  ['foot-supported-l-sit', 'tuck-l-sit', 'one-leg-l-sit', 'l-sit'],
  ['sit-up', 'weighted-sit-up'],
]

/** The next easier and the next harder one of a library exercise's family; undefined at its ends and without one. */
export function variationsOf(id: string): { easier?: StarterExerciseId; harder?: StarterExerciseId } {
  const family = families.find((ids: string[]) => ids.includes(id))
  if (!family) return {}
  const at = (family as string[]).indexOf(id)
  return { easier: family[at - 1], harder: family[at + 1] }
}
