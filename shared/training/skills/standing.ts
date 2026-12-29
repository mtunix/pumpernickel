// What the Training day says of an exercise that is a step of a skill one follows (docs/reference/how-it-counts.md,
// "Skills"): ready for the next step, the target once more, better a step back, or nothing. Pure; the client's
// next-step hint (client/training/progression.ts) says it, and changes the plan only on a tap.
import { addDays } from '../../dates.ts'
import { repRange, setRange } from '../rules.ts'
import type { StallSession } from '../stall.ts'
import { laterThan, nextOf, opens, previousOf, stepOf } from './graph.ts'
import { exercisesFor, goalOf, type KnownExercise, reachedOn } from './reached.ts'
import {
  amountReached,
  countedFor,
  isEasier,
  isSoonAfter,
  isTooHard,
  isTracked,
  reachedInARow,
  reaches,
  stepSessions,
  type JudgedExercise,
  type StepSession,
} from './sessions.ts'
import type { Skill, Target } from './skills.ts'

/** How long after a failed move up a step asks for more than its target: half a year. */
const failedDays = 182

/**
 * An entry of the Training day as a step. to: the steps to go to (library ids), empty without a standing; upTo: the
 * reps or seconds to reach, more than the target's when the plan or a failed move asks for more. goalReached: the
 * skill's goal was, not long ago, by whatever says so (reached.ts): then no step leads anywhere, only the goal back when it
 * was too hard since. next: for the goal, the skills that build on this one and are not reached yet (ids); for any other
 * step none.
 */
export type DaySkill = { id: string; standing: 'ready' | 'once' | 'back' | null; to: string[]; upTo: number; goalReached: boolean; next: string[] }

/** One of the person's exercises with what was logged of it: its sessions, and every date with a set done, noted or not. */
export type LoggedExercise = JudgedExercise & { sessions: readonly StallSession[]; doneOn: readonly string[] }

/** A usual plan: from when on it applies, and the library exercises in it, on any weekday. */
export type StepPlan = { startsOn: string; exercises: readonly string[] }

/**
 * The library exercises that daySkill goes by for a skill: its steps, what can say that its goal is reached, and with the
 * goal on the day the same for the skills that build on it.
 */
export function dayExercisesOf(skill: Skill, onDay: readonly (string | null | undefined)[]): string[] {
  const judged = [skill, ...(onDay.includes(skill.goal) ? opens(skill) : [])]
  return [...new Set([...skill.steps.map(({ exercise }) => exercise), ...judged.flatMap((one) => exercisesFor(goalOf(one)))])]
}

/**
 * What an exercise's step stands at on a date; null when it is no step of a skill followed (their ids, unknown ones
 * passed over).
 * - sets, reps: as planned that day (empty: an extra);
 * - sessions: the exercise's before the date, oldest first, as the stall takes them;
 * - planned: the library exercises in the plan in force on the date or in the usual one from then on, on any weekday;
 * - plans: the usual plans by their start, at least up to the date: they part a stay at a step from tries;
 * - own: the person's exercises that are the steps right before and after this one (others are passed over);
 * - known: those that say whether a goal is reached (dayExercisesOf), with what was logged before the date.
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
    plans: readonly StepPlan[]
    own: readonly LoggedExercise[]
    known: readonly KnownExercise[]
  },
): DaySkill | null {
  const found = stepOf(exercise.libraryId ?? '')
  if (!found || !day.followed.includes(found.skill.id)) return null
  const { skill, step } = found
  const sessions = stepSessions([{ ...exercise, sessions: day.sessions }])
  const [next, previous] = [nextOf(skill, step.exercise), previousOf(skill, step.exercise)]
  const nextDays = daysOf(next, day)
  const stays = staysAmong(
    daysOf(next, day, (id, date) => plannedSince([id], day.plans, date) !== null),
    next,
    day.plans,
  )

  const upTo = Math.max(step.target.amount, repRange(day.reps)?.max ?? 0, amountAfterFailing(step.target, sessions, failedStay(nextDays, stays), day.date))
  const reached = reachedOn(goalOf(skill), day.known)
  const goalReached = reached !== null && isSoonAfter(day.date, reached)
  const buildingOn = step.exercise === skill.goal ? opens(skill).filter((other) => reachedOn(goalOf(other), day.known) === null) : []
  const none: DaySkill = { id: skill.id, standing: null, to: [], upTo, goalReached, next: buildingOn.map(({ id }) => id) }
  const asked: Target = { ...step.target, amount: upTo }
  const plannedSets = day.sets ? setRange(day.sets).min : 0
  const counted = countedFor(asked, sessions, plannedSets)
  const [last, before] = counted.toReversed()
  if ((goalReached && step.exercise !== skill.goal) || !isTracked(exercise) || !last || !isSoonAfter(day.date, last.date)) return none

  const isPlanned = (steps: string[]) => steps.some((id) => day.planned.includes(id))
  if (next.length && reaches(last, asked, plannedSets)) {
    /** Whether one moved up and back between two dates, so what came before starts anew. */
    const wasAway = (from: string, to: string) => stays.flat().some(({ date }) => date > from && date < to)
    if (isPlanned(laterThan(skill, step.exercise)) || wasAway(last.date, day.date)) return none
    const isReady = before && reachedInARow(before, last, asked, plannedSets) && !wasAway(before.date, last.date)
    return { ...none, standing: isReady ? 'ready' : 'once', to: next }
  }

  // Too hard for the target, not for upTo: planning more doesn't make the step harder.
  const isHere = [step.exercise]
  const since = plannedSince(isHere, day.plans, day.date)
  const here = counted.filter(({ date }) => since !== null && plannedSince(isHere, day.plans, date) === since)
  // Just reached, by one lucky try maybe: what counts is only what came after it.
  const lately = goalReached ? here.filter(({ date }) => date > reached) : here
  const isBack = endedTooHard(lately.map((session) => ({ date: session.date, tooHard: isTooHard(session, step.target) })))
  if (!previous.length || !isBack || isPlanned(previous)) return none
  const known = previous.filter((id) => day.own.some(({ libraryId, doneOn }) => libraryId === id && doneOn.some((date) => date < day.date)))
  return { ...none, standing: 'back', to: known.length ? known : previous }
}

/** A day at a step. tooHard: the step was; reached: its target was. */
type StepDay = { date: string; tooHard: boolean; reached: boolean }

/** The days one of these steps was done on before the day, those that count of each, oldest first; of two on a day the better. */
function daysOf(
  steps: string[],
  { own, date: on }: { own: readonly LoggedExercise[]; date: string },
  counts: (step: string, date: string) => boolean = () => true,
): StepDay[] {
  const byDate = new Map<string, StepDay>()
  for (const id of steps) {
    const { target } = stepOf(id)!.step
    const mine = own.filter(({ libraryId }) => libraryId === id)
    const sessions = new Map(stepSessions(mine).map((session) => [session.date, session]))
    for (const date of mine.flatMap(({ doneOn }) => doneOn).filter((date) => date < on && counts(id, date))) {
      const session = sessions.get(date) // (none: nothing noted, or it can't be judged)
      const that = byDate.get(date)
      const tooHard = !!session && isTooHard(session, target) && that?.tooHard !== false
      byDate.set(date, { date, tooHard, reached: (!!session && reaches(session, target)) || !!that?.reached })
    }
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

/**
 * Since when the usual plans up to a date have one of these steps without a break: the start of the first of them; null
 * when the one in force then has none. The first plan of all applies to the days before it too.
 */
const plannedSince = (steps: string[], plans: readonly StepPlan[], date: string) =>
  plans
    .filter(({ startsOn }, i) => i === 0 || startsOn <= date)
    .reduce<string | null>((since, plan) => (steps.some((id) => plan.exercises.includes(id)) ? (since ?? plan.startsOn) : null), null)

/**
 * The stays at these steps among the days one of them was done as planned: together until the usual plan had none of them
 * any more. Any other day is a try, also at one of two steps while the other is planned.
 */
function staysAmong(planned: StepDay[], steps: string[], plans: readonly StepPlan[]): StepDay[][] {
  const stays = new Map<string, StepDay[]>()
  for (const day of planned) {
    const since = plannedSince(steps, plans, day.date)!
    stays.set(since, [...(stays.get(since) ?? []), day])
  }
  return [...stays.values()]
}

/** Whether the last two days at a step were too hard, soon after each other. */
function endedTooHard(days: Pick<StepDay, 'date' | 'tooHard'>[]) {
  const [last, before] = days.toReversed()
  return !!before && before.tooHard && last.tooHard && isSoonAfter(last.date, before.date)
}

/**
 * The last failed move up: a stay that ended too hard. Forgotten once a later one ended better, or a day since it began
 * reached the target; a later one that ended with a single day too hard says nothing yet.
 */
function failedStay(days: StepDay[], stays: StepDay[][]) {
  const stay = stays.findLast((stay) => endedTooHard(stay) || !stay.at(-1)!.tooHard)
  return stay && endedTooHard(stay) && !days.some(({ date, reached }) => reached && date >= stay[0].date) ? stay : null
}

/**
 * What a step asks for after a failed move up, or one would move up and back without end: a fifth more than was reached
 * before it (15 → 18 s, then 18 → 22 s), so each new try follows real progress. 0, nothing more: when that is long ago,
 * for a move made before the target was reached, and for one from an easier setting than now.
 */
function amountAfterFailing(target: Target, sessions: StepSession[], failed: StepDay[] | null, on: string) {
  if (!failed || on >= addDays(failed.at(-1)!.date, failedDays)) return 0
  const before = countedFor(
    target,
    sessions.filter(({ date }) => date < failed[0].date),
  ).slice(-2)
  const reached = Math.max(0, ...before.map((session) => amountReached(session, target)))
  return reached < target.amount || isEasier(before.at(-1)!, sessions.at(-1)!) ? 0 : Math.ceil((reached * 6) / 5)
}

/** The reps to plan a new step with: from 60 % of its target up to it, "5–8", "9–15 s"; for one or two that is just these: "1". */
export function plannedReps({ amount }: Target, measure: 'reps' | 'seconds') {
  const least = Math.ceil((amount * 6) / 10)
  return `${least < amount ? `${least}–${amount}` : amount}${measure === 'seconds' ? ' s' : ''}`
}
