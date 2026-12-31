// What shared/training/stall.ts needs to know of an exercise beside its sessions (sessions.ts) to judge whether it is in
// a stall: what it logs, and whether it was planned with other reps on a date.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { StallExercise } from '../../shared/training/stall.ts'
import { weekdayOf } from '../../shared/dates.ts'
import { repRange } from '../../shared/training/rules.ts'
import { PlanEntry, type Exercise } from './entities.ts'
import { planIdIn, type Calendar } from './plan.ts'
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
