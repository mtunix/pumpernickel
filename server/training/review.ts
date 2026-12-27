// A week of training in short, for Monday's check-in (energy/nutrition-history.ts): the days trained, the sets per
// muscle group, new personal records, the exercises in a stall and whether a lift got weaker. Read from the log, the
// plan and the records; nothing of it is stored.
import type { EntityManager } from '@mikro-orm/core'
import { addDays, datesIn } from '../../shared/dates.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { beats, bestOf, hintRange, isDone, isRanked, rankingOf, type BandEnds, type SetValues } from '../../shared/training/rules.ts'
import { fits, isLighter, setsOf, stallOf, type StallSession } from '../../shared/training/stall.ts'
import type { GroupWeek } from '../../shared/training/week.ts'
import { loadWeightLog } from '../body/index.ts'
import { type AskedExercise, asksFrom } from './asks.ts'
import { bandsOf } from './bands.ts'
import { Exercise, Milestone } from './entities.ts'
import { trainingWeek } from './week.ts'
import { calendarOf, keptApart } from './plan.ts'
import { recordSetsOf, recordSteps } from './records.ts'
import { loggingOf, sessionsOf, skippedIn, type Logging } from './stall.ts'

/** Weeks before the week whose best sets last week's are held against ("weaker"). */
const weeksBefore = 4

type Named = { exerciseId: number; name: string }

export type TrainingReview = {
  days: { done: number; planned: number } // with sets done; planned (isPlanned, or done with something required skipped)
  groups: GroupWeek[] // planned: what was left undone
  bests: (Named & SetValues & { setting: number | null })[] // the record of each exercise that went up
  stalled: (Named & { sessions: number; since: string })[]
  weaker: boolean // an exercise's best set was below its best of the four weeks before (gotWeaker)
}

/** The week from..to (Monday to Sunday); null without sets or a plan in it. */
export async function trainingReview(em: EntityManager, from: string, to: string): Promise<TrainingReview | null> {
  const { groups } = await trainingWeek(em, from, from) // from Monday on: what every day of it had planned
  const calendar = await calendarOf(em)
  const asksOn = await asksFrom(em, from, to, calendar)
  const days = datesIn(from, to).map((date) => ({ date, exercises: asksOn(date).exercises }))
  const done = days.filter((day) => day.exercises.some(({ setsDone }) => setsDone > 0))
  const planned = days.filter((day) => isPlanned(day.exercises, done.includes(day)))
  // The first plan covers the days before it started too (planIdIn), but nobody missed those: a week before it, with
  // nothing done, has no plan either.
  const isBefore = (date: string) => date < calendar.plans[0].startsOn && !holidayOn(calendar.holidays, date)
  if (!done.length && planned.every((day) => isBefore(day.date))) return null

  const milestones = await em.find(Milestone, { date: { $gte: from, $lte: to }, exerciseId: { $ne: null } })
  const rows = days.flatMap((day) => day.exercises)
  const ids = new Set([...rows.filter(({ setsDone }) => setsDone > 0).map(({ exercise }) => exercise.id), ...milestones.map((m) => m.exerciseId!)])
  const exercises = (await em.find(Exercise, { id: { $in: [...ids] } }, { orderBy: { name: 'asc' } })).filter((exercise) => isRanked(exercise.track))
  const bands = await bandsOf(em)
  const weights = await loadWeightLog(em)
  const after = addDays(to, 1)
  const setsBefore = await recordSetsOf(
    em,
    exercises.map((exercise) => exercise.id),
    after,
  )
  const skippedOn = await skippedIn(em, [...ids])
  const review: TrainingReview = { days: { done: done.length, planned: planned.length }, groups, bests: [], stalled: [], weaker: false }
  for (const exercise of exercises) {
    const named = { exerciseId: exercise.id, name: exercise.name }
    const logging = loggingOf(exercise)
    const sets = setsBefore.get(exercise.id)!
    const steps = recordSteps(sets, rankingOf(logging, bands))
    const best = steps.at(-1)
    if (best && steps.length > 1 && best.date >= from) {
      const { reps, weightKg, easierReps, timedReps, bands, setting } = best
      review.bests.push({ ...named, reps, weightKg, easierReps, timedReps, bands, setting })
    }
    // Sessions kept apart on a holiday are a run of their own, and held against each other only.
    const sessions = sessionsOf(sets, logging, weights, skippedOn(exercise.id))
    const isApart = (session: StallSession) => keptApart(calendar.holidays, session.date, exercise.id)
    const runs = [true, false].map((apart) => sessions.filter((session) => isApart(session) === apart)).filter((run) => (run.at(-1)?.date ?? '') >= from)
    // Only what the Training page has a next step for: not "hold" or "~10 min", and nothing the week had no plan for.
    const reps = rows.filter((row) => row.exercise.id === exercise.id).map((row) => row.reps)
    const stalls = runs
      .filter((run) => reps.some((planned) => hintRange(planned, exercise.track, run.at(-1)!.sets)))
      .map((run) => stallOf(run, logging, bands, after))
      .filter((stall) => stall !== null)
    if (stalls.length) {
      const { sessions, since } = stalls.reduce((a, b) => (b.sessions > a.sessions ? b : a))
      review.stalled.push({ ...named, sessions, since })
    }
    review.weaker ||= runs.some((run) => gotWeaker(run, logging, bands, from))
  }
  return review
}

/**
 * Whether a day counts as planned: as Training counts "x of y done", an optional exercise once it is done, a skipped one not.
 * One swapped in counts in the place of the planned one, done or not. With sets done, a day whose required exercises
 * were all skipped is one too: something else was done instead.
 */
function isPlanned(exercises: AskedExercise<{ id: number }>[], isTrained: boolean) {
  return exercises.some(({ sets, optional, setsDone, logged, skipped, extra, insteadOf }) => {
    if (extra) return exercises.some((row) => row.exercise.id === insteadOf && (!row.optional || isDone(row.setsDone + setsDone, row.sets)))
    return skipped ? isTrained && !optional : !optional || (logged && isDone(setsDone, sets))
  })
}

/**
 * Whether the best set from `from` on is below the best of the four weeks before (false without one in either). Not
 * when it is as much lighter as a lighter week on purpose is (stall.ts isLighter), nor when every session since was cut
 * short, by a swap.
 */
function gotWeaker(sessions: StallSession[], logging: Logging, bands: readonly BandEnds[], from: string) {
  const ranking = rankingOf(logging, bands)
  const best = (some: StallSession[]) => bestOf(some.filter((session) => fits(session.sets, logging)).flatMap(setsOf), ranking)
  const since = sessions.filter((session) => session.date >= from)
  if (since.every((session) => session.cutShort)) return false
  const now = best(since)
  const before = best(sessions.filter((session) => session.date >= addDays(from, -7 * weeksBefore) && session.date < from))
  return !!now && !!before && beats(before, now, ranking) && !isLighter(now, before, ranking)
}
