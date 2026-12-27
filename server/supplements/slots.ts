// The times of day supplements are taken (on waking, the diary's meals, before bed, any time): their names, the order
// of the day, and each one's reminder: its time, whether it has come, and that it was sent (reminders/reminders.ts
// sends it).
import type { EntityManager } from '@mikro-orm/core'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { t } from '../../shared/i18n/index.ts'
import { doseStatus, supplementSlots, type SupplementSlot } from '../../shared/supplements.ts'
import { meals, mealsLoggedOn } from '../diary/index.ts'
import { SupplementIntake, SupplementSlotReminder, SupplementSlotReminderSent } from './entities.ts'
import { dueIn, supplementsIn, toSupplement, type TrainingDates } from './supplements.ts'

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

/** Sets a time's reminder to remindBy ("HH:MM"), or takes it away (null). */
export async function setSlotReminder(em: EntityManager, slot: SupplementSlot, remindBy: string | null) {
  if (remindBy === null) await em.nativeDelete(SupplementSlotReminder, { slot })
  else await em.upsert(SupplementSlotReminder, { slot, remindBy }, { onConflictFields: ['userId', 'slot'] })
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
