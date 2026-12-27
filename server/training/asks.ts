// What a day asks for: the exercises on a date in the day's order, each with the sets and reps still wanted of it, what
// is done of it, whether it is skipped, an extra or optional, and which one it stands in for (docs/reference/how-it-counts.md,
// "Swaps"). The Training day (day.ts), the week (week.ts), "From training" (sources.ts) and the check-in (review.ts) lay
// their answers out from it, so that they agree on a day. asksOf is the rule, asksFrom reads what it goes by.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import { datesIn, weekdayOf } from '../../shared/dates.ts'
import { type Asked, askedInstead, countsAlike, type Counts } from '../../shared/training/instead.ts'
import { groupBy, plainRows } from '../platform/orm-types.ts'
import { Exercise, PlanEntry, SetLog, SkippedExercise } from './entities.ts'
import { type Calendar, calendarOf, planIdIn } from './plan.ts'

type Entry = Pick<InferEntity<typeof PlanEntry>, 'exerciseId' | 'sets' | 'reps' | 'notes' | 'optional' | 'minutes'>

/** An exercise on a day, with what is asked of it (Asked): by its plan entry, or by what it takes over; an extra: nothing. */
export type AskedExercise<E> = Asked & {
  exercise: E
  entry: Entry | null // its own in the plan that day; null: an extra, one swapped in too
  setsDone: number
  logged: boolean // in the day's log, also without a set (any more)
  skipped: boolean // planned, and left out on purpose
  extra: boolean
  insteadOf?: number // an extra done instead of this exercise, which the plan has that day (a swap)
  takesOver?: Entry // that one's entry, when its sets are sets of this one too, those left of them (none, once they are done)
}

/** skips: whatever was skipped on the day, also what is no longer planned then. */
export type DayAsks<E> = { exercises: AskedExercise<E>[]; skips: ReadonlySet<number> }

/** What is noted for a date: its plan's entries on the weekday, in the day's order, its log and skips, and the exercises of both, by name. */
type Noted<E> = {
  entries: readonly Entry[]
  logs: readonly { exerciseId: number; setsDone: number }[]
  skips: readonly { exerciseId: number; insteadId?: number | null }[] // insteadId: the one done instead
  exercises: readonly E[]
}

/**
 * What a day asks for: a row per plan entry, so two of an exercise planned twice, each followed by the one swapped in for it,
 * then the other extras (added to just this date, or logged and no longer planned on this weekday). One swapped in takes
 * over the first entry of the planned one; one the plan has that day itself keeps its own sets and stands in for none.
 */
export function asksOf<E extends Counts & { id: number }>({ entries, logs, skips, exercises }: Noted<E>): DayAsks<E> {
  const setsDone = new Map(logs.map((log) => [log.exerciseId, log.setsDone]))
  const skipped = new Set(skips.map((skip) => skip.exerciseId))
  const rowOf = (exercise: E, entry: Entry | null): AskedExercise<E> => ({
    exercise,
    entry,
    sets: entry?.sets ?? '',
    reps: entry?.reps ?? '',
    optional: entry?.optional === 1,
    setsDone: setsDone.get(exercise.id) ?? 0,
    logged: setsDone.has(exercise.id),
    skipped: !!entry && skipped.has(exercise.id),
    extra: !entry,
  })
  const planned = entries.flatMap((entry) => exercises.filter(({ id }) => id === entry.exerciseId).map((exercise) => rowOf(exercise, entry)))
  const extras = exercises.filter(({ id }) => setsDone.has(id) && !planned.some((row) => row.exercise.id === id)).map((exercise) => rowOf(exercise, null))
  const swappedIn = new Map<AskedExercise<E>, AskedExercise<E>>()
  for (const { exerciseId, insteadId } of skips) {
    const from = planned.find((row) => row.exercise.id === exerciseId)
    const to = extras.find((row) => row.exercise.id === insteadId)
    if (!from || !to) continue
    swappedIn.set(from, Object.assign(to, askedInstead(from, from.exercise, to.exercise), { insteadOf: exerciseId }))
    if (from.sets && countsAlike(from.exercise, to.exercise)) to.takesOver = from.entry!
  }
  return {
    exercises: [...planned.flatMap((row) => [row, swappedIn.get(row) ?? []].flat()), ...extras.filter((row) => row.insteadOf === undefined)],
    skips: skipped,
  }
}

/** What each of the dates from..to asks for, by the plan in force then (calendar: when it is read already); read at once. */
export async function asksFrom(em: EntityManager, from: string, to: string, calendar?: Calendar) {
  const plans = calendar ?? (await calendarOf(em))
  const dates = datesIn(from, to)
  const planIds = [...new Set(dates.map((date) => planIdIn(plans, date)))].filter((id) => id !== undefined)
  const weekdays = [...new Set(dates.map(weekdayOf))]
  // In the day's order; entries from before positions (NULL) first, as SQLite sorts NULLs.
  const planned = await em.find(PlanEntry, { planId: { $in: planIds }, weekday: { $in: weekdays } }, { orderBy: { position: 'asc nulls first', id: 'asc' } })
  const range = { date: { $gte: from, $lte: to } }
  const logged = await plainRows(em, SetLog, range, { fields: ['date', 'exerciseId', 'setsDone'] })
  const skipped = await plainRows(em, SkippedExercise, range, { fields: ['date', 'exerciseId', 'insteadId'], orderBy: { exerciseId: 'asc' } })
  const ids = [...new Set([...planned, ...logged].map((row) => row.exerciseId))]
  const exercises = await em.find(Exercise, { id: { $in: ids } }, { orderBy: { name: 'asc' } })
  const entries = groupBy(planned, (entry) => `${entry.planId} ${entry.weekday}`)
  const logs = groupBy(logged, (log) => log.date)
  const skips = groupBy(skipped, (skip) => skip.date)
  return (date: string) =>
    asksOf({
      entries: entries.get(`${planIdIn(plans, date)} ${weekdayOf(date)}`) ?? [],
      logs: logs.get(date) ?? [],
      skips: skips.get(date) ?? [],
      exercises,
    })
}
