// What the Training day says of an exercise that is a step of a skill one follows (docs/reference/how-it-counts.md,
// "Skills"): ready for the next step, the target once more, better a step back, or nothing. Pure; the client's
// next-step hint (client/training/progression.ts) says it, and changes the plan only on a tap.
import { repRange, setRange } from '../rules.ts'
import type { StallSession } from '../stall.ts'
import { laterThan, nextOf, previousOf, stepOf } from './graph.ts'
import { countedFor, isSoonAfter, isTooHard, isTracked, reachedInARow, reaches, stepSessions, type JudgedExercise } from './sessions.ts'
import type { Target } from './skills.ts'

/**
 * An entry of the Training day as a step. to: the steps to go to (library ids), empty without a standing; upTo: the
 * reps or seconds to reach.
 */
export type DaySkill = { id: string; standing: 'ready' | 'once' | 'back' | null; to: string[]; upTo: number }

/**
 * What an exercise's step stands at on a date; null when it is no step of a skill followed (their ids, unknown ones
 * passed over).
 * - sets, reps: as planned that day (empty: an extra);
 * - sessions: the exercise's before the date, oldest first, as the stall takes them;
 * - planned: the library exercises in the plan in force on the date or in the usual one from then on, on any weekday;
 * - doneOn: the dates a library exercise was done on. Asked only for the steps right before and after this one.
 */
export function daySkill(
  exercise: JudgedExercise,
  day: {
    date: string
    sets: string
    reps: string
    sessions: readonly StallSession[]
    followed: readonly string[]
    planned: readonly string[]
    doneOn: (libraryId: string) => readonly string[]
  },
): DaySkill | null {
  const found = stepOf(exercise.libraryId ?? '')
  if (!found || !day.followed.includes(found.skill.id)) return null
  const { skill, step } = found
  const upTo = Math.max(step.target.amount, repRange(day.reps)?.max ?? 0)
  const none: DaySkill = { id: skill.id, standing: null, to: [], upTo }

  const asked: Target = { ...step.target, amount: upTo }
  const plannedSets = day.sets ? setRange(day.sets).min : 0
  const [last, before] = countedFor(asked, stepSessions([{ ...exercise, sessions: day.sessions }]), plannedSets).reverse()
  if (!isTracked(exercise) || !last || !isSoonAfter(day.date, last.date)) return none

  const isPlanned = (steps: string[]) => steps.some((id) => day.planned.includes(id))
  /** Whether one of the steps was done between two dates: moved to and back, so what came before starts anew. */
  const wasOn = (steps: string[], from: string, to: string) => steps.some((id) => day.doneOn(id).some((date) => date > from && date < to))

  const next = nextOf(skill, step.exercise)
  if (next.length && reaches(last, asked, plannedSets)) {
    if (isPlanned(laterThan(skill, step.exercise)) || wasOn(next, last.date, day.date)) return none
    const isReady = before && reachedInARow(before, last, asked, plannedSets) && !wasOn(next, before.date, last.date)
    return { ...none, standing: isReady ? 'ready' : 'once', to: next }
  }
  const previous = previousOf(skill, step.exercise)
  // (A third of the target, not of upTo: planning more doesn't make the step too hard.)
  const wasTooHard = before && isTooHard(before, step.target) && isTooHard(last, step.target) && isSoonAfter(last.date, before.date)
  if (!previous.length || !wasTooHard || isPlanned(previous) || wasOn(previous, before.date, last.date) || wasOn(previous, last.date, day.date)) return none
  const known = previous.filter((id) => day.doneOn(id).some((date) => date < day.date))
  return { ...none, standing: 'back', to: known.length ? known : previous }
}

/** The reps to plan a new step with: from 60 % of its target up to it, "5–8", "9–15 s". */
export const plannedReps = ({ amount }: Target, measure: 'reps' | 'seconds') => `${Math.ceil((amount * 6) / 10)}–${amount}${measure === 'seconds' ? ' s' : ''}`
