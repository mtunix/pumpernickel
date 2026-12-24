// Personal records and milestones. A milestone is something reached, entered by hand: a set (an exercise with reps or
// seconds and/or kg, e.g. a max pull from before the app) or just a note ("First 7A boulder"). An exercise's personal
// record is its best set (shared/training/rules.ts: the harder setting for exercises with one, then heaviest, then most
// reps), from logged sets and milestones together. A set or milestone counts at the setting in effect on its date.
// Through the ORM, as log.ts says: rows are written natively and read with find; the sets that count are put in order
// in TypeScript, as SQL ordered them. The table is in entities.ts, the routes in records.routes.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { Exercise, Milestone, SetDetail, SettingChange } from './entities.ts'
import { bandOrderOf, type BandOrder } from '../../shared/training/bands.ts'
import { beats, bestOf, type BandEnds, type Setting, type SetValues } from '../../shared/training/rules.ts'
import { settingFrom, settingIn } from './setting.ts'
import { compareText, groupBy, plainRows, rowId } from '../platform/orm-types.ts'
import { bandsIn } from './bands.ts'

/** A set that counts for records: a logged set or a milestone (milestoneId). */
export type RecordSet = SetValues & { date: string; milestoneId: number | null; setting: number | null }

export const noted = (row: { reps?: number | null; weightKg?: number | null; easierReps?: number | null; timedReps?: number | null; bands?: string | null }) =>
  (row.reps ?? null) !== null || (row.weightKg ?? null) !== null || (row.easierReps ?? null) !== null || (row.timedReps ?? null) !== null || !!row.bands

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

/** recordSetsOf for one exercise. */
export const recordSets = async (em: EntityManager, exerciseId: number, before?: string) => (await recordSetsOf(em, [exerciseId], before)).get(exerciseId)!

/** How the sets of an exercise rank, besides by kg and reps: which way its setting is harder, and its bands' order. */
export async function rankingOf(em: EntityManager, exerciseId: number): Promise<{ harder: Setting['harder'] | null; order: BandOrder }> {
  const id = rowId(exerciseId)
  const exercise = id === undefined ? null : await em.findOne(Exercise, { id })
  if (!exercise) return { harder: null, order: 'strongest first' }
  return { harder: settingFrom(exercise.setting)?.harder ?? null, order: bandOrderOf({ track: exercise.track, assisted: exercise.assisted === 1 }) }
}

/**
 * The personal record of an exercise among sets, all those before a date (recordSets: logged sets and milestones), to
 * beat on that date. Sets with bands rank by the bands as they are now (bandsOf: archived ones too).
 */
export async function recordOf(em: EntityManager, exerciseId: number, sets: RecordSet[], bands: readonly BandEnds[]) {
  const { harder, order } = await rankingOf(em, exerciseId)
  const best = bestOf(sets, harder, bands, order)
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

/**
 * Each day's best that beat everything before it, oldest first: how the record of an exercise went up. bands: the
 * person's, to rank sets with bands by, in the exercise's order (beats in shared/training/rules.ts).
 */
export function recordSteps(sets: RecordSet[], harder: Setting['harder'] | null = null, bands: readonly BandEnds[] = [], order?: BandOrder) {
  const steps: RecordSet[] = []
  for (const date of new Set(sets.map((set) => set.date))) {
    const dayBest = bestOf(
      sets.filter((set) => set.date === date),
      harder,
      bands,
      order,
    )
    if (dayBest && (!steps.length || beats(dayBest, steps.at(-1)!, harder, bands, order))) steps.push(dayBest)
  }
  return steps
}
