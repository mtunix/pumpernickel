// The training log: per date the sets done of each exercise, the reps/kg of single done sets (set details), planned
// exercises skipped on purpose, the day's note, and the effort of the day (session RPE 1–10): one for the exercises with
// their own (bouldering), one for the rest. Noted here; read back as the Training day in day.ts, over time in week.ts,
// for other features in sources.ts and as the CSV in csv.ts. The rules of a set are in shared/training/rules.ts, shared
// with the client. The tables are in entities.ts, the routes in log.routes.ts.
//
// Through the ORM (orm.ts). Rows are written with insert, upsert, nativeUpdate and nativeDelete, never by changing a
// loaded entity, and read with find: an entity found again in the same EntityManager after its row changed keeps the
// values it had where the column became NULL (MikroORM merges only what isn't NULL), so a request never reads a row
// again after changing it. Joins and sums are worked out in TypeScript from the rows (no bigint sums as strings, no
// NULL ordering); text is ordered by the database or by compareText, as SQL did.
import type { EntityManager, InferEntity } from '@mikro-orm/core'
import type { WeightLog } from '../body/index.ts'
import { DayEffort, DayNote, Exercise, SetDetail, SetLog, SkippedExercise } from './entities.ts'
import { detailsWithin, isKg, isReps, withSetDetail, type SetDetail as Detail } from '../../shared/training/rules.ts'
import { bandIdsOf, fitsBands, isBandIds } from '../../shared/training/bands.ts'
import { bandsIn, bandsOf, bandsText } from './bands.ts'
import { dropClimbs } from './climbs.ts'
import { insertIfNew, rowId } from '../platform/orm-types.ts'
import { userOf } from '../platform/owner.ts'

export type Effort = { exerciseId: number; rpe: number }

/** The efforts of a date: the one of the rest (0) first, then the exercises' own. */
export async function effortsOn(em: EntityManager, date: string): Promise<Effort[]> {
  const rows = await em.find(DayEffort, { date }, { orderBy: { exerciseId: 'asc' } })
  return rows.map(({ exerciseId, rpe }) => ({ exerciseId, rpe }))
}

/** The effort that applies to an exercise on a date: its own, or the one of the rest. Null when none was given. */
export async function effortOf(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId)
  const exercise = id === undefined ? null : await em.findOne(Exercise, { id })
  if (!exercise) return null
  const effort = await em.findOne(DayEffort, { date, exerciseId: exercise.ownEffort === 1 ? exercise.id : 0 })
  return effort ? Number(effort.rpe) : null
}

/** Body weight on a date (the 7-day average, else the last one before), for % of body weight; null before any. */
export const bodyKgOn = (weights: WeightLog, date: string) => weights.current(date)?.kg ?? null

/** A set detail as the API sends it. */
export const detailOf = (row: InferEntity<typeof SetDetail>): Detail => ({
  setNumber: row.setNumber,
  reps: row.reps ?? null,
  weightKg: row.weightKg ?? null,
  easierReps: row.easierReps ?? null,
  timedReps: row.timedReps ?? null,
  bands: bandsIn(row.bands),
})

/** Reps/weight of the done sets of one exercise on one date. */
export async function setDetails(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId) // a :exerciseId no row can have: none, as SQLite found none
  if (id === undefined) return []
  return (await em.find(SetDetail, { setLog: [userOf(em), date, id] }, { orderBy: { setNumber: 'asc' } })).map(detailOf)
}

async function setsDoneOn(em: EntityManager, date: string, exerciseId: number) {
  const id = rowId(exerciseId)
  const log = id === undefined ? null : await em.findOne(SetLog, { date, exerciseId: id })
  return Number(log?.setsDone ?? 0)
}

/** Stores the details of one exercise on one date as the rules left them (only the sets that changed are written). */
async function storeDetails(em: EntityManager, date: string, exerciseId: number, before: Detail[], after: Detail[]) {
  for (const old of before)
    if (!after.some((d) => d.setNumber === old.setNumber))
      await em.nativeDelete(SetDetail, { setLog: [userOf(em), date, exerciseId], setNumber: old.setNumber })
  for (const detail of after) {
    const old = before.find((d) => d.setNumber === detail.setNumber)
    const changed =
      (['reps', 'weightKg', 'easierReps', 'timedReps'] as const).some((value) => old?.[value] !== detail[value]) ||
      bandsText(old?.bands) !== bandsText(detail.bands)
    if (changed)
      await em.upsert(SetDetail, {
        setLog: [userOf(em), date, exerciseId],
        setNumber: detail.setNumber,
        reps: detail.reps,
        weightKg: detail.weightKg,
        easierReps: detail.easierReps,
        timedReps: detail.timedReps,
        bands: bandsText(detail.bands),
      })
  }
}

/** Sets done of an exercise on a date (an extra when it isn't planned then); details of sets taken back go, and a session's boulders with it. */
export async function setSetsDone(em: EntityManager, date: string, exerciseId: number, setsDone: number) {
  await em.upsert(SetLog, { date, exerciseId, setsDone })
  const before = await setDetails(em, date, exerciseId)
  await storeDetails(em, date, exerciseId, before, detailsWithin(before, setsDone))
  await dropClimbs(em, date, exerciseId, setsDone)
}

/**
 * Puts an exercise on a date as an extra, without a set. On it already it stays as it is, with the sets logged on
 * another device meanwhile: a phone may send this long after it was tapped.
 */
export async function addExtra(em: EntityManager, date: string, exerciseId: number) {
  await insertIfNew(em, SetLog, { date, exerciseId, setsDone: 0 })
}

/**
 * Takes an exercise out of a date's log (an extra disappears): its details and boulders go with it (ON DELETE CASCADE),
 * and its own effort. The one it was swapped in for stays skipped. One transaction.
 */
export async function takeOut(em: EntityManager, date: string, exerciseId: number) {
  await em.transactional(async (em) => {
    await em.nativeDelete(SetLog, { date, exerciseId })
    await leaveDay(em, date, exerciseId)
  })
}

/**
 * Takes an extra off a date, and its own effort, while nothing is logged of it: with sets it stays ('has sets', nothing
 * written). Gone already is as wanted. One transaction.
 */
export async function takeOffExtra(em: EntityManager, date: string, exerciseId: number): Promise<'taken off' | 'has sets'> {
  return em.transactional(async (em) => {
    await em.nativeDelete(SetLog, { date, exerciseId, setsDone: 0 })
    if (await em.count(SetLog, { date, exerciseId })) return 'has sets'
    await leaveDay(em, date, exerciseId)
    return 'taken off'
  })
}

/** What goes with an exercise taken off a date: its own effort (0, the one of the rest, is no exercise's), and that it stood in for another. */
async function leaveDay(em: EntityManager, date: string, exerciseId: number) {
  if (exerciseId !== 0) await clearEffort(em, date, exerciseId)
  await em.nativeUpdate(SkippedExercise, { date, insteadId: exerciseId }, { insteadId: null })
}

/** Skips an exercise planned on a date; skipped already, nothing changes. (Another done instead: swaps.ts.) */
export async function skip(em: EntityManager, date: string, exerciseId: number) {
  await insertIfNew(em, SkippedExercise, { date, exerciseId })
}

/** Takes a skip back; one swapped in for it stays on the date as an extra. */
export async function unskip(em: EntityManager, date: string, exerciseId: number) {
  await em.nativeDelete(SkippedExercise, { date, exerciseId })
}

/** Notes the effort (RPE 1–10) of a date: of an exercise with its own by its id, of the rest by 0. */
export async function noteEffort(em: EntityManager, date: string, exerciseId: number, rpe: number): Promise<'noted' | 'no such exercise'> {
  const id = rowId(exerciseId)
  if (exerciseId !== 0 && (id === undefined || !(await em.findOne(Exercise, { id })))) return 'no such exercise'
  await em.upsert(DayEffort, { date, exerciseId, rpe })
  return 'noted'
}

/** Takes the effort noted for exerciseId (0: the rest's) back. */
export async function clearEffort(em: EntityManager, date: string, exerciseId: number) {
  await em.nativeDelete(DayEffort, { date, exerciseId })
}

/** The note of a day, in place of the one it had. */
export async function noteDay(em: EntityManager, date: string, note: string) {
  await em.upsert(DayNote, { date, note })
}

/**
 * Notes reps/kg (and easier reps, reps in the time, the bands used) of one set (all null removes them). Answers what is
 * wrong instead, writing nothing: 'values' a set can't hold, 'bands' that are not up to 3 of the person's bands, each
 * at most as often as they have it (archived ones are taken: a set noted offline before is kept). The bands the set
 * holds already may stay, also when fewer of them are owned now: a correction of its reps sends them again.
 */
export async function noteSet(
  em: EntityManager,
  date: string,
  exerciseId: number,
  setNumber: number,
  { reps = null, weightKg = null, easierReps = null, timedReps = null, bands = null }: Record<string, unknown>,
): Promise<'values' | 'bands' | null> {
  if (!isReps(reps) || !isKg(weightKg) || !isReps(easierReps) || !isReps(timedReps)) return 'values'
  if (!isBandIds(bands)) return 'bands'
  const ids = bandIdsOf(bands)
  const before = await setDetails(em, date, exerciseId)
  const held = before.find((detail) => detail.setNumber === setNumber)?.bands
  if (ids && bandsText(ids) !== bandsText(held) && !fitsBands(ids, await bandsOf(em))) return 'bands'
  const detail = { setNumber, reps, weightKg, easierReps, timedReps, bands: ids }
  await storeDetails(em, date, exerciseId, before, withSetDetail(before, await setsDoneOn(em, date, exerciseId), detail))
  return null
}
