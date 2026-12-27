// A week of training in short, for Monday's check-in (energy/nutrition-history.ts): the days trained, the sets per
// muscle group, new personal records, the exercises in a stall and whether a lift got weaker. Read from the log, the
// plan and the records; nothing of it is stored.
import type { EntityManager } from '@mikro-orm/core'
import { addDays, weekdayOf } from '../../shared/dates.ts'
import { holidayOn } from '../../shared/training/holidays.ts'
import { beats, bestOf, hintRange, isDone, isRanked, rankingOf, type BandEnds, type SetValues } from '../../shared/training/rules.ts'
import { fits, isLighter, setsOf, stallOf, type StallSession } from '../../shared/training/stall.ts'
import type { GroupWeek, WeekDay } from '../../shared/training/week.ts'
import { loadWeightLog } from '../body/index.ts'
import { bandsOf } from './bands.ts'
import { Exercise, Milestone, PlanEntry, SkippedExercise } from './entities.ts'
import { trainingWeek } from './week.ts'
import { calendarOf, keptApart, planIdIn } from './plan.ts'
import { recordSetsOf, recordSteps } from './records.ts'
import { loggingOf, sessionsOf, skippedIn, type Logging } from './stall.ts'
import { swapsMade } from './swaps.ts'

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
  const { groups, sources } = await trainingWeek(em, from, from) // from Monday on: what every day of it had planned
  const calendar = await calendarOf(em)
  const dates = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  const entries = await em.find(PlanEntry, { planId: { $in: [...new Set(dates.map((date) => Number(planIdIn(calendar, date))))] } })
  /** What the plan in force on a date has of an exercise that day. */
  const entriesOn = (date: string, exerciseId: number) =>
    entries.filter((entry) => entry.exerciseId === exerciseId && entry.weekday === weekdayOf(date) && entry.planId === planIdIn(calendar, date))
  /** Whether an exercise makes its day a planned one: as Training counts "x of y done", an optional one once done, a skipped one not. */
  const isPlanned = ({ date, exerciseId, setsDone, skipped }: WeekDay) =>
    !skipped && entriesOn(date, exerciseId).some((entry) => entry.optional === 0 || isDone(setsDone, entry.sets))
  const done = new Set(sources.days.filter((day) => day.setsDone > 0).map((day) => day.date))
  const planned = new Set(sources.days.filter(isPlanned).map((day) => day.date))
  // Something else done instead of what was planned: a planned day too, unless all of that was optional.
  const skips = await em.find(SkippedExercise, { date: { $in: [...done] } })
  for (const { date, exerciseId } of skips) if (entriesOn(date, exerciseId).some((entry) => entry.optional === 0)) planned.add(date)
  // One swapped in counts in the place of the planned one, done or not.
  const swaps = (await swapsMade(em, from, to)).filter(({ date, instead }) => !entriesOn(date, instead).length)
  const setsOn = (date: string, exerciseId: number) => sources.days.find((day) => day.date === date && day.exerciseId === exerciseId)?.setsDone ?? 0
  for (const { date, planned: exerciseId, instead } of swaps)
    if (entriesOn(date, exerciseId).some((entry) => entry.optional === 0 || isDone(setsOn(date, exerciseId) + setsOn(date, instead), entry.sets)))
      planned.add(date)
  // The first plan covers the days before it started too (planIdIn), but nobody missed those: a week before it, with
  // nothing done, has no plan either.
  const isBefore = (date: string) => date < calendar.plans[0].startsOn && !holidayOn(calendar.holidays, date)
  if (!done.size && [...planned].every(isBefore)) return null

  const milestones = await em.find(Milestone, { date: { $gte: from, $lte: to }, exerciseId: { $ne: null } })
  const ids = new Set([...sources.days.filter((day) => day.setsDone > 0).map((day) => day.exerciseId), ...milestones.map((m) => m.exerciseId!)])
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
  const review: TrainingReview = { days: { done: done.size, planned: planned.size }, groups, bests: [], stalled: [], weaker: false }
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
    const reps = [
      ...dates.flatMap((date) => entriesOn(date, exercise.id)).map((entry) => entry.reps),
      ...swaps
        .filter(({ instead }) => instead === exercise.id)
        .flatMap(({ date, planned, from, to }) => (from.measure === to.measure ? entriesOn(date, planned).map((entry) => entry.reps) : [])),
    ]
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
