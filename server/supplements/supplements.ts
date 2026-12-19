// Supplements: what you take (name, usual dose, unit) and, per date, whether and how much you took it. Ticked on Today,
// managed under More → Supplements. A supplement can be marked as holding water (creatine): see creatine.ts for what
// that does to the weight numbers. The tables are in entities.ts, the routes in supplements.routes.ts.
// A dose can be taken in steps (2 capsules, one at a time: step 1): a day is complete once the amount reaches the
// dose, partial below it. Each time of day can have a reminder time (GET/PUT /api/supplements/slots;
// reminders/reminders.ts sends it for the supplements due and not complete, for a meal's time also 30 minutes after the
// meal is logged).
import type { EntityManager } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { addDays, localDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import { DiaryEntry, meals } from '../diary/index.ts'
import { isDue, weekdaysOf, type Schedule } from './schedule.ts'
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

/**
 * When each meal was first logged on date: the created_at of its first entry made on that local date (one logged
 * ahead the day before doesn't count).
 */
export async function mealsLoggedOn(em: EntityManager, date: string) {
  const logged = new Map<string, string>()
  for (const entry of await em.find(DiaryEntry, { date }, { orderBy: { createdAt: 'asc' } }))
    if (!logged.has(entry.meal) && localDate(new Date(entry.createdAt)) === date) logged.set(entry.meal, entry.createdAt)
  return logged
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

/**
 * Whether each supplement is due on a date from..to (schedule.ts); the training days are read only when one
 * is taken on them.
 */
export async function dueIn(
  em: EntityManager,
  supplements: Pick<Supplement, 'schedule' | 'weekdays'>[],
  from: string,
  to: string,
  trainingDates: TrainingDates,
) {
  const training = supplements.some((s) => s.schedule === 'training') ? await trainingDates(em, from, to) : new Set<string>()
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

export type Adherence = { id: number; name: string; dose: number; unit: string; full: number; partial: number; due: number | null }

/**
 * Per supplement taken in from..to (active ones, and archived ones taken then): the days due (null as needed), and
 * among them (as needed: among all) the days complete and the days partial.
 */
export async function supplementAdherence(em: EntityManager, from: string, to: string, trainingDates: TrainingDates): Promise<Adherence[]> {
  const supplements = (await supplementsIn(em)).map(toSupplement)
  const intakes = await em.find(SupplementIntake, { date: { $gte: from, $lte: to } })
  const isDueOn = await dueIn(em, supplements, from, to, trainingDates)
  const dates = datesIn(from, to)
  return supplements.flatMap((s) => {
    const all = intakes.filter((i) => i.supplementId === s.id)
    if (s.archived && !all.length) return []
    const due = s.schedule === 'optional' ? null : dates.filter((date) => isDueOn(s, date))
    const taken = due ? all.filter((i) => due.includes(i.date)) : all
    const full = taken.filter((i) => i.amount >= s.dose).length
    return [{ id: s.id, name: s.name, dose: s.dose, unit: s.unit, full, partial: taken.length - full, due: due && due.length }]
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
    .filter((s) => s.amount < s.dose)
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
