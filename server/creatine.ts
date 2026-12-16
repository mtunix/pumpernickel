// Creatine and the water it binds. Creatine fills the muscles' creatine stores, and they hold extra water while full:
// about 1 kg for most people (more with a loading phase's high doses at first, then it settles). That water is no fat
// and no tissue, so it is taken out of the weight trend, the adaptive TDEE and the goal forecast (weight.ts), while the
// 7-day average on the scale stays what the targets use.
//
// The model, per supplement marked as holding water (supplements.water_kg = the kg held with full stores):
// - stores are a fraction s (0 = never taken, 1 = full) at the end of each day;
// - a day with g grams fills the gap to full by 1 − e^(−g/28): 20 g a day (loading) fills 95 % in 5 days, 5 g a day
//   in 17 days, 3 g a day in 28 days — Hultman et al. 1996 (J Appl Physiol 81:232–237) found 3 g a day for 28 days
//   raises muscle creatine as much as 6 days of 20 g;
// - a day without any lets them fall back by e^(−1/12): back to baseline (under 5 %) about 5 weeks after the last dose,
//   the 4–6 weeks reported after stopping;
// - the water on a date is water_kg × s at the end of the day before: a morning weigh-in carries yesterday's dose.
// It is an estimate (people differ: some hold hardly any water, some 2 kg), so water_kg can be set per supplement.
import type { EntityManager } from '@mikro-orm/core'
import type { DatabaseSync } from 'node:sqlite'
import { addDays } from './dates.ts'
import { Supplement, SupplementIntake } from './supplements.ts'

export const creatineRules = {
  gramsScale: 28, // a day's grams fill 1 − e^(−g/gramsScale) of the gap to full stores
  washoutDays: 12, // a day without lets them fall back by e^(−1/washoutDays)
  full: 0.95, // "full" from here
  empty: 0.05, // "back to baseline" below this
  defaultWaterKg: 1, // water held with full stores, unless set otherwise per supplement
  activeDays: 3, // taken within the last 3 days (up to the date) = still taking it, for where the water settles
}

/** Stores at the end of a day that started at s, with grams taken that day (0 = none). */
export function nextSaturation(s: number, grams: number) {
  return grams > 0 ? s + (1 - s) * (1 - Math.exp(-grams / creatineRules.gramsScale)) : s * Math.exp(-1 / creatineRules.washoutDays)
}

/** Days until the stores reach the threshold (up or down) at that many grams a day; 0 when already there, null after a year. */
export function daysUntil(s: number, grams: number, threshold: number) {
  const rising = grams > 0
  const reached = (value: number) => (rising ? value >= threshold : value < threshold)
  for (let days = 0; days <= 366; days++) {
    if (reached(s)) return days
    s = nextSaturation(s, grams)
  }
  return null
}

export type CreatineState = {
  supplementId: number
  name: string
  saturationPct: number // stores after the date's dose, or before it (end of the day before) while it isn't taken; whole %
  waterKg: number // held then (water_kg × stores), to 0.1 kg
  maxWaterKg: number // water_kg: held with full stores
  taking: boolean // taken within activeDays up to the date
  dose: number // grams a day used for daysTo: the last amount taken, else the supplement's dose
  daysTo: { full: number | null } | { baseline: number | null } // taking: days to full stores; else days to baseline
}

type Holder = { id: number; name: string; dose: number; waterKg: number; first: string; intake: Map<string, number> }

export type WaterLog = {
  /** True once a water-holding supplement has been logged; until then nothing about water is shown. */
  tracked: boolean
  /** The water held on the morning of date (end of the day before), in kg, summed over the supplements. */
  waterOn(date: string): number
  /** Where the water settles if the intake goes on as on date: water_kg of those still being taken, 0 for the others. */
  settlesAt(date: string): number
  /**
   * The state of each water-holding supplement on date (only those taken on or before it): after that day's dose once
   * it is logged, else as the day began, so a dose not ticked yet doesn't show the stores running down.
   */
  states(date: string): CreatineState[]
  /** Stores (0–1) at the end of each date from..to for one supplement (0 before its first intake). */
  saturations(supplementId: number, from: string, to: string): { date: string; saturation: number }[]
}

type WaterSupplement = { id: number; name: string; dose: number; waterKg: number }

/** The water log, read once: the water-holding supplements (by id) and their intakes (one row per day each). */
export async function waterLog(em: EntityManager): Promise<WaterLog> {
  const supplements = await em.find(Supplement, { waterKg: { $ne: null } }, { orderBy: { id: 'asc' } })
  const intakes = await em.find(
    SupplementIntake,
    { supplementId: { $in: supplements.map((s) => s.id) } },
    { orderBy: { supplementId: 'asc', date: 'asc' } },
  )
  return waterLogOf(
    supplements.map(({ id, name, dose, waterKg }) => ({ id, name, dose, waterKg: waterKg! })),
    (id) => intakes.filter((row) => row.supplementId === id).map(({ date, amount }) => ({ date, amount })),
  )
}

// TEMP(orm-port 1e): sync variant for weight.ts weightLogSync (day-energy, adaptive, records, training log), remove when they are ported
export function waterLogSync(db: DatabaseSync): WaterLog {
  // ORDER BY id: what SQLite gave without it (the rowid order), as the ORM's waterLog says it
  const supplements = db
    .prepare('SELECT id, name, dose, water_kg AS waterKg FROM supplements WHERE water_kg IS NOT NULL ORDER BY id')
    .all() as WaterSupplement[]
  const intakeOf = db.prepare('SELECT date, amount FROM supplement_intake WHERE supplement_id = ? ORDER BY date')
  return waterLogOf(supplements, (id) => intakeOf.all(id) as { date: string; amount: number }[])
}

/** The log of the water-holding supplements (by id) with their intakes (by date); every answer is worked out in memory. */
function waterLogOf(supplements: WaterSupplement[], intakeOf: (id: number) => { date: string; amount: number }[]): WaterLog {
  const holders: Holder[] = []
  for (const supplement of supplements) {
    const rows = intakeOf(supplement.id)
    if (rows.length) holders.push({ ...supplement, first: rows[0].date, intake: new Map(rows.map((row) => [row.date, row.amount])) })
  }

  // Stores at the end of each day from a holder's first intake on, worked out as far as asked and kept.
  const series = new Map<number, number[]>()
  function saturationAt(holder: Holder, date: string) {
    if (date < holder.first) return 0
    const values = series.get(holder.id) ?? []
    series.set(holder.id, values)
    let day = addDays(holder.first, values.length)
    while (day <= date) {
      values.push(nextSaturation(values.at(-1) ?? 0, holder.intake.get(day) ?? 0))
      day = addDays(day, 1)
    }
    return values[Math.round((Date.parse(date) - Date.parse(holder.first)) / 86_400_000)]
  }

  function taking(holder: Holder, date: string) {
    for (let back = 0; back < creatineRules.activeDays; back++) if (holder.intake.has(addDays(date, -back))) return true
    return false
  }

  /** The last amount taken on or before date. */
  function lastAmount(holder: Holder, date: string) {
    let last: number | undefined
    for (const [day, amount] of holder.intake) if (day <= date) last = amount
    return last
  }

  const round1 = (value: number) => Math.round(value * 10) / 10

  return {
    tracked: holders.length > 0,
    waterOn: (date) => holders.reduce((sum, holder) => sum + holder.waterKg * saturationAt(holder, addDays(date, -1)), 0),
    settlesAt: (date) => holders.reduce((sum, holder) => sum + (taking(holder, date) ? holder.waterKg : 0), 0),
    states(date) {
      return holders
        .filter((holder) => holder.first <= date)
        .map((holder) => {
          const s = saturationAt(holder, holder.intake.has(date) ? date : addDays(date, -1))
          const isTaking = taking(holder, date)
          const dose = lastAmount(holder, date) ?? holder.dose
          return {
            supplementId: holder.id,
            name: holder.name,
            saturationPct: Math.round(s * 100),
            waterKg: round1(holder.waterKg * s),
            maxWaterKg: holder.waterKg,
            taking: isTaking,
            dose,
            daysTo: isTaking ? { full: daysUntil(s, dose, creatineRules.full) } : { baseline: daysUntil(s, 0, creatineRules.empty) },
          }
        })
    },
    saturations(supplementId, from, to) {
      const holder = holders.find((h) => h.id === supplementId)
      const list = []
      for (let date = from; date <= to; date = addDays(date, 1)) list.push({ date, saturation: holder ? saturationAt(holder, date) : 0 })
      return list
    },
  }
}
