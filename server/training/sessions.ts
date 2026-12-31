// What was logged of exercises before a date: the sets that count for their records, and their sessions, as
// shared/training/stall.ts and the skills judge them. A session that a holiday keeps apart (keptApart) and a usual one
// are never of one run: whoever asks for sessions says which kind.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { StallSession } from '../../shared/training/stall.ts'
import type { WeightLog } from '../body/index.ts'
import { plainRows } from '../platform/orm-types.ts'
import { DayEffort, SkippedExercise, type Exercise } from './entities.ts'
import { bodyKgOn } from './log.ts'
import { type Calendar, keptApart } from './plan.ts'
import { type RecordSet, recordSetsOf } from './records.ts'
import { loggingOf } from './stall.ts'

/** What was logged of an exercise before a date, oldest first. */
export type Logged = {
  sets: RecordSet[] // with something noted, and its milestones (recordSetsOf)
  /** Its sessions, without the milestones: those a holiday keeps apart, of any holiday, or the usual ones. */
  sessions: (apart: boolean) => StallSession[]
}

/** The efforts of every date before `before`: the one that applied to an exercise on a date, as effortOf (log.ts). */
async function effortsBefore(em: EntityManager, before: string) {
  const rows = await plainRows(em, DayEffort, { date: { $lt: before } }, { fields: ['date', 'exerciseId', 'rpe'] })
  const efforts = new Map(rows.map((row) => [`${row.date} ${row.exerciseId}`, Number(row.rpe)]))
  return (date: string, effortId: number) => efforts.get(`${date} ${effortId}`) ?? null
}

/** Whether an exercise was skipped on a date (with sets done then: cut short). */
async function skippedIn(em: EntityManager, exerciseIds: number[]) {
  const rows = await plainRows(em, SkippedExercise, { exerciseId: { $in: exerciseIds } }, { fields: ['date', 'exerciseId'] })
  const skips = new Set(rows.map((row) => `${row.date} ${row.exerciseId}`))
  return (date: string, exerciseId: number) => skips.has(`${date} ${exerciseId}`)
}

/**
 * What was logged of each of these exercises on the dates before `before`, by its id; all read at once, however many
 * exercises there are. The effort of each session (whether a stall was hard) is read only when asked for (efforts),
 * and null otherwise.
 */
export async function loggedBefore(
  em: EntityManager,
  exercises: InferEntity<typeof Exercise>[],
  before: string,
  { holidays, weights, efforts = false }: Pick<Calendar, 'holidays'> & { weights: WeightLog; efforts?: boolean },
): Promise<Map<number, Logged>> {
  const ids = exercises.map(({ id }) => id)
  const setsOf = await recordSetsOf(em, ids, before)
  const isSkipped = await skippedIn(em, ids)
  const rpeOn = efforts ? await effortsBefore(em, before) : () => null
  return new Map(
    exercises.map((exercise) => {
      const { id } = exercise
      const { bodyweight, effortId } = loggingOf(exercise)
      const sets = setsOf.get(id)!
      const sessions: StallSession[] = []
      for (const set of sets) {
        if (set.milestoneId !== null) continue
        const last = sessions.at(-1)
        if (last?.date === set.date) last.sets.push(set)
        else {
          const { date, setting } = set
          const bodyKg = bodyweight ? bodyKgOn(weights, date) : null // what its kg were added to
          sessions.push({ date, sets: [set], setting, rpe: rpeOn(date, effortId), bodyKg, cutShort: isSkipped(date, id) })
        }
      }
      return [id, { sets, sessions: (apart) => sessions.filter(({ date }) => keptApart(holidays, date, id) === apart) }]
    }),
  )
}
