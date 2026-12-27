// What other features count from the training (index.ts): the sets done and planned of a date that "From training" is worked
// out from (activities), and the training days (supplements).
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { datesIn, weekdayOf } from '../../shared/dates.ts'
import type { TrainingSource } from '../../shared/activities/from-training.ts'
import { calendarOf, planIdIn } from './plan.ts'
import { Exercise, PlanEntry, SetLog, SkippedExercise } from './entities.ts'
import { groupBy } from '../platform/orm-types.ts'

/**
 * What "From training" is worked out from (shared/activities/from-training.ts), for the dates from..to, read at once
 * (the day energy of a range): date → every exercise that counts as an activity (active ones, and archived ones with
 * sets on the date), with the date's sets done and whether it was skipped.
 */
export async function trainingSourcesFrom(em: EntityManager, from: string, to: string): Promise<(date: string) => TrainingSource[]> {
  const exercises = await em.find(Exercise, { activityCode: { $ne: null } }, { orderBy: { id: 'asc' } })
  const range = { date: { $gte: from, $lte: to } }
  const logs = groupBy(await em.find(SetLog, range), (log) => log.date)
  const skips = groupBy(await em.find(SkippedExercise, range), (row) => row.date)
  const calendar = await calendarOf(em)
  const planIds = [...new Set(datesIn(from, to).map((date) => planIdIn(calendar, date)))].filter((id) => id !== undefined)
  // Each plan's entries by weekday, in the day's order (entries from before positions first, as SQLite sorts NULLs).
  const entries = groupBy(
    await em.find(PlanEntry, { planId: { $in: planIds } }, { orderBy: { position: 'asc nulls first', id: 'asc' } }),
    (entry) => `${entry.planId} ${entry.weekday}`,
  )
  return (date) =>
    sourcesOf(
      exercises,
      new Map((logs.get(date) ?? []).map((log) => [log.exerciseId, log.setsDone])),
      new Set((skips.get(date) ?? []).map((row) => row.exerciseId)),
      entries.get(`${planIdIn(calendar, date)} ${weekdayOf(date)}`) ?? [],
    )
}

/**
 * The sources from the exercises with an activity (by id), a date's sets done, skipped exercises and the entries of
 * its plan on its weekday (an exercise planned twice that day: its first entry).
 */
function sourcesOf(
  exercises: InferEntity<typeof Exercise>[],
  done: Map<number, number>,
  skipped: Set<number>,
  entries: InferEntity<typeof PlanEntry>[],
): TrainingSource[] {
  return exercises
    .filter((e) => e.archived === 0 || (done.get(e.id) ?? 0) > 0)
    .map((e) => {
      const entry = entries.find((entry) => entry.exerciseId === e.id)
      return {
        exerciseId: e.id,
        name: e.name,
        code: e.activityCode!,
        minutesPerSet: e.minutesPerSet,
        setsDone: done.get(e.id) ?? 0,
        skipped: skipped.has(e.id),
        plan: entry ? { sets: entry.sets, minutes: entry.minutes ?? null, optional: entry.optional === 1 } : null,
      }
    })
}

/**
 * The training days from..to: those whose weekday has a required exercise in the plan in force then, and those with
 * sets logged (supplements taken on training days are due on them).
 */
export async function trainingDates(em: EntityManager, from: string, to: string) {
  const calendar = await calendarOf(em)
  const required = new Set((await em.find(PlanEntry, { optional: 0 })).map((entry) => `${entry.planId} ${entry.weekday}`))
  const dates = new Set<string>()
  for (const date of datesIn(from, to)) if (required.has(`${planIdIn(calendar, date)} ${weekdayOf(date)}`)) dates.add(date)
  for (const log of await em.find(SetLog, { date: { $gte: from, $lte: to }, setsDone: { $gt: 0 } })) dates.add(log.date)
  return dates
}
