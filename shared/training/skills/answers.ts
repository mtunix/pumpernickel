// A skill as the API answers it (docs/reference/how-it-counts.md, "Skills"): how far a person is, worked out each time
// from what they logged and plan, so nothing of it is stored but which skills they follow. Pure: the server reads the
// rows (of exercisesOf) and calls skillSummary or skillDetail. Here the target alone counts, never the planned range.
import { families } from '../library/families.ts'
import type { SetValues } from '../rules.ts'
import { type StarterExercise, starterExercises } from '../starter/exercises.ts'
import type { StallSession } from '../stall.ts'
import { laterThan, levelOf, levelsOf, nextOf, stepOf } from './graph.ts'
import {
  countedFor,
  countsAlike,
  isHelped,
  isSoonAfter,
  isOnlyTry,
  isTracked,
  reachedInARow,
  reaches,
  setsAsked,
  stepSessions,
  type JudgedExercise,
  type StepExercise,
  type StepSession,
} from './sessions.ts'
import type { Need, Skill, SkillStep, Target } from './skills.ts'

export type StepState = 'reached' | 'training' | 'passed' | 'open'

/** step: the one the person is on (a library id), at `level` of `levels`; done: the goal is reached. */
export type SkillSummary = { id: string; followed: boolean; step: string; level: number; levels: number; done: boolean }

/** before: the step it is asked for; null: for the skill. */
export type NeedAnswer = { exercise: string; target: Target; met: boolean; before: string | null }

/**
 * exerciseId: the person's exercise that is this step, not archived; tracked: whether its sessions can be held against
 * the target; planned: its weekdays (1–7) in the usual plan in force; best: the session nearest the target, its sets
 * without help.
 */
export type StepAnswer = {
  exercise: string
  target: Target
  level: number
  state: StepState
  exerciseId: number | null
  tracked: boolean
  planned: number[]
  best: { date: string; amounts: number[] } | null
}

/** A day on the way to the goal. amount: its best set without help; value: the level plus the share of its target. */
export type LinePoint = { date: string; exercise: string; level: number; amount: number; value: number }

export type SkillDetail = SkillSummary & { needs: NeedAnswer[]; steps: StepAnswer[]; line: LinePoint[] }

/**
 * What moving to a step did: the person's exercise, the plan it is in now (the first that has it) and from when; and the
 * last day of the holiday it starts in, whose own week goes on until then (null: none).
 */
export type StepMoved = { exerciseId: number; planId: number; startsOn: string; holidayUntil: string | null }

/** What moving to a step would do now. replaces: `from` is planned, in the plan in force from startsOn on or a later one, so the new step takes its place; else one picks weekdays. */
export type StepPreview = {
  replaces: boolean
  startsOn: string // the first day it is in force
  holidayUntil: string | null // the last day of the holiday startsOn lies in, whose week stays
  days: PreviewDay[] // replaces: every day that changes, by plan, then weekday; else empty
  taken: number[] // not replaces: the weekdays that have the step already
}
/** plan: the first day of the later plan it is in, null: the one in force from startsOn. isThere: the day has the new step already, with these sets and reps; the old one goes. */
export type PreviewDay = { plan: string | null; weekday: number; sets: string; reps: string; isThere: boolean }

/**
 * One of the person's exercises linked to the library, archived ones too, with what was logged of it up to the day
 * asked: its sessions (as the stall takes them), its milestones, and every date with a set done, noted or not.
 */
export type OwnExercise = JudgedExercise & {
  archived: boolean
  sessions: readonly StallSession[]
  milestones: readonly (Pick<SetValues, 'reps' | 'weightKg'> & { date: string })[]
  doneOn: readonly string[]
}

/** planned: the entries of the usual plan in force; on: today. */
export type SkillInputs = {
  own: readonly OwnExercise[]
  planned: readonly { exerciseId: number; weekday: number }[]
  followed: boolean
  on: string
}

/** The library exercises an answer about a skill goes by: its steps, the needs, and what is harder than these or its goal. */
export const exercisesOf = (skill: Skill): string[] => [
  ...new Set([
    ...skill.steps.map(({ exercise }) => exercise),
    ...harderThan(skill.goal),
    ...needsOf(skill).flatMap(({ exercise }) => [exercise, ...harderThan(exercise)]),
  ]),
]

export const skillSummary = (skill: Skill, inputs: SkillInputs) => summaryOf(skill, placedSteps(skill, inputs), inputs.followed)

export function skillDetail(skill: Skill, inputs: SkillInputs): SkillDetail {
  const steps = placedSteps(skill, inputs)
  return {
    ...summaryOf(skill, steps, inputs.followed),
    needs: needsOf(skill).map((need) => ({ ...need, met: isMet(need, inputs.own) })),
    steps: steps.map(({ exercise, target, level, state, inUse, planned, sessions }) => ({
      exercise,
      target,
      level,
      state,
      exerciseId: inUse?.id ?? null,
      tracked: !inUse || isTracked(inUse),
      planned,
      best: bestSession(sessions, target),
    })),
    line: lineOf(steps),
  }
}

function summaryOf(skill: Skill, steps: PlacedStep[], followed: boolean): SkillSummary {
  const step = currentStep(skill, steps)
  const done = steps.some(({ exercise, state }) => exercise === skill.goal && state === 'reached')
  return { id: skill.id, followed, step, level: levelOf(skill, step), levels: levelsOf(skill), done }
}

/**
 * Of the person's exercises that are one step the one to go on with: a planned one before others, then one that can be
 * judged, else the first; undefined without any.
 */
export function goOnWith<E extends StepExercise>(mine: readonly E[], isPlanned: (exercise: E) => boolean): E | undefined {
  const rank = (exercise: E) => (isPlanned(exercise) ? 2 : 0) + (isTracked(exercise) ? 1 : 0)
  return mine.toSorted((a, b) => rank(b) - rank(a) || a.id - b.id)[0]
}

/** A step with what the person logged and plans of it. */
type PlacedStep = SkillStep & {
  level: number
  sessions: StepSession[]
  /** The person's exercise to go on with, not archived (goOnWith). */
  inUse?: OwnExercise
  planned: number[]
  isTraining: boolean
  /** The last day it was really done (doneFor); undefined: never. */
  lastDone?: string
  state: StepState
}

function placedSteps(skill: Skill, { own, planned, on }: SkillInputs): PlacedStep[] {
  const steps = skill.steps.map((step) => {
    const mine = own.filter(({ libraryId }) => libraryId === step.exercise)
    const weekdaysOf = ({ id }: OwnExercise) => planned.filter(({ exerciseId }) => exerciseId === id).map(({ weekday }) => weekday)
    const sessions = stepSessions(mine)
    return {
      ...step,
      level: levelOf(skill, step.exercise),
      sessions,
      inUse: goOnWith(
        mine.filter(({ archived }) => !archived),
        (exercise) => weekdaysOf(exercise).length > 0,
      ),
      planned: [...new Set(mine.flatMap(weekdaysOf))].sort(),
      lastDone: mine
        .flatMap((exercise) => doneFor(exercise, step.target))
        .sort()
        .at(-1),
      isReached: step.exercise === skill.goal ? isMet(step, own) : isReachedTwice(step.target, sessions),
    }
  })
  // Planned is what one trains; what was logged says so only for someone who plans none of the steps: a week after
  // going back, the harder step is no longer it.
  const anyPlanned = steps.some((step) => step.planned.length)
  const training = new Set<string>(
    steps.filter(({ planned, lastDone }) => (anyPlanned ? planned.length > 0 : !!lastDone && isSoonAfter(on, lastDone))).map(({ exercise }) => exercise),
  )
  const begun = new Set<string>(
    steps.filter(({ exercise, isReached, lastDone }) => isReached || lastDone || training.has(exercise)).map(({ exercise }) => exercise),
  )
  return steps.map(({ isReached, ...step }) => {
    const isTraining = training.has(step.exercise)
    const isPassed = laterThan(skill, step.exercise).some((id) => begun.has(id))
    return { ...step, isTraining, state: isReached ? 'reached' : isTraining ? 'training' : isPassed ? 'passed' : 'open' }
  })
}

/**
 * The step a person is on: the last one they train, reached or not (they are on it until they move). Training none, the
 * one after the furthest reached or passed (of several the one done last, else the first), or the goal once it is that.
 */
function currentStep(skill: Skill, steps: PlacedStep[]): string {
  const training = steps.filter(({ isTraining }) => isTraining).at(-1)
  if (training) return training.exercise
  const behind = steps.filter(({ state }) => state === 'reached' || state === 'passed')
  if (!behind.length) return steps[0].exercise
  const furthest = behind.reduce((far, step) => (step.level >= far.level ? step : far)).exercise
  const next = steps.filter(({ exercise }) => nextOf(skill, furthest).includes(exercise))
  return next.length ? next.reduce((last, step) => ((step.lastDone ?? '') > (last.lastDone ?? '') ? step : last)).exercise : furthest
}

/**
 * The dates an exercise was done on, but those where even the best set was only a try (isOnlyTry): one second of a front
 * lever for fun is no training of it, and passes no step. What can't be judged counts.
 */
function doneFor(exercise: OwnExercise, target: Target) {
  const tries = new Set(stepSessions([exercise]).flatMap((session) => (isOnlyTry(session, target) ? session.date : [])))
  const milestones = exercise.milestones.filter(({ reps }) => countsAlike(exercise) && (reps ?? 0) * 3 >= target.amount)
  return [...exercise.doneOn.filter((date) => !tries.has(date)), ...milestones.map(({ date }) => date)]
}

/** A step before the goal: reached in two sessions in a row at some time. */
function isReachedTwice(target: Target, sessions: StepSession[]) {
  const counted = countedFor(target, sessions)
  return counted.some((session, i) => i > 0 && reachedInARow(counted[i - 1], session, target))
}

/** Reached in one session, or as a milestone entered by hand. */
const isReachedOnce = (target: Target, own: readonly OwnExercise[]) =>
  stepSessions(own).some((session) => reaches(session, target)) ||
  own.some(
    (exercise) =>
      countsAlike(exercise) &&
      exercise.milestones.some((milestone) => (milestone.reps ?? 0) >= target.amount && !isHelped({ ...milestone, bands: null }, exercise)),
  )

/** The needs of a skill, then those of its steps. */
const needsOf = (skill: Skill): (Need & { before: string | null })[] => [
  ...skill.needs.map((need) => ({ ...need, before: null })),
  ...skill.steps.flatMap(({ exercise, needs = [] }) => needs.map((need) => ({ ...need, before: exercise }))),
]

/** The harder exercises than one: later in its family, and the later steps of a skill it is a step of. */
function harderThan(exercise: string): string[] {
  const family: string[] = families.find((ids: string[]) => ids.includes(exercise)) ?? []
  const skill = stepOf(exercise)?.skill
  return [...new Set([...family.slice(family.indexOf(exercise) + 1), ...(skill ? laterThan(skill, exercise) : [])])]
}

const library = new Map<string, StarterExercise>(starterExercises.map((exercise) => [exercise.id, exercise]))
/** Whether kg are what an exercise is about (weighted pull-ups). */
const takesWeight = (id: string) => !!library.get(id)?.needs.includes('added-weight')

/**
 * Whether a need is met, and by the same rule a skill's goal is reached: in one session, or something harder done with a
 * rep (or second) or more and without help. The weighted variation is harder only with kg, and so is the exercise itself
 * with kg where there is one.
 */
function isMet({ exercise, target }: Need, own: readonly OwnExercise[]) {
  const harder = harderThan(exercise)
  const withKg = harder.some(takesWeight) ? [exercise, ...harder.filter(takesWeight)] : []
  return (
    isReachedOnce(
      target,
      own.filter(({ libraryId }) => libraryId === exercise),
    ) ||
    own.some((other) => {
      const id = other.libraryId ?? ''
      const needsKg = withKg.includes(id)
      if (!needsKg && !harder.includes(id)) return false
      const sets = [...other.sessions.flatMap(({ sets }) => sets), ...other.milestones.map((milestone) => ({ ...milestone, bands: null }))]
      return sets.some((set) => (set.reps ?? 0) >= 1 && !isHelped(set, other) && (!needsKg || (set.weightKg ?? 0) > 0))
    })
  )
}

/** The share of a target a session came to: the mean of its best sets without help, as many as asked, missing ones 0. */
function shareOf(session: StepSession, target: Target) {
  const asked = setsAsked(target, session)
  const best = [...session.amounts].sort((a, b) => b - a).slice(0, asked)
  return best.reduce((sum, amount) => sum + Math.min(1, amount / target.amount), 0) / asked
}

/** The session that came nearest the target, the latest of equals; null without a set without help. */
function bestSession(sessions: StepSession[], target: Target): StepAnswer['best'] {
  const shares = countedFor(target, sessions).map((session) => ({ session, share: shareOf(session, target) }))
  const best = shares.filter(({ share }) => share > 0).reduce<(typeof shares)[number] | null>((a, b) => (a && a.share > b.share ? a : b), null)
  return best && { date: best.session.date, amounts: best.session.amounts }
}

/**
 * The way to the goal as one line: per day the level of its step and the share of the target, at most 0.99, so a
 * finished step stays below the start of the next. Of two steps on a day the higher value; days with help only are out.
 */
function lineOf(steps: PlacedStep[]): LinePoint[] {
  const byDate = new Map<string, LinePoint>()
  for (const { exercise, target, level, sessions } of steps)
    for (const session of countedFor(target, sessions).filter(({ amounts }) => amounts.length)) {
      const value = level + Math.min(0.99, shareOf(session, target))
      const { date, amounts } = session
      if (value > (byDate.get(date)?.value ?? 0)) byDate.set(date, { date, exercise, level, amount: Math.max(...amounts), value })
    }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
}
