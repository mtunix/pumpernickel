// Personal records and milestones. A milestone is something reached, entered by hand: a set (an exercise with reps or
// seconds and/or kg, e.g. a max pull from before the app) or just a note ("First 7A boulder"). An exercise's personal
// record is its best set (shared/training/rules.ts: the harder setting for exercises with one, then heaviest, then most
// reps), from logged sets and milestones together. A set or milestone counts at the setting in effect on its date.
// Through the ORM, as log.ts says: rows are written natively and read with find; the sets that count are put in order
// in TypeScript, as SQL ordered them. The table is in entities.ts, the routes in records.routes.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { Exercise, Milestone, SetDetail } from './entities.ts'
import { bandOrderOf, type BandOrder } from '../../shared/training/bands.ts'
import { beats, bestOf, type BandEnds, type Setting, type SetValues } from '../../shared/training/rules.ts'
import { settingChanges, settingFrom, settingIn } from './setting.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'
import { bandsIn, bandsOf } from './bands.ts'

/** A set that counts for records: a logged set or a milestone (milestoneId). */
export type RecordSet = SetValues & { date: string; milestoneId: number | null; setting: number | null }

export const noted = (row: { reps?: number | null; weightKg?: number | null; easierReps?: number | null; timedReps?: number | null; bands?: string | null }) =>
  (row.reps ?? null) !== null || (row.weightKg ?? null) !== null || (row.easierReps ?? null) !== null || (row.timedReps ?? null) !== null || !!row.bands

/**
 * The set details of one exercise (on dates before `before`, if given). Each condition on a column of the key of
 * several columns in a $and of its own: MikroORM reads { setLog: { date: { $lt }, exerciseId } } as the key
 * (user_id, date, exercise_id) = (…), without the $lt. (The person's: the owner filter.)
 */
export function setDetailsOf(em: EntityManager, exerciseId: number, before?: string) {
  // (Its type says a tuple, but MikroORM takes a condition on the columns of the key.)
  const on = (columns: object) => ({ setLog: columns }) as FilterQuery<InferEntity<typeof SetDetail>>
  // Plain rows, not entities (setLog still the tuple): read for every exercise of a day, a few hundred rows each.
  // (SetDetail's own type is too deep for plainRows' to infer.)
  return plainRows<InferEntity<typeof SetDetail>>(em, SetDetail as never, {
    $and: [on({ exerciseId }), ...(before === undefined ? [] : [on({ date: { $lt: before } })])],
  })
}

/**
 * The logged sets and milestones of an exercise with something noted, before `before` if given, each at the setting
 * of its date. Oldest first; within a date the milestones (the newest first), then the sets by number: the order SQL
 * gave (ORDER BY date, milestoneId DESC over the sets in their key's order), which decides between equal sets.
 */
export async function recordSets(em: EntityManager, exerciseId: number, before = '9999-12-31'): Promise<RecordSet[]> {
  const changes = (await settingChanges(em, exerciseId)).map(({ date, value }) => ({ date: String(date), value }))
  const sets = (await setDetailsOf(em, exerciseId, before)).filter(noted).map((d) => {
    const date = String(d.setLog[1])
    const set: RecordSet = {
      date,
      reps: d.reps ?? null,
      weightKg: d.weightKg ?? null,
      easierReps: d.easierReps ?? null,
      timedReps: d.timedReps ?? null,
      bands: bandsIn(d.bands),
      milestoneId: null,
      setting: settingIn(changes, date),
    }
    return { set, order: d.setNumber }
  })
  const milestones = (await em.find(Milestone, { exerciseId, date: { $lt: before } }))
    .filter((m) => noted(m))
    .map((m) => {
      const set: RecordSet = {
        date: m.date,
        reps: m.reps ?? null,
        weightKg: m.weightKg ?? null,
        easierReps: null,
        timedReps: null,
        bands: null,
        milestoneId: m.id,
        setting: settingIn(changes, m.date),
      }
      return { set, order: -m.id }
    })
  return [...milestones, ...sets]
    .sort((a, b) => compareText(a.set.date, b.set.date) || Number(a.set.milestoneId === null) - Number(b.set.milestoneId === null) || a.order - b.order)
    .map(({ set }) => set)
}

/** How the sets of an exercise rank, besides by kg and reps: which way its setting is harder, and its bands' order. */
export async function rankingOf(em: EntityManager, exerciseId: number): Promise<{ harder: Setting['harder'] | null; order: BandOrder }> {
  const id = rowId(exerciseId)
  const exercise = id === undefined ? null : await em.findOne(Exercise, { id })
  if (!exercise) return { harder: null, order: 'strongest first' }
  return { harder: settingFrom(exercise.setting)?.harder ?? null, order: bandOrderOf({ track: exercise.track, assisted: exercise.assisted === 1 }) }
}

/**
 * The personal record of an exercise before date (logged sets and milestones), to beat on that date. Sets with bands
 * rank by the bands as they are now (archived ones too).
 */
export async function recordBefore(em: EntityManager, exerciseId: number, date: string) {
  const { harder, order } = await rankingOf(em, exerciseId)
  const best = bestOf(await recordSets(em, exerciseId, date), harder, await bandsOf(em), order)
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
