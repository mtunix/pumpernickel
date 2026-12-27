// What a set of an exercise logs, as the one choice Exercises offers (ExerciseCard.tsx) and as the fields it is stored in.
import type { Messages } from '../../i18n/index.ts'
import { notesSets } from '../sets.ts'
import type { Exercise } from '../types.ts'

/**
 * The choices: track (kg, bands or both with the number), for the tracked ones what the number counts, and for held ones
 * whether the reps done in that time are counted too (side plank hip dips).
 */
export const perSetChoices = (unit: string, t: Messages['exercises']['perSet']) => [
  { value: 'sets', label: t.sets },
  { value: 'amount reps', label: t.reps },
  { value: 'amount seconds', label: t.seconds },
  { value: 'amount seconds reps', label: t.secondsReps },
  { value: 'weighted reps', label: t.weightedReps(unit) },
  { value: 'weighted seconds', label: t.weightedSeconds(unit) },
  { value: 'weighted seconds reps', label: t.weightedSecondsReps(unit) },
  { value: 'bands reps', label: t.bandsReps },
  { value: 'bands seconds', label: t.bandsSeconds },
  { value: 'bands seconds reps', label: t.bandsSecondsReps },
  { value: 'weighted_bands reps', label: t.weightedBandsReps(unit) },
  { value: 'weighted_bands seconds', label: t.weightedBandsSeconds(unit) },
  { value: 'weighted_bands seconds reps', label: t.weightedBandsSecondsReps(unit) },
  { value: 'climbs', label: t.climbs },
]

/** The choice an exercise has. */
export const perSetOf = (exercise: Exercise) =>
  !notesSets(exercise.track) ? exercise.track : `${exercise.track} ${exercise.measure}${exercise.measure === 'seconds' && exercise.countsReps ? ' reps' : ''}`

/** What a set logs once that choice is made: its fields go together. */
export function withPerSet(exercise: Exercise, choice: string): Pick<Exercise, 'track' | 'measure' | 'countsReps'> {
  const [track, measure = exercise.measure, reps] = choice.split(' ') as [Exercise['track'], Exercise['measure']?, string?]
  return { track, measure, countsReps: !notesSets(track) ? exercise.countsReps : reps === 'reps' }
}
