// Supplements: what you take (name, usual dose, unit, how often), managed under More → Supplements: the list, adding,
// changing and removing them, which are due on a date, and the check-in's adherence. The days they were taken are
// intake.ts's, the times of day and their reminders slots.ts's. A supplement can be marked as holding water (creatine):
// see creatine.ts for what that does to the weight numbers. The tables are in entities.ts, the routes in
// supplements.routes.ts.
import type { EntityManager } from '@mikro-orm/core'
import { addDays } from '../../shared/dates.ts'
import type { Schedule, SupplementSlot } from '../../shared/supplements.ts'
import { rowId } from '../platform/orm-types.ts'
import { adherence } from './adherence.ts'
import { isDue, weekdayBits, weekdaysOf } from './schedule.ts'
import { Supplement, SupplementIntake } from './entities.ts'

/**
 * The training days from..to (training/sources.ts's trainingDates). Passed in by the callers, as supplements sit below
 * training in the feature order.
 */
export type TrainingDates = (em: EntityManager, from: string, to: string) => Promise<Set<string>>

/** The training days from..to, read only when one of the supplements is taken on them (else none). */
async function trainingDaysIn(
  em: EntityManager,
  supplements: Pick<Supplement, 'schedule'>[],
  from: string,
  to: string,
  trainingDates: TrainingDates,
): Promise<ReadonlySet<string>> {
  return supplements.some((s) => s.schedule === 'training') ? await trainingDates(em, from, to) : new Set<string>()
}

/** Whether each supplement is due on a date from..to (schedule.ts). */
export async function dueIn(
  em: EntityManager,
  supplements: Pick<Supplement, 'schedule' | 'weekdays'>[],
  from: string,
  to: string,
  trainingDates: TrainingDates,
) {
  const training = await trainingDaysIn(em, supplements, from, to, trainingDates)
  return (s: Pick<Supplement, 'schedule' | 'weekdays'>, date: string) => isDue(s, date, training.has(date))
}

export type Supplement = {
  id: number
  name: string
  dose: number
  unit: string
  waterKg: number | null
  step: number | null // amount one tap adds; null = the whole dose
  slot: SupplementSlot
  schedule: Schedule
  weekdays: number[] | null // Monday 1 … Sunday 7, for schedule weekdays
  archived: boolean
  position: number
}

type SupplementRow = {
  id: number
  name: string
  dose: number
  unit: string
  waterKg?: number | null
  step?: number | null
  slot?: string
  schedule?: string
  weekdays?: number | null
  archived: number
  position: number
}

/** A supplement as the API sends it: its columns in the table's order, archived true or false. */
export const toSupplement = (row: SupplementRow): Supplement => ({
  id: row.id,
  name: row.name,
  dose: row.dose,
  unit: row.unit,
  waterKg: row.waterKg ?? null,
  step: row.step ?? null,
  slot: (row.slot ?? 'any') as SupplementSlot,
  schedule: (row.schedule ?? 'daily') as Schedule,
  weekdays: row.weekdays == null ? null : weekdaysOf(row.weekdays),
  archived: row.archived === 1,
  position: row.position,
})

/** The supplements (all, or those matching where) in their order on Today: position, then id. */
export const supplementsIn = (em: EntityManager, where: { archived?: number } = {}) => em.find(Supplement, where, { orderBy: { position: 'asc', id: 'asc' } })

/** The supplement with the id of a request, read again (also after a change in this request), or undefined. */
export async function supplementById(em: EntityManager, id: unknown) {
  const key = rowId(id)
  const row = key === undefined ? null : await em.findOne(Supplement, { id: key }, { refresh: true })
  return row ? toSupplement(row) : undefined
}

/** A supplement on the Supplements list: how often it was taken in the 28 days up to a date, when last, how often ever. */
export type ListedSupplement = Supplement & {
  days28: number // days taken among the days due (as needed: among all), complete or partial
  full28: number // of those, the days complete
  due28: number | null // days due; null as needed
  lastTaken: string | null // the last date taken up to the date
  logged: number // days taken, all dates
}

/** The Supplements list: the active supplements (archived: the archived ones) in their order, counted over the 28 days up to date. */
export async function supplementList(em: EntityManager, query: { archived: boolean; date: string }, trainingDates: TrainingDates): Promise<ListedSupplement[]> {
  const { date } = query
  const from = addDays(date, -27)
  const supplements = (await supplementsIn(em, { archived: query.archived ? 1 : 0 })).map(toSupplement)
  const intakes = await em.find(SupplementIntake, { supplementId: { $in: supplements.map((s) => s.id) } })
  const training = await trainingDaysIn(em, supplements, from, date, trainingDates)
  return supplements.map((s) => {
    const taken = intakes.filter((i) => i.supplementId === s.id)
    const { taken: days28, complete: full28, due: due28 } = adherence(s, taken, from, date, training)
    const before = taken.filter((i) => i.date <= date).map((i) => i.date)
    return {
      ...s,
      days28,
      full28,
      due28,
      lastTaken: before.length ? before.reduce((last, day) => (day > last ? day : last)) : null,
      logged: taken.length,
    }
  })
}

/** A new or changed supplement's fields, checked (supplements.routes.ts). */
export type SupplementFields = {
  name: string
  dose: number
  unit: string
  waterKg: number | null
  archived: boolean
  step: number | null
  slot: SupplementSlot
  schedule: Schedule
  weekdays: number[] | null // Monday 1 … Sunday 7, for schedule weekdays
}

/** The fields as stored: archived 0 or 1, the weekdays as bits (schedule.ts). */
const columns = (f: SupplementFields) => ({
  name: f.name,
  dose: f.dose,
  unit: f.unit,
  waterKg: f.waterKg,
  step: f.step,
  slot: f.slot,
  schedule: f.schedule,
  weekdays: f.weekdays === null ? null : weekdayBits(f.weekdays),
  archived: f.archived ? 1 : 0,
})

/**
 * A new supplement, last in the order (after the highest position, archived ones too); its id. A name already taken
 * throws the database's unique violation.
 */
export async function addSupplement(em: EntityManager, fields: SupplementFields): Promise<number> {
  // The next position and the new row together: no other supplement can take the position in between.
  return em.transactional(async (em) => {
    const [last] = await em.find(Supplement, {}, { orderBy: { position: 'desc' }, limit: 1 })
    return em.insert(Supplement, { ...columns(fields), position: (last?.position ?? 0) + 1 })
  })
}

/** Changes a supplement to fields; a name already taken throws as in addSupplement. */
export async function changeSupplement(em: EntityManager, id: number, fields: SupplementFields) {
  await em.nativeUpdate(Supplement, { id }, columns(fields))
}

/**
 * Removes a supplement: one ever taken and still active is archived (its days stay: they count for the creatine
 * water); otherwise it is deleted for good, with its days.
 */
export async function removeSupplement(em: EntityManager, s: Pick<Supplement, 'id' | 'archived'>): Promise<'archived' | 'deleted'> {
  // Whether it was taken and what follows from it together: no day can be logged in between.
  return em.transactional(async (em) => {
    const logged = await em.count(SupplementIntake, { supplementId: s.id })
    if (logged && !s.archived) {
      await em.nativeUpdate(Supplement, { id: s.id }, { archived: 1 })
      return 'archived'
    }
    await em.nativeDelete(Supplement, { id: s.id })
    return 'deleted'
  })
}

export type Adherence = { id: number; name: string; dose: number; unit: string; full: number; partial: number; due: number | null }

/**
 * Per supplement (the active ones, and archived ones taken from..to on a day counted): the days due (null as needed),
 * and among them (as needed: among all) the days complete and the days partial.
 */
export async function supplementAdherence(em: EntityManager, from: string, to: string, trainingDates: TrainingDates): Promise<Adherence[]> {
  const supplements = (await supplementsIn(em)).map(toSupplement)
  const intakes = await em.find(SupplementIntake, { date: { $gte: from, $lte: to } })
  const training = await trainingDaysIn(em, supplements, from, to, trainingDates)
  return supplements.flatMap((s) => {
    const { taken, complete, due } = adherence(s, intakes, from, to, training)
    if (s.archived && !taken) return []
    return [{ id: s.id, name: s.name, dose: s.dose, unit: s.unit, full: complete, partial: taken - complete, due }]
  })
}
