// The days a supplement was taken, one amount per supplement and date: Today's card, taking it on a date or over a
// period, clearing those days, and the days of a range (the dots under More → Supplements).
import type { EntityManager } from '@mikro-orm/core'
import { datesIn } from '../../shared/dates.ts'
import { mealsLoggedOn } from '../diary/index.ts'
import { waterLog } from './creatine.ts'
import { SupplementIntake } from './entities.ts'
import { byTimeOfDay, slotsOf } from './slots.ts'
import { dueIn, supplementsIn, toSupplement, type Supplement, type TrainingDates } from './supplements.ts'

/**
 * Today's card: the active supplements (and archived ones taken that day) in the order of the day, with the amount
 * taken on date (null: not taken) and whether they are due; the times of day; the creatine states.
 */
export async function supplementDay(em: EntityManager, date: string, trainingDates: TrainingDates) {
  const supplements = await supplementsIn(em)
  const amounts = new Map((await em.find(SupplementIntake, { date })).map((i) => [i.supplementId, i.amount]))
  const shown = byTimeOfDay(supplements.filter((s) => s.archived === 0 || amounts.has(s.id))).map(toSupplement)
  const due = await dueIn(em, shown, date, date, trainingDates)
  const items = shown.map((s) => ({ ...s, amount: amounts.get(s.id) ?? null, due: due(s, date) }))
  const logged = await mealsLoggedOn(em, date)
  const slots = (await slotsOf(em)).map((slot) => ({ ...slot, loggedAt: logged.get(slot.key) ?? null }))
  return { date, items, slots, creatine: (await waterLog(em)).states(date) }
}

/** Taken on date: amount, replacing that day's. */
export async function takeSupplement(em: EntityManager, supplementId: number, date: string, amount: number) {
  await em.upsert(SupplementIntake, { supplementId, date, amount })
}

/** Not taken on date. */
export async function clearIntake(em: EntityManager, supplementId: number, date: string) {
  await em.nativeDelete(SupplementIntake, { supplementId, date })
}

/** Taken every day from..to: amount, replacing those days'; null clears the days instead. Returns how many days. */
export async function takeOverPeriod(em: EntityManager, supplementId: number, from: string, to: string, amount: number | null) {
  const dates = datesIn(from, to)
  await em.transactional(async (em) => {
    if (amount === null) await em.nativeDelete(SupplementIntake, { supplementId, date: { $gte: from, $lte: to } })
    else
      await em.upsertMany(
        SupplementIntake,
        dates.map((date) => ({ supplementId, date, amount })),
      )
  })
  return dates.length
}

/**
 * The days a supplement was taken from..to, the dates it wasn't due on, and for a water-holding one the stores and the
 * water at the end of each date (else null).
 */
export async function intakeHistory(em: EntityManager, supplement: Supplement, from: string, to: string, trainingDates: TrainingDates) {
  const intakes = await em.find(SupplementIntake, { supplementId: supplement.id, date: { $gte: from, $lte: to } }, { orderBy: { date: 'asc' } })
  const due = await dueIn(em, [supplement], from, to, trainingDates)
  const { waterKg } = supplement
  const water =
    waterKg === null
      ? null
      : (await waterLog(em)).saturations(supplement.id, from, to).map(({ date, saturation }) => ({
          date,
          saturationPct: Math.round(saturation * 100),
          waterKg: Math.round(saturation * waterKg * 100) / 100,
        }))
  return {
    days: intakes.map(({ date, amount }) => ({ date, amount })),
    notDue: datesIn(from, to).filter((date) => !due(supplement, date)),
    water,
  }
}
