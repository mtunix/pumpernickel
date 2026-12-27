// An exercise done instead of a planned one on one day (a swap): what of the plan it takes over. Used by the server
// (training/swaps.ts) and by the client, which shows a swap before the server has it (docs/reference/how-it-counts.md,
// "Swaps").
import { setRange } from './rules.ts'

/** What the plan asks of an exercise on a day, as the plan writes it ("5–6" sets, "8–12" reps); '': nothing. */
export type Asked = { sets: string; reps: string; optional: boolean }

/** What an exercise counts: reps or seconds per set, or a session's boulders. */
export type Counts = { measure: string; track: string }

const nothing: Asked = { sets: '', reps: '', optional: false }

/** Whether sets of one are sets of the other: a bouldering session is no number of sets. */
export const countsAlike = (one: Counts, other: Counts) => (one.track === 'climbs') === (other.track === 'climbs')

/** The sets still to do of planned ones: "4" after 1 is "3", "5–6" after 2 is "3–4"; '' once their lower end is done. */
export function setsLeft(sets: string, setsDone: number) {
  if (setsDone <= 0) return sets
  const { min, max } = setRange(sets)
  if (setsDone >= min) return ''
  return max > min ? `${min - setsDone}–${max - setsDone}` : String(min - setsDone)
}

/**
 * What the exercise swapped in is asked for: the sets the planned one had still to do (setsDone: those it has), its reps
 * when both count the same (10–12 reps are no 10–12 s), and whether it was optional. Nothing when only one of the two is
 * a session (countsAlike).
 */
export function askedInstead(planned: Asked & { setsDone: number }, from: Counts, to: Counts): Asked {
  const sets = countsAlike(from, to) ? setsLeft(planned.sets, planned.setsDone) : ''
  return sets ? { sets, reps: from.measure === to.measure ? planned.reps : '', optional: planned.optional } : nothing
}
