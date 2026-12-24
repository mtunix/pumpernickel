// The boulders climbed in a session, per colour of a gym (gyms.ts): noted, read back on the Training day, and what was
// climbed before a day. A session is its set log (log.ts); what a row holds and what noting one does to the session is
// shared/training/climbs.ts's, shared with the client. The table is in entities.ts, the routes in log.routes.ts.
import type { EntityManager, FilterQuery, InferEntity } from '@mikro-orm/core'
import { type Climbs, type ClimbedBefore, climbsWithin, type DatedClimbs, hardest, isClimbCounts, withClimbs } from '../../shared/training/climbs.ts'
import { compareText, plainRows, rowId } from '../platform/orm-types.ts'
import { userOf } from '../platform/owner.ts'
import { ClimbCount, Exercise, GymColour, SetLog } from './entities.ts'
import { gymsOf } from './gyms.ts'

type Row = InferEntity<typeof ClimbCount>

/** The rows on the session's columns given (a date, an exercise, dates before one; none: every row), by date, exercise and colour. */
async function climbsOn(em: EntityManager, session?: object): Promise<DatedClimbs[]> {
  // (Plain rows, and a condition on the columns of the key, as records.ts setDetailsOf says.)
  const rows = await plainRows<Row>(em, ClimbCount as never, (session ? { setLog: session } : {}) as FilterQuery<Row>)
  return rows
    .map(({ setLog: [, date, exerciseId], colourId, flashes, sends, tries }) => ({
      date: String(date),
      exerciseId: Number(exerciseId),
      colourId,
      flashes,
      sends,
      tries,
    }))
    .sort((a, b) => compareText(a.date, b.date) || a.exerciseId - b.exerciseId || a.colourId - b.colourId)
}

const withoutKey = ({ colourId, flashes, sends, tries }: DatedClimbs): Climbs => ({ colourId, flashes, sends, tries })

/** Every boulder the person noted, oldest first: what History's pyramid and records are counted from. */
export const allClimbs = (em: EntityManager) => climbsOn(em)

/** What was climbed in an exercise's sessions, per date, by colour id. */
export async function climbsOfExercise(em: EntityManager, exerciseId: number) {
  const climbs = new Map<string, Climbs[]>()
  for (const row of await climbsOn(em, { exerciseId })) climbs.set(row.date, [...(climbs.get(row.date) ?? []), withoutKey(row)])
  return climbs
}

/** What was climbed on a date, per exercise (none: not in it), by colour id. */
export async function climbsOfDay(em: EntityManager, date: string) {
  const climbs = new Map<number, Climbs[]>()
  for (const row of await climbsOn(em, { date })) climbs.set(row.exerciseId, [...(climbs.get(row.exerciseId) ?? []), withoutKey(row)])
  return climbs
}

/** What was climbed before date: the last session's gym, and the hardest colour topped per gym; null: nothing yet. */
export async function climbedBefore(em: EntityManager, date: string): Promise<ClimbedBefore | null> {
  const gyms = await gymsOf(em)
  if (!gyms.length) return null // (most people: no more to read)
  const climbs = await climbsOn(em, { date: { $lt: date } })
  const last = climbs.at(-1)
  const gym = gyms.find(({ colours }) => colours.some((colour) => colour.id === last?.colourId))
  if (!gym) return null
  return {
    gymId: gym.id,
    hardest: gyms.flatMap((gym) => {
      const colour = hardest(climbs, gym)
      return colour ? [{ gymId: gym.id, colourId: colour.id }] : []
    }),
  }
}

/** Removes the boulders of a session taken back: its sets done are setsDone now, 0 (climbsWithin). */
export async function dropClimbs(em: EntityManager, date: string, exerciseId: number, setsDone: number) {
  const stored = (await climbsOfDay(em, date)).get(exerciseId) ?? []
  if (climbsWithin(stored, setsDone).length < stored.length) await em.nativeDelete(ClimbCount, { setLog: [userOf(em), date, exerciseId] })
}

/**
 * Notes the boulders of one colour in a session, its whole row (all 0 removes it); the first ones log the session. The
 * same twice changes nothing. Answers what is wrong instead, writing nothing: 'counts' that are none, an 'exercise' or a
 * 'colour' the person doesn't have (one archived is taken: noted offline before, or corrected).
 */
export async function noteClimbs(
  em: EntityManager,
  date: string,
  exercise: string,
  colour: string,
  counts: unknown,
): Promise<'counts' | 'exercise' | 'colour' | null> {
  if (!isClimbCounts(counts)) return 'counts'
  const exerciseId = rowId(exercise)
  if (exerciseId === undefined || !(await em.findOne(Exercise, { id: exerciseId }))) return 'exercise'
  const colourId = rowId(colour)
  if (colourId === undefined || !(await em.findOne(GymColour, { id: colourId }))) return 'colour'
  await em.transactional(async (em) => {
    const setsDone = (await em.findOne(SetLog, { date, exerciseId }))?.setsDone ?? 0
    const session = withClimbs({ setsDone, climbs: (await climbsOfDay(em, date)).get(exerciseId) ?? [] }, { ...counts, colourId })
    if (session.setsDone !== setsDone) await em.upsert(SetLog, { date, exerciseId, setsDone: session.setsDone })
    const setLog: [string, string, number] = [userOf(em), date, exerciseId]
    const row = session.climbs.find((row) => row.colourId === colourId)
    if (row) await em.upsert(ClimbCount, { setLog, ...row })
    else await em.nativeDelete(ClimbCount, { setLog, colourId })
  })
  return null
}
