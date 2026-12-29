// Whether and when a person reached a target once and for all: a skill's goal, or what usually comes before one, by one
// rule for both (docs/reference/how-it-counts.md, "Skills"). So no page calls an exercise done as a need and open as a
// goal. Reaching a step on the way takes more: two sessions in a row (answers.ts, standing.ts).
import { families } from '../library/families.ts'
import type { SetValues } from '../rules.ts'
import { starterExercises } from '../starter/exercises.ts'
import type { StallSession } from '../stall.ts'
import { laterThan, stepOf } from './graph.ts'
import { countsAlike, isHelped, isTracked, measureOf, setsAsked, stepSessions, type JudgedExercise, type StepSession } from './sessions.ts'
import { type Need, type Skill, skills } from './skills.ts'

/** One of the person's exercises with what a target can be held against: its sessions and its milestones. */
export type KnownExercise = JudgedExercise & {
  sessions: readonly StallSession[]
  milestones: readonly (Pick<SetValues, 'reps' | 'weightKg'> & { date: string })[]
}

/** The goal of a skill as a target to reach. */
export const goalOf = (skill: Skill): Need => stepOf(skill.goal)!.step

/** The needs of a skill, then those of its steps. */
export const needsOf = (skill: Skill): (Need & { before: string | null })[] => [
  ...skill.needs.map((need) => ({ ...need, before: null })),
  ...skill.steps.flatMap(({ exercise, needs = [] }) => needs.map((need) => ({ ...need, before: exercise }))),
]

/** The harder exercises than one: later in its family, and the later steps of a skill it is a step of. */
export function harderThan(exercise: string): string[] {
  const family: string[] = families.find((ids: string[]) => ids.includes(exercise)) ?? []
  const skill = stepOf(exercise)?.skill
  return [...new Set([...family.slice(family.indexOf(exercise) + 1), ...(skill ? laterThan(skill, exercise) : [])])]
}

const weighted = new Set<string>(starterExercises.filter(({ needs }) => needs.includes('added-weight')).map(({ id }) => id))
/** Whether kg are what a library exercise is about (weighted pull-ups): without any it is no harder one. */
export const takesWeight = (exercise: string) => weighted.has(exercise)

/** The skills that ask for at least as much of an exercise first: reached, they say that this is too. */
const askingFor = ({ exercise, target }: Need) =>
  skills.filter((skill) => needsOf(skill).some((need) => need.exercise === exercise && need.target.amount >= target.amount))

/** The library exercises that can say a target is reached. (Ends: no skill asks for what needs it, skills.test.ts.) */
export function exercisesFor(need: Need): string[] {
  const asking = askingFor(need).flatMap((skill) => exercisesFor(goalOf(skill)))
  return [...new Set([need.exercise, ...harderThan(need.exercise), ...asking])]
}

/**
 * What says that a target was reached, on which day: sets of an exercise (amounts: those that count, as many as the target
 * asks for; weighted: with kg added in some), the exercise itself or a harder one; or a skill that asks for it first (its id).
 */
export type ReachedBy = { date: string; exercise: string; amounts: number[]; weighted: boolean } | { date: string; skill: string }

/** date: the last day a target was reached on; by: what says so, null once the exercise's own sets without kg did, on any day. */
type Reached = { date: string; by: ReachedBy | null }

/** What was worked out already of a person's exercises: 29 skills ask for the same few again and again. */
type Memory = { sessions: Map<string, StepSession[]>; reached: Map<string, Reached | null> }
const memories = new WeakMap<readonly KnownExercise[], Memory>()

/**
 * The last day a target was reached on, null when never. own: the person's exercises (of exercisesFor) with what counts
 * of them; the same list is only worked out once, so it is not to be changed. A target is reached by any of:
 * - the exercise itself, in one session or as a milestone;
 * - something harder with half the amount in as many sets, or a milestone of that. The exercise itself with kg added is
 *   harder, and a weighted variation only with kg;
 * - a skill that is reached and asks for as much of it first.
 */
export const reachedOn = (need: Need, own: readonly KnownExercise[]): string | null => reached(need, own)?.date ?? null

/**
 * By what a target was reached that its exercise's own sets without kg never did: the latest, of one day the exercise
 * itself, then a harder one, then a skill. Null when they did, or nothing does.
 */
export const reachedBy = (need: Need, own: readonly KnownExercise[]): ReachedBy | null => reached(need, own)?.by ?? null

function reached(need: Need, own: readonly KnownExercise[]): Reached | null {
  const memory: Memory = memories.get(own) ?? { sessions: new Map(), reached: new Map() }
  memories.set(own, memory)
  const { exercise, target } = need
  const key = `${exercise} ${target.sets} ${target.amount}`
  const known = memory.reached.get(key)
  if (known !== undefined) return known

  const bySets = [exercise, ...harderThan(exercise)].flatMap((id) => {
    const asked = amountsAsked(need, id)
    if (!asked) return []
    const mine = own.filter(({ libraryId }) => libraryId === id)
    const sessions = memory.sessions.get(id) ?? stepSessions(mine)
    memory.sessions.set(id, sessions)
    const milestones = mine.flatMap((one) => milestonesOf(one, asked))
    return [
      ...sessions.flatMap((session) => {
        const sets = enoughSets(session, need, asked)
        return sets ? { date: session.date, exercise: id, ...sets } : []
      }),
      ...milestones.map(({ date, reps, weightKg }) => ({ date, exercise: id, amounts: [reps!], weighted: (weightKg ?? 0) > 0 })),
    ]
  })
  const all: Reached[] = [
    ...bySets.map((by) => ({ date: by.date, by: by.exercise === exercise && !by.weighted ? null : by })),
    ...askingFor(need).flatMap((skill) => {
      const that = reached(goalOf(skill), own)
      if (!that) return []
      // Reached only through a third one itself, that is the one the person did.
      const by = that.by && 'skill' in that.by ? that.by : { date: that.date, skill: skill.id }
      return { date: that.date, by }
    }),
  ]
  const last = all.reduce<Reached | null>((last, one) => (last && last.date >= one.date ? last : one), null)
  const answer = last && { date: last.date, by: all.some(({ by }) => !by) ? null : last.by }
  memory.reached.set(key, answer)
  return answer
}

/** The reps or seconds a set has to have: plain, and with kg added (both Infinity: such a set doesn't count). */
type Amounts = { plain: number; loaded: number }

/** What sets of an exercise have to come to for a target: of itself, or of something harder; null when they can't say anything. */
function amountsAsked({ exercise, target }: Need, id: string): Amounts | null {
  if (id === exercise) return { plain: target.amount, loaded: half(target.amount) }
  // Harder, but counted otherwise (dips in reps for a support hold in seconds): half of what it asks for itself.
  const amount = measureOf(id) === measureOf(exercise) ? target.amount : stepOf(id)?.step.target.amount
  return amount === undefined ? null : { plain: takesWeight(id) ? Infinity : half(amount), loaded: half(amount) }
}

const half = (amount: number) => Math.ceil(amount / 2)

/** The sets of a session, without help, that came to that: those without kg where they do alone. Null when too few did (setsAsked). */
function enoughSets(session: StepSession, { target }: Need, { plain, loaded }: Amounts) {
  const sets = session.amounts.map((amount, i) => ({ amount, loaded: session.loaded[i] })).filter((set) => set.amount >= (set.loaded ? loaded : plain))
  const without = sets.filter((set) => !set.loaded)
  const asked = setsAsked(target, session)
  if (sets.length < asked) return null
  const enough = (without.length >= asked ? without : sets).slice(0, target.sets)
  return { amounts: enough.map(({ amount }) => amount), weighted: without.length < asked }
}

/** The milestones of an exercise, done without help, that came to that. */
const milestonesOf = (exercise: KnownExercise, { plain, loaded }: Amounts) =>
  countsAlike(exercise)
    ? exercise.milestones.filter(
        ({ reps, weightKg }) => (reps ?? 0) >= ((weightKg ?? 0) > 0 ? loaded : plain) && !isHelped({ weightKg, bands: null }, exercise),
      )
    : []

/** The least part of an amount that is more than a try of it: a third. */
const isMoreThanTry = (amount: number, asked: number) => amount * 3 >= asked

/**
 * Whether something as hard as a skill's goal was trained, though maybe too little to reach it by that, or nothing that
 * ever could (alike, skills.ts): more than a try (isOnlyTry), of the goal's target or of its own as a step, without help,
 * and a weighted variation with kg. One that logs no amounts counts, as it does as a step.
 */
export function trainedAsHard(skill: Skill, own: readonly (KnownExercise & { doneOn: readonly string[] })[]) {
  const { exercise, target } = goalOf(skill)
  return [...harderThan(exercise), ...(skill.alike ?? [])].some((id) => {
    const amounts = [target.amount, stepOf(id)?.step.target.amount ?? target.amount]
    const asked = measureOf(id) === measureOf(exercise) ? Math.min(...amounts) : amounts[1]
    const counts = (reps: number, isLoaded: boolean) => isMoreThanTry(reps, asked) && (isLoaded || !takesWeight(id))
    return own
      .filter(({ libraryId }) => libraryId === id)
      .some((one) =>
        isTracked(one)
          ? stepSessions([one]).some(({ amounts, loaded }) => amounts.some((amount, i) => counts(amount, loaded[i]))) ||
            milestonesOf(one, { plain: 1, loaded: 1 }).some(({ reps, weightKg }) => counts(reps!, (weightKg ?? 0) > 0))
          : one.doneOn.length > 0,
      )
  })
}
