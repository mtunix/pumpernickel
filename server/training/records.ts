// Personal records and milestones. A milestone is something reached, entered by hand: a set (an exercise with reps or
// seconds and/or kg, e.g. a max pull from before the app) or just a note ("First 7A boulder"). An exercise's personal
// record is its best set (shared/training/rules.ts: the harder setting for exercises with one, then heaviest, then most
// reps), from logged sets and milestones together. A set or milestone counts at the setting in effect on its date.
// Through the ORM, as log.ts says: rows are written natively and read with find; the sets that count are put in order
// in TypeScript, as SQL ordered them. The table is in entities.ts, the routes in records.routes.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { Exercise, Milestone, SetDetail, SettingChange } from './entities.ts'
import { beats, bestOf, noted, type Ranking, rankingOf, type SetValues } from '../../shared/training/rules.ts'
import { settingIn } from './setting.ts'
import { compareText, groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { loadWeightLog } from '../body/index.ts'
import { bandsIn, bandsOf } from './bands.ts'
import { bodyKgOn } from './log.ts'
import { loggingOf } from './stall.ts'

/** What a milestone says, as records.routes.ts checked it. */
export type MilestoneFields = { date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** A set that counts for records: a logged set or a milestone (milestoneId). */
export type RecordSet = SetValues & { date: string; milestoneId: number | null; setting: number | null }

/**
 * The set details of these exercises (on dates before `before`, if given). Each condition on a column of the key of
 * several columns in a $and of its own: MikroORM reads { setLog: { date: { $lt }, exerciseId } } as the key
 * (user_id, date, exercise_id) = (…), without the $lt. (The person's: the owner filter.)
 */
function setDetailsOf(em: EntityManager, exerciseIds: number[], before?: string) {
  // (Its type says a tuple, but MikroORM takes a condition on the columns of the key.)
  const on = (columns: object) => ({ setLog: columns }) as FilterQuery<InferEntity<typeof SetDetail>>
  // Plain rows, not entities (setLog still the tuple): read for every exercise of a day, a few hundred rows each.
  // (SetDetail's own type is too deep for plainRows' to infer.)
  return plainRows<InferEntity<typeof SetDetail>>(em, SetDetail as never, {
    $and: [on({ exerciseId: { $in: exerciseIds } }), ...(before === undefined ? [] : [on({ date: { $lt: before } })])],
  })
}

/**
 * The logged sets and milestones of each of these exercises with something noted, before `before` if given, each at
 * the setting of its date; all read at once. Oldest first; within a date the milestones (the newest first), then the
 * sets by number: the order SQL gave (ORDER BY date, milestoneId DESC over the sets in their key's order), which
 * decides between equal sets.
 */
export async function recordSetsOf(em: EntityManager, exerciseIds: number[], before = '9999-12-31'): Promise<Map<number, RecordSet[]>> {
  if (!exerciseIds.length) return new Map()
  const exerciseId = { $in: exerciseIds }
  const changes = groupBy(await em.find(SettingChange, { exerciseId }, { orderBy: { date: 'asc' } }), (change) => change.exerciseId)
  const details = groupBy((await setDetailsOf(em, exerciseIds, before)).filter(noted), (d) => Number(d.setLog[2]))
  const milestones = groupBy((await em.find(Milestone, { exerciseId, date: { $lt: before } })).filter(noted), (m) => m.exerciseId!)
  return new Map(
    exerciseIds.map((id) => {
      const settings = (changes.get(id) ?? []).map(({ date, value }) => ({ date: String(date), value }))
      const sets = (details.get(id) ?? []).map((d) => {
        const date = String(d.setLog[1])
        const set: RecordSet = {
          date,
          reps: d.reps ?? null,
          weightKg: d.weightKg ?? null,
          easierReps: d.easierReps ?? null,
          timedReps: d.timedReps ?? null,
          bands: bandsIn(d.bands),
          milestoneId: null,
          setting: settingIn(settings, date),
        }
        return { set, order: d.setNumber }
      })
      const reached = (milestones.get(id) ?? []).map((m) => {
        const set: RecordSet = {
          date: m.date,
          reps: m.reps ?? null,
          weightKg: m.weightKg ?? null,
          easierReps: null,
          timedReps: null,
          bands: null,
          milestoneId: m.id,
          setting: settingIn(settings, m.date),
        }
        return { set, order: -m.id }
      })
      const ordered = [...reached, ...sets].sort(
        (a, b) => compareText(a.set.date, b.set.date) || Number(a.set.milestoneId === null) - Number(b.set.milestoneId === null) || a.order - b.order,
      )
      return [id, ordered.map(({ set }) => set)]
    }),
  )
}

/**
 * The personal record of an exercise among sets, all those before a date (recordSetsOf: logged sets and milestones), to
 * beat on that date.
 */
export function recordOf(sets: RecordSet[], ranking: Ranking) {
  const best = bestOf(sets, ranking)
  return (
    best && {
      date: best.date,
      reps: best.reps,
      weightKg: best.weightKg,
      easierReps: best.easierReps,
      timedReps: best.timedReps,
      bands: best.bands ?? null,
      setting: best.setting,
    }
  )
}

/** Each day's best that beat everything before it, oldest first: how the record of an exercise went up. */
export function recordSteps(sets: RecordSet[], ranking: Ranking) {
  const steps: RecordSet[] = []
  for (const daySets of groupBy(sets, (set) => set.date).values()) {
    const dayBest = bestOf(daySets, ranking)
    if (dayBest && (!steps.length || beats(dayBest, steps.at(-1)!, ranking))) steps.push(dayBest)
  }
  return steps
}

/**
 * How the record of each exercise with anything noted went up: its steps (recordSteps), each with the body weight then.
 * Exercises with the newest record first, then by name.
 */
export async function allRecords(em: EntityManager) {
  const ids = new Set([
    ...(await em.find(SetDetail, {})).filter(noted).map((d) => Number(d.setLog[2])),
    ...(await em.find(Milestone, { exerciseId: { $ne: null } })).filter((m) => noted(m)).map((m) => m.exerciseId!),
  ])
  // By id: the order SQLite gave (the IN list, a sorted index); it decides between names that compare equal below.
  const exercises = await em.find(Exercise, { id: { $in: [...ids] } }, { orderBy: { id: 'asc' } })
  const weights = await loadWeightLog(em)
  const bands = await bandsOf(em) // sets with bands rank by them as they are now
  const setsOf = await recordSetsOf(
    em,
    exercises.map(({ id }) => id),
  )
  const records = exercises.map((exercise) => {
    const steps = recordSteps(setsOf.get(exercise.id)!, rankingOf(loggingOf(exercise), bands))
    return { exerciseId: exercise.id, name: exercise.name, steps: steps.map((step) => ({ ...step, bodyKg: bodyKgOn(weights, step.date) })) }
  })
  return records.sort((a, b) => b.steps.at(-1)!.date.localeCompare(a.steps.at(-1)!.date) || a.name.localeCompare(b.name))
}

/** A milestone as the API sends it (without level_up). */
const milestoneOf = (row: InferEntity<typeof Milestone>): MilestoneFields & { id: number } => ({
  id: row.id,
  date: row.date,
  exerciseId: row.exerciseId ?? null,
  reps: row.reps ?? null,
  weightKg: row.weightKg ?? null,
  note: row.note,
})

/** Every milestone, newest first. */
export async function milestonesOf(em: EntityManager) {
  return (await em.find(Milestone, {}, { orderBy: [{ date: 'desc' }, { id: 'desc' }] })).map(milestoneOf)
}

/** Adds a milestone; returns it. */
export async function addMilestone(em: EntityManager, milestone: MilestoneFields) {
  const id = Number(await em.insert(Milestone, { ...milestone }))
  return milestoneOf((await em.findOne(Milestone, { id }))!)
}

/** Changes a milestone, all of it; returns it, or null when there is none with this id. */
export async function changeMilestone(em: EntityManager, milestoneId: unknown, milestone: MilestoneFields) {
  const id = rowId(milestoneId)
  if (id === undefined || !(await em.nativeUpdate(Milestone, { id }, { ...milestone }))) return null
  return milestoneOf((await em.findOne(Milestone, { id }))!) // first read here (log.ts says why)
}

/** Deletes a milestone; an id none has deletes nothing. */
export async function deleteMilestone(em: EntityManager, milestoneId: unknown) {
  const id = rowId(milestoneId)
  if (id !== undefined) await em.nativeDelete(Milestone, { id })
}
