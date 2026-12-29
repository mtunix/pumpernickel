// A person's sessions of an exercise as a target of a skill judges them (docs/reference/how-it-counts.md, "Skills"):
// which sets count, how many of them have to reach it, and when two sessions are two in a row. The rules on top are
// standing.ts (a step on the Training day) and answers.ts (a skill as a whole).
import { addDays } from '../../dates.ts'
import { isHarder, isRanked, type Setting, type SetValues } from '../rules.ts'
import { breakDays, type StallExercise, type StallSession } from '../stall.ts'
import { starterExercises } from '../starter/exercises.ts'
import type { Target } from './skills.ts'

/** One of the person's exercises: what it logs, and the library exercise it is linked to. */
export type JudgedExercise = StallExercise & { id: number; libraryId: string | null; measure: string }

/** A day's sets of a library exercise, of all the person's exercises linked to it. */
export type StepSession = {
  date: string
  /** The reps or seconds of the sets done without help, as logged. */
  amounts: number[]
  /** Which of these had kg added. */
  loaded: boolean[]
  /** Those of the best set, helped or not. */
  best: number
  /** How many sets noted them, helped or not. */
  sets: number
  cutShort: boolean
  /** The setting each of those exercises was done at. */
  levels: { exerciseId: number; setting?: Setting | null; value: number | null }[]
}

/** What says whether an exercise can be judged as a step (isTracked). */
export type StepExercise = Pick<JudgedExercise, 'id' | 'libraryId' | 'track' | 'measure'>

const measures = new Map<string, string>(starterExercises.map(({ id, measure = 'reps' }) => [id, measure]))

/** What a library exercise counts. */
export const measureOf = (libraryId: string) => measures.get(libraryId)

/** Whether what an exercise counts is what its library exercise does, so an amount means the same. */
export const countsAlike = ({ libraryId, measure }: StepExercise) => measureOf(libraryId ?? '') === measure

/** Whether an exercise's sessions can be held against a target: it notes an amount per set, and the library's. */
export const isTracked = (exercise: StepExercise) => isRanked(exercise.track) && countsAlike(exercise)

const doneWithBands = new Set<string>(starterExercises.filter(({ assisted }) => assisted).map(({ id }) => id))

/** Whether helping bands are what a library exercise is (band-assisted pull-ups): then they are no help to it. */
export const isDoneWithBands = (libraryId: string | null | undefined) => doneWithBands.has(libraryId ?? '')

/**
 * Whether a set was done with help: a negative kg, or bands where they help, unless they are the exercise itself. Not only
 * by what the exercise logs now (bandOrderOf): one that logged helping bands before is still marked so, and those sets were
 * helped all the same.
 */
export const isHelped = (
  { weightKg, bands }: Pick<SetValues, 'weightKg' | 'bands'>,
  { track, assisted, libraryId }: Pick<JudgedExercise, 'track' | 'assisted' | 'libraryId'>,
) => (weightKg ?? 0) < 0 || (!!assisted && !isDoneWithBands(libraryId) && track !== 'weighted_bands' && !!bands?.length)

/** The sessions of exercises linked to one library exercise, together by date, oldest first; none of an untracked one. */
export function stepSessions(own: readonly (JudgedExercise & { sessions: readonly StallSession[] })[]): StepSession[] {
  const byDate = new Map<string, StepSession>()
  for (const { sessions, ...exercise } of own.filter(isTracked))
    for (const { date, sets, setting, cutShort = false } of sessions) {
      const counted = sets.filter((set) => set.reps !== null)
      if (!counted.length) continue
      const unhelped = counted.filter((set) => !isHelped(set, exercise))
      const that = byDate.get(date)
      byDate.set(date, {
        date,
        amounts: [...(that?.amounts ?? []), ...unhelped.map((set) => set.reps!)],
        loaded: [...(that?.loaded ?? []), ...unhelped.map(({ weightKg }) => (weightKg ?? 0) > 0)],
        best: Math.max(that?.best ?? 0, ...counted.map((set) => set.reps!)),
        sets: (that?.sets ?? 0) + counted.length,
        cutShort: cutShort && (that?.cutShort ?? true), // swapped halfway for the other: not cut short together
        levels: [...(that?.levels ?? []), { exerciseId: exercise.id, setting: exercise.setting, value: setting }],
      })
    }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}

/**
 * How many sets of a session have to reach a target: as many as planned (the lower end, 0: not planned, or the plan
 * plays no part) or as were done, whichever is more, but at least 2 and never more than the target asks for.
 */
export const setsAsked = (target: Target, session: Pick<StepSession, 'sets'>, planned = 0) => Math.min(target.sets, Math.max(2, planned, session.sets))

/** Whether a session reached a target: enough of its sets without help did. */
export const reaches = (session: Pick<StepSession, 'amounts' | 'sets'>, target: Target, planned = 0) =>
  session.amounts.filter((amount) => amount >= target.amount).length >= setsAsked(target, session, planned)

/** What a session came to: the amount of the last of its best sets without help, as many as asked; 0 with too few of them. */
export const amountReached = (session: StepSession, target: Target) => session.amounts.toSorted((a, b) => b - a)[setsAsked(target, session) - 1] ?? 0

/**
 * Whether not even the best set, with help or without, came to a third of a target, in whole reps or seconds: too
 * hard for now. One clean rep of 3 × 5 is not, nor of any target; none at all is.
 */
export const isTooHard = (session: StepSession, target: Target) => session.best < Math.max(1, Math.floor(target.amount / 3))

/** Whether it came to less than exactly a third, 1 s of a 5 s front lever too: that says nothing of the steps before it. */
export const isOnlyTry = (session: StepSession, target: Target) => session.best * 3 < target.amount

/** The sessions that count for a target: all but those cut short, of which only one that reached it does. */
export const countedFor = (target: Target, sessions: readonly StepSession[], planned = 0) =>
  sessions.filter((session) => !session.cutShort || reaches(session, target, planned))

/** Whether a day comes so soon after another that what was done then still says something: the stall rule's break. */
export const isSoonAfter = (date: string, before: string) => date < addDays(before, breakDays)

/** Whether two neighbouring sessions reached a target in a row: soon after each other, the later at no easier setting. */
export const reachedInARow = (earlier: StepSession, later: StepSession, target: Target, planned = 0) =>
  reaches(earlier, target, planned) && reaches(later, target, planned) && isSoonAfter(later.date, earlier.date) && !isEasier(later, earlier)

/** Whether any of a session's exercises was done at an easier setting than in another. */
export const isEasier = (session: StepSession, before: StepSession) =>
  session.levels.some(({ exerciseId, setting, value }) =>
    before.levels.some((then) => setting && then.exerciseId === exerciseId && isHarder(then.value, value, setting.harder)),
  )
