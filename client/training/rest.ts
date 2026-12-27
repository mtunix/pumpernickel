// The rest timer's rules as pure functions: which sets start a rest, how long it is and what is left of it. The bar is
// day/RestBar.tsx; the running rest and the person's setting are kept by rest-state.ts.
import { isDone, setRange } from '../../shared/training/rules.ts'
import { restLimits } from '../../shared/training/rest.ts'
import { plannedRest } from './timer.ts'
import type { DayEntry, Exercise, Track } from './types.ts'

/**
 * A rest under way. startedAt is the wall clock's (Date.now()), so what is left is right after a reload or a locked
 * phone too. usual: the exercise's rest when it started; made longer than that, the bar offers to keep it.
 */
export type Rest = { exerciseId: number; date: string; startedAt: number; seconds: number; usual: number }

/** The rest of an exercise that says nothing about it, nor its plan. */
export const defaultRest = 120

const within = (seconds: number) => Math.min(restLimits.max, Math.max(restLimits.min, seconds))

/** How long to rest after a set, in seconds: the exercise's own, else what the plan's reps say ("3 min rest"), else 2 min. */
export const restFor = (exercise: Pick<Exercise, 'restSeconds'> | undefined, plannedReps: string) =>
  exercise?.restSeconds ?? within(plannedRest(plannedReps) ?? defaultRest)

/** The rest made longer, as far as one may go. */
export const longer = (rest: Rest, seconds: number): Rest => ({ ...rest, seconds: within(rest.seconds + seconds) })

type SetLogged = { exerciseId: number; setsDone: number; track: Track; byHangTimer: boolean } // setsDone: with this set
type DayLogged = { date: string; entries: Pick<DayEntry, 'exerciseId' | 'sets' | 'setsDone' | 'skipped' | 'insteadOf'>[] } // as before it

/**
 * Whether logging a set starts a rest. Not on another date than today, not for a set the hang timer logged (it has its
 * own rest), not after a session (bouldering, however many are planned; one planned as `1` set; an extra that notes
 * nothing per set, a run), and not once nothing is left to do that day. One swapped in may have a single set left to take
 * over, so the plan of the exercise it is done instead of says whether it is a session. Left is every exercise still to
 * do, optional ones too, and more of this one: up to the upper end of "5–6"; any other extra has no planned sets, so
 * there may always be another.
 */
export function startsRest(set: SetLogged, day: DayLogged, today: string) {
  if (day.date !== today || set.byHangTimer || set.track === 'climbs') return false
  const entryOf = (exerciseId: number | undefined) => day.entries.find((entry) => entry.exerciseId === exerciseId)
  const entry = entryOf(set.exerciseId)
  const planned = entry?.sets ?? ''
  const { max } = setRange(planned)
  const counted = /\d/.test(planned)
  if (counted ? setRange(entryOf(entry?.insteadOf)?.sets ?? planned).max === 1 : set.track === 'sets') return false
  if (!counted || set.setsDone < max) return true
  return day.entries.some((entry) => entry.exerciseId !== set.exerciseId && !entry.skipped && !isDone(entry.setsDone, entry.sets))
}

/** Seconds left of a rest at `now` (Date.now()), 0 once it is over. Never more than its length, wherever the clock was moved. */
export const restLeft = ({ startedAt, seconds }: Pick<Rest, 'startedAt' | 'seconds'>, now: number) =>
  Math.min(seconds, Math.max(0, seconds - (now - startedAt) / 1000))
