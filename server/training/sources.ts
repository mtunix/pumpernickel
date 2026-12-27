// What other features count from the training (index.ts): the sets done and planned of a date that "From training" is worked
// out from (activities), and the training days (supplements).
import type { EntityManager } from '@mikro-orm/core'
import { datesIn, weekdayOf } from '../../shared/dates.ts'
import type { TrainingSource } from '../../shared/activities/from-training.ts'
import { type AskedExercise, asksFrom } from './asks.ts'
import { calendarOf, planIdIn } from './plan.ts'
import { Exercise, PlanEntry, SetLog } from './entities.ts'

/**
 * What "From training" is worked out from (shared/activities/from-training.ts), for the dates from..to, read at once
 * (the day energy of a range): date → every exercise that counts as an activity (active ones, and archived ones with
 * sets on the date), with the date's sets done and whether it was skipped.
 */
export async function trainingSourcesFrom(em: EntityManager, from: string, to: string): Promise<(date: string) => TrainingSource[]> {
  const counted = await em.find(Exercise, { activityCode: { $ne: null } }, { orderBy: { id: 'asc' } })
  const asksOn = await asksFrom(em, from, to)
  return (date) => {
    const { exercises, skips } = asksOn(date)
    return counted.flatMap(({ id: exerciseId, name, activityCode, minutesPerSet, archived }): TrainingSource[] => {
      const row = exercises.find(({ exercise }) => exercise.id === exerciseId) // (planned twice: its first entry)
      const setsDone = row?.setsDone ?? 0
      if (archived && !setsDone) return []
      return [{ exerciseId, name, code: activityCode!, minutesPerSet, setsDone, skipped: skips.has(exerciseId), plan: row ? planOf(row) : null }]
    })
  }
}

/** What the day's plan has of an exercise: its entry, or what it takes over, in its own minutes per set; null: nothing. */
function planOf({ entry, sets, optional, insteadOf }: AskedExercise<unknown>): TrainingSource['plan'] {
  if (entry) return { sets, minutes: entry.minutes ?? null, optional }
  return sets ? { sets, minutes: null, optional, insteadOf } : null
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
