// What the Training day says of an exercise that is a step of a skill one follows (docs/reference/how-it-counts.md,
// "Skills"): ready for the next step, the target once more, better a step back, or nothing. Pure; the client's
// next-step hint (client/training/progression.ts) says it, and changes the plan only on a tap.
import { addDays } from '../../dates.ts'
import { repRange, setRange } from '../rules.ts'
import type { StallSession } from '../stall.ts'
import { laterThan, nextOf, previousOf, stepOf } from './graph.ts'
import {
  amountReached,
  countedFor,
  isEasier,
  isSoonAfter,
  isTooHard,
  isTracked,
  isTrained,
  reachedInARow,
  reaches,
  stepSessions,
  type JudgedExercise,
  type StepSession,
} from './sessions.ts'
import type { Target } from './skills.ts'

/** How long after a failed move up a step asks for more than its target: half a year. */
const failedDays = 182
/** How far back such moves count together. */
const yearDays = 364

/**
 * An entry of the Training day as a step. to: the steps to go to (library ids), empty without a standing; upTo: the
 * reps or seconds to reach, more than the target's when the plan or a failed move asks for more.
 */
export type DaySkill = { id: string; standing: 'ready' | 'once' | 'back' | null; to: string[]; upTo: number }

/** One of the person's exercises with what was logged of it: its sessions, and every date with a set done, noted or not. */
export type LoggedExercise = JudgedExercise & { sessions: readonly StallSession[]; doneOn: readonly string[] }

/**
 * What an exercise's step stands at on a date; null when it is no step of a skill followed (their ids, unknown ones
 * passed over).
 * - sets, reps: as planned that day (empty: an extra);
 * - sessions: the exercise's before the date, oldest first, as the stall takes them;
 * - planned: the library exercises in the plan in force on the date or in the usual one from then on, on any weekday;
 * - own: the person's exercises that are the steps right before and after this one (others are passed over).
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
    own: readonly LoggedExercise[]
  },
): DaySkill | null {
  const found = stepOf(exercise.libraryId ?? '')
  if (!found || !day.followed.includes(found.skill.id)) return null
  const { skill, step } = found
  const sessions = stepSessions([{ ...exercise, sessions: day.sessions }])
  const [next, previous] = [nextOf(skill, step.exercise), previousOf(skill, step.exercise)]
  const trainedOn = datesOf(sessions.filter((session) => isTrained(session, step.target)))
  const away = staysAmong(daysOf(next, day), datesOf(sessions), trainedOn)

  const upTo = Math.max(step.target.amount, repRange(day.reps)?.max ?? 0, amountAfterFailing(step.target, sessions, away, day.date))
  const none: DaySkill = { id: skill.id, standing: null, to: [], upTo }
  const asked: Target = { ...step.target, amount: upTo }
  const plannedSets = day.sets ? setRange(day.sets).min : 0
  const counted = countedFor(asked, sessions, plannedSets)
  const [last, before] = counted.toReversed()
  if (!isTracked(exercise) || !last || !isSoonAfter(day.date, last.date)) return none

  const isPlanned = (steps: string[]) => steps.some((id) => day.planned.includes(id))
  if (next.length && reaches(last, asked, plannedSets)) {
    /** Whether one moved up and back between two dates, so what came before starts anew. */
    const wasAway = (from: string, to: string) => away.some((stay) => stay[0].date > from && stay.at(-1)!.date < to)
    if (isPlanned(laterThan(skill, step.exercise)) || wasAway(last.date, day.date)) return none
    const isReady = before && reachedInARow(before, last, asked, plannedSets) && !wasAway(before.date, last.date)
    return { ...none, standing: isReady ? 'ready' : 'once', to: next }
  }

  // Too hard for the target, not for upTo: planning more doesn't make the step harder.
  const here = counted.map((session) => ({ date: session.date, tooHard: isTooHard(session, step.target) }))
  const below = daysOf(previous, day)
  const stay = staysAmong(here, datesOf(below), datesOf(below.filter(({ trained }) => trained))).at(-1)
  if (!previous.length || !stay || !wasTooHard(stay) || isPlanned(previous) || below.some(({ date }) => date > stay.at(-1)!.date)) return none
  const known = previous.filter((id) => day.own.some(({ libraryId, doneOn }) => libraryId === id && doneOn.some((date) => date < day.date)))
  return { ...none, standing: 'back', to: known.length ? known : previous }
}

/** A day at a step. tooHard: the step was; trained: it was more than a warm-up (isTrained). */
type StepDay = { date: string; tooHard: boolean; trained?: boolean }

const datesOf = (days: readonly { date: string }[]) => days.map(({ date }) => date)

/** The days one of these steps was done on in the last year before the day, oldest first; of two on a day the better. */
function daysOf(steps: string[], { own, date: on }: { own: readonly LoggedExercise[]; date: string }): StepDay[] {
  const from = addDays(on, -yearDays)
  const byDate = new Map<string, StepDay>()
  for (const id of steps) {
    const { target } = stepOf(id)!.step
    const mine = own.filter(({ libraryId }) => libraryId === id)
    const sessions = new Map(stepSessions(mine).map((session) => [session.date, session]))
    for (const date of mine.flatMap(({ doneOn }) => doneOn).filter((date) => date > from && date < on)) {
      const session = sessions.get(date) // (none: nothing noted, or it can't be judged)
      const that = byDate.get(date)
      const tooHard = !!session && isTooHard(session, target) && that?.tooHard !== false
      byDate.set(date, { date, tooHard, trained: (!!session && isTrained(session, target)) || !!that?.trained })
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

/**
 * The stays at a step among its days: two or more in a row without a day at the step below in between. A single day is
 * only a try, and so is one on a day the step below was trained: neither says that one moved up.
 */
function staysAmong(days: StepDay[], below: string[], trainedBelow: string[]): StepDay[][] {
  const stays: StepDay[][] = []
  for (const day of days.filter(({ date }) => !trainedBelow.includes(date))) {
    const last = stays.at(-1)?.at(-1)
    if (last && !below.some((date) => date > last.date && date < day.date)) stays.at(-1)!.push(day)
    else stays.push([day])
  }
  return stays.filter((stay) => stay.length > 1)
}

/** Whether a stay ended with the step too hard twice in a row: what back says then. */
function wasTooHard(stay: StepDay[]) {
  const [before, last] = stay.slice(-2)
  return before.tooHard && last.tooHard && isSoonAfter(last.date, before.date)
}

/**
 * What a step asks for after a failed move up, one that ended with the next step too hard, or one would move up and back
 * without end: a fifth more than was reached before it (15 → 18 s, 3 → 4 reps), twice as much after a second one within
 * a year. Half a year after the last it is forgotten. 0: nothing more; so also for a move made before the target was
 * reached, or from an easier setting than now.
 */
function amountAfterFailing(target: Target, sessions: StepSession[], away: StepDay[][], on: string) {
  const failed = away.filter(wasTooHard).flatMap((stay) => {
    const before = countedFor(
      target,
      sessions.filter(({ date }) => date < stay[0].date),
    ).slice(-2)
    const amount = Math.max(0, ...before.map((session) => amountReached(session, target)))
    return amount < target.amount || isEasier(before.at(-1)!, sessions.at(-1)!) ? [] : [{ amount, until: addDays(stay.at(-1)!.date, failedDays) }]
  })
  if (!failed.some(({ until }) => on < until)) return 0
  const most = Math.max(...failed.map(({ amount }) => amount))
  return failed.length > 1 ? most * 2 : Math.ceil((most * 6) / 5)
}

/** The reps to plan a new step with: from 60 % of its target up to it, "5–8", "9–15 s". */
export const plannedReps = ({ amount }: Target, measure: 'reps' | 'seconds') => `${Math.ceil((amount * 6) / 10)}–${amount}${measure === 'seconds' ? ' s' : ''}`
