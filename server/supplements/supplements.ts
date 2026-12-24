// Supplements: what you take (name, usual dose, unit) and, per date, whether and how much you took it. Ticked on Today,
// managed under More → Supplements. A supplement can be marked as holding water (creatine): see creatine.ts for what
// that does to the weight numbers. The tables are in entities.ts, the routes in supplements.routes.ts.
// A dose can be taken in steps (2 capsules, one at a time: step 1): shared/supplements.ts says when a day is complete
// and when partial. Each time of day can have a reminder time (GET/PUT /api/supplements/slots;
// reminders/reminders.ts sends it for the supplements due and not complete, for a meal's time also 30 minutes after the
// meal is logged).
import type { EntityManager } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { addDays } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { doseStatus } from '../../shared/supplements.ts'
import { meals, mealsLoggedOn } from '../diary/index.ts'
import { adherence } from './adherence.ts'
import { isDue, weekdayBits, weekdaysOf, type Schedule } from './schedule.ts'
import { Supplement, SupplementIntake, SupplementSlotReminder, SupplementSlotReminderSent } from './entities.ts'

// The table goes out with the type of the same name below (a supplement as the API sends it): the routes use both.
export { Supplement }

/** The times of day a supplement is taken, in the order of the day; breakfast, lunch and dinner are the diary's meals. */
export const supplementSlots = ['waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any'] as const
export type SupplementSlot = (typeof supplementSlots)[number]

/**
 * The times in the order of the day, each with its name (the meals' as named in the diary, the others' in the language
 * now) and its reminder time (null: none).
 */
export async function slotsOf(em: EntityManager) {
  const mealNames = new Map((await meals(em)).map((meal) => [meal.key as string, meal.name]))
  const names = t().supplements.slots
  const remindBy = new Map((await em.find(SupplementSlotReminder, {})).map((row) => [row.slot, row.remindBy]))
  return supplementSlots.map((key) => ({
    key,
    name: mealNames.get(key) ?? names[key as keyof typeof names],
    remindBy: remindBy.get(key) ?? null,
  }))
}

/** Supplements in the order of the day: by time, then by their own order. */
export const byTimeOfDay = <S extends { slot: string; position: number; id: number }>(list: S[]) =>
  [...list].sort(
    (a, b) => supplementSlots.indexOf(a.slot as SupplementSlot) - supplementSlots.indexOf(b.slot as SupplementSlot) || a.position - b.position || a.id - b.id,
  )

/**
 * The training days from..to (training/log.ts's trainingDates). Passed in by the callers, as supplements sit below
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

/** The dates from..to. */
export function datesIn(from: string, to: string) {
  const dates: string[] = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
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
  // The next position and the new row together, as one statement after the other did before.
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
  // Whether it was taken and what follows from it together, as before.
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

export type DueSupplement = { id: number; name: string; dose: number; unit: string; amount: number }
export type DueSlot = { slot: SupplementSlot; name: string; supplements: DueSupplement[] }

/** Minutes after a meal is first logged that its time's reminder comes, if before its reminder time. */
const afterMealMinutes = 30

/**
 * The times of day whose reminder has come at now (local date and time "HH:MM"), not sent yet that day, each with its
 * supplements due that day and not complete (none: left out). A time's reminder comes at its remindBy, a meal's also
 * 30 minutes after the meal was first logged that day.
 */
export async function dueSlotReminders(em: EntityManager, date: string, time: string, now: Date, trainingDates: TrainingDates): Promise<DueSlot[]> {
  const reminders = await em.find(SupplementSlotReminder, {})
  if (!reminders.length) return []
  const sent = new Set((await em.find(SupplementSlotReminderSent, { date })).map((row) => row.slot))
  const logged = await mealsLoggedOn(em, date)
  const come = new Set(
    reminders
      .filter((r) => !sent.has(r.slot))
      .filter((r) => {
        const meal = logged.get(r.slot)
        return time >= r.remindBy || (meal !== undefined && now.getTime() >= Date.parse(meal) + afterMealMinutes * 60_000)
      })
      .map((r) => r.slot),
  )
  if (!come.size) return []
  const supplements = byTimeOfDay((await supplementsIn(em, { archived: 0 })).map(toSupplement)).filter((s) => come.has(s.slot))
  const amounts = new Map((await em.find(SupplementIntake, { date })).map((i) => [i.supplementId, i.amount]))
  const due = await dueIn(em, supplements, date, date, trainingDates)
  const open = supplements
    .filter((s) => due(s, date))
    .map((s) => ({ id: s.id, name: s.name, dose: s.dose, unit: s.unit, amount: amounts.get(s.id) ?? 0, slot: s.slot }))
    .filter((s) => doseStatus(s.amount, s.dose) !== 'complete')
  return (await slotsOf(em)).flatMap(({ key, name }) => {
    const mine = open.filter((s) => s.slot === key).map(({ slot: _, ...s }) => s)
    return mine.length ? [{ slot: key, name, supplements: mine }] : []
  })
}

export async function markSlotReminderSent(em: EntityManager, date: string, slot: SupplementSlot, at: string) {
  // INSERT OR IGNORE (the query builder: em.insert has no ON CONFLICT DO NOTHING)
  const insert = (em as SqlEntityManager)
    .createQueryBuilder(SupplementSlotReminderSent)
    .insert({ date, slot, sentAt: at })
    .onConflict(['userId', 'date', 'slot'])
    .ignore()
  await insert.applyFilters()
  await insert.execute('run')
}
