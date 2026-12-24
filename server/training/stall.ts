// An exercise's sessions as shared/training/stall.ts judges them (whether it is in a stall): its logged sets by date,
// each date with the setting and the effort then. Used by the Training day (log.ts), which has read the sets for the
// record already.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { StallExercise, StallSession } from '../../shared/training/stall.ts'
import { weekdayOf } from '../../shared/dates.ts'
import { repRange } from '../../shared/training/rules.ts'
import type { WeightLog } from '../body/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { DayEffort, PlanEntry, SkippedExercise, type Exercise } from './entities.ts'
import { planIdIn, type Calendar } from './plan.ts'
import type { RecordSet } from './records.ts'
import { settingFrom } from './setting.ts'

/** What an exercise logs per set, whose effort applies to it (its own, or the one of the rest: 0). */
export type Logging = StallExercise & { effortId: number }

export function loggingOf(exercise: InferEntity<typeof Exercise>): Logging {
  return {
    track: exercise.track,
    assisted: exercise.assisted === 1,
    easier: exercise.easier ?? null,
    countsReps: exercise.measure === 'seconds' && exercise.countsReps === 1,
    setting: settingFrom(exercise.setting),
    bodyweight: exercise.bodyweight === 1,
    effortId: exercise.ownEffort === 1 ? exercise.id : 0,
  }
}

/** The efforts of every date before `before`, read at once: the one that applied to an exercise on a date, as effortOf (log.ts). */
export async function effortsBefore(em: EntityManager, before: string) {
  const rows = await plainRows(em, DayEffort, { date: { $lt: before } }, { fields: ['date', 'exerciseId', 'rpe'] })
  const efforts = new Map(rows.map((row) => [`${row.date} ${row.exerciseId}`, Number(row.rpe)]))
  return (date: string, { effortId }: Logging) => efforts.get(`${date} ${effortId}`) ?? null
}

/** Whether an exercise was skipped on a date (with sets done then: cut short); the skips of the exercises are read at once. */
export async function skippedIn(em: EntityManager, exerciseIds: number[]) {
  const rows = await plainRows(em, SkippedExercise, { exerciseId: { $in: exerciseIds } }, { fields: ['date', 'exerciseId'] })
  const skips = new Set(rows.map((row) => `${row.date} ${row.exerciseId}`))
  return (exerciseId: number) => (date: string) => skips.has(`${date} ${exerciseId}`)
}

/**
 * Whether other reps than these (as a range: "5–8") were planned for an exercise on a date, by the plan in force then
 * (calendar): those of that weekday, or else of the plan's other days. False when either has none to compare: an
 * extra, an exercise that plan didn't have. The entries of the exercises are read at once.
 */
export async function othersPlannedIn(em: EntityManager, calendar: Calendar, exerciseIds: number[]) {
  const entries = await em.find(PlanEntry, { exerciseId: { $in: exerciseIds } })
  const range = (reps: string) => JSON.stringify(repRange(reps))
  return (exerciseId: number, reps: string) => (date: string) => {
    const planId = Number(planIdIn(calendar, date))
    const then = entries.filter((entry) => entry.exerciseId === exerciseId && Number(entry.planId) === planId)
    const thatDay = then.filter((entry) => entry.weekday === weekdayOf(date))
    const planned = thatDay.length ? thatDay : then
    return !!reps && planned.length > 0 && !planned.some((entry) => range(entry.reps) === range(reps))
  }
}

/**
 * The sessions among an exercise's sets (recordSets, oldest first): the logged ones by date, the milestones left out.
 * With whether it was cut short (skippedOn), the body weight its kg were added to, and the effort of each when rpeOn is
 * given (whether a stall was hard).
 */
export function sessionsOf(
  sets: readonly RecordSet[],
  logging: Logging,
  weights: WeightLog,
  skippedOn: (date: string) => boolean,
  rpeOn?: (date: string, logging: Logging) => number | null,
): StallSession[] {
  const sessions: StallSession[] = []
  for (const set of sets) {
    if (set.milestoneId !== null) continue
    const last = sessions.at(-1)
    if (last?.date === set.date) last.sets.push(set)
    else {
      const { date, setting } = set
      const bodyKg = logging.bodyweight ? (weights.current(date)?.kg ?? null) : null
      sessions.push({ date, sets: [set], setting, rpe: rpeOn?.(date, logging) ?? null, bodyKg, cutShort: skippedOn(date) })
    }
  }
  return sessions
}
