// The weigh-ins: their table, writing them (the /api/weights routes in body.ts, the ONT import) and the weight log.
// Current weight: the mean of the weigh-ins of the 7 days up to a date, its change over a week and its trend.
// Every question "what does the user weigh on this date" (Today, the targets, the adaptive TDEE, the goal forecast,
// activity kcal, the weight chart) is answered here, so the window rule lives in one place.
// With creatine logged (creatine.ts) it also knows the water that holds: the scale's 7-day average stays what the
// targets use, while the trend (and so the goal forecast) and the adaptive TDEE use the average without that water.
// The table is the ORM's (orm.ts): the routes read and write it through it. Until all of the app has moved, the ONT
// import and the modules that ask for the weight synchronously (Today, the adaptive TDEE, records, the training log,
// activities) still use node:sqlite here (weightLog, saveWeighIn): the same table in SQLite; with Postgres they see
// SQLite's, not the weigh-ins in Postgres.
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import type { DatabaseSync } from 'node:sqlite'
import { waterLog, type WaterLog } from './creatine.ts'
import { addDays } from './dates.ts'
import { slope } from './energy.ts'
import { DayType, RealType } from './orm-types.ts'

// db.ts still makes the table (CREATE TABLE IF NOT EXISTS) as before; the ORM adopts it (orm.ts, migrate).
export const weightSchema = `
  -- One weigh-in per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS weights (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    kg REAL NOT NULL CHECK (kg BETWEEN 20 AND 400)
  );
`

/** One weigh-in per date; entering again replaces it. */
export const Weight = defineEntity({
  name: 'Weight',
  tableName: 'weights',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD
    kg: p.type(RealType),
  },
  checks: [{ name: 'weights_kg_check', expression: 'kg BETWEEN 20 AND 400' }],
})

/** Stores the weigh-in of date, replacing one there. */
export async function putWeighIn(em: EntityManager, date: string, kg: number) {
  await em.upsert(Weight, { date, kg })
}

export async function deleteWeighIn(em: EntityManager, date: string) {
  await em.nativeDelete(Weight, { date })
}

/** As putWeighIn, synchronously for the ONT import; returns the row's rowid, which the import remembers. */
export function saveWeighIn(db: DatabaseSync, date: string, kg: number) {
  db.prepare('INSERT INTO weights (date, kg) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET kg = excluded.kg').run(date, kg)
  return Number(db.prepare('SELECT rowid FROM weights WHERE date = ?').get(date)!.rowid)
}

export type WeightInfo = {
  kg: number // mean of the weigh-ins asOf−6..asOf
  asOf: string // the asked date, or the last date with weigh-ins before it when its window is empty
  count: number // weigh-ins in the window
  fewDataPoints: boolean // fewer than 3
  weighIn: number | null // the weigh-in on the asked date itself
  changeKg: number | null // this 7-day average minus the one 7 days earlier
  changePct: number | null // the same in % of body weight (per week)
  water: WaterInfo | null // null until a water-holding supplement (creatine) has been logged
}

export type WaterInfo = {
  kg: number // estimated creatine water in the window (mean over its weigh-in dates)
  withoutKg: number // the 7-day average without it
  changeKg: number | null // withoutKg minus the same 7 days earlier: the change in weight that isn't creatine water
}

/** The trend is the slope of the daily 7-day averages over `days` days; it needs `minDays` of them. */
export const trendRules = { days: 28, minDays: 14 }

export type WeightLog = {
  /** The weigh-ins from..to, oldest first. */
  weighIns(from: string, to: string): { date: string; kg: number }[]
  /** Current weight on date, falling back to the last known one; undefined before the first weigh-in. */
  current(date: string): WeightInfo | undefined
  /** The 7-day average on date itself (no fallback), null without weigh-ins in date−6..date. */
  average(date: string): number | null
  /** The 7-day average on each date from..to that has weigh-ins in its window, oldest first. */
  averages(from: string, to: string): { date: string; kg: number }[]
  /** The 7-day average on date without creatine water (as average otherwise). */
  averageWithoutWater(date: string): number | null
  /** averages, without creatine water. */
  averagesWithoutWater(from: string, to: string): { date: string; kg: number }[]
  /** Slope of the daily averages without creatine water over the 28 days up to date, in kg per week; null with fewer than 14 of them. */
  trendKgPerWeek(date: string): number | null
  /** The creatine water behind the numbers. */
  water: WaterLog
}

/** All weigh-ins, read once (one row per date, a few thousand at most) through the ORM; see weightLogOf. */
export async function loadWeightLog(em: EntityManager, db: DatabaseSync) {
  const rows = await em.find(Weight, {}, { orderBy: { date: 'asc' } })
  return weightLogOf(
    rows.map(({ date, kg }) => ({ date, kg })),
    waterLog(db),
  )
}

/** As loadWeightLog, synchronously through node:sqlite: for the modules that haven't moved to the ORM yet. */
export function weightLog(db: DatabaseSync): WeightLog {
  const rows = db.prepare('SELECT date, kg FROM weights ORDER BY date').all() as { date: string; kg: number }[]
  return weightLogOf(rows, waterLog(db))
}

/** The answers from rows (all weigh-ins, oldest first) and the creatine water; every answer is worked out in memory. */
function weightLogOf(rows: { date: string; kg: number }[], water: WaterLog): WeightLog {
  const kgOn = new Map(rows.map((row) => [row.date, row.kg]))
  const means = new Map<string, { kg: number; count: number; water: number } | null>()

  function windowMean(date: string) {
    if (!means.has(date)) {
      // Compensated (Neumaier) sum, as SQLite's avg(): 80.3 + 80.2 + … gives 80.325 and not 80.32499999999999,
      // which would round to 80.32 on the screen. Here, not in SQL, so every database gives the same numbers.
      let sum = 0
      let compensation = 0
      let count = 0
      let waterSum = 0
      for (let back = 6; back >= 0; back--) {
        const day = addDays(date, -back)
        const kg = kgOn.get(day)
        if (kg === undefined) continue
        if (water.tracked) waterSum += water.waterOn(day)
        const next = sum + kg
        compensation += Math.abs(sum) >= Math.abs(kg) ? sum - next + kg : kg - next + sum
        sum = next
        count++
      }
      means.set(date, count ? { kg: (sum + compensation) / count, count, water: waterSum / count } : null)
    }
    return means.get(date) ?? undefined
  }

  /** The last date with a weigh-in before date. */
  function lastBefore(date: string) {
    let low = 0
    let high = rows.length // rows[low..high) are the candidates; find the first row on or after date
    while (low < high) {
      const middle = (low + high) >> 1
      if (rows[middle].date < date) low = middle + 1
      else high = middle
    }
    return low > 0 ? rows[low - 1].date : undefined
  }

  function averages(from: string, to: string, withoutWater = false) {
    const list = []
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const mean = windowMean(date)
      if (mean) list.push({ date, kg: withoutWater ? mean.kg - mean.water : mean.kg })
    }
    return list
  }

  return {
    weighIns: (from, to) => rows.filter((row) => row.date >= from && row.date <= to),
    current(date) {
      let asOf = date
      let mean = windowMean(date)
      if (!mean) {
        const last = lastBefore(date)
        if (!last) return undefined
        asOf = last
        mean = windowMean(last)!
      }
      const before = windowMean(addDays(asOf, -7))
      const changeKg = before ? mean.kg - before.kg : null
      const withoutKg = mean.kg - mean.water
      return {
        kg: mean.kg,
        asOf,
        count: mean.count,
        fewDataPoints: mean.count < 3,
        weighIn: kgOn.get(date) ?? null,
        changeKg,
        changePct: before && changeKg !== null ? (changeKg / before.kg) * 100 : null,
        water: water.tracked
          ? { kg: mean.water, withoutKg, changeKg: before ? withoutKg - (before.kg - before.water) : null }
          : null,
      }
    },
    average: (date) => windowMean(date)?.kg ?? null,
    averages: (from, to) => averages(from, to),
    averageWithoutWater(date) {
      const mean = windowMean(date)
      return mean ? mean.kg - mean.water : null
    },
    averagesWithoutWater: (from, to) => averages(from, to, true),
    water,
    trendKgPerWeek(date) {
      const list = averages(addDays(date, 1 - trendRules.days), date, true)
      if (list.length < trendRules.minDays) return null
      const first = Date.parse(list[0].date)
      return slope(list.map((a) => ({ x: (Date.parse(a.date) - first) / 86_400_000, y: a.kg }))) * 7
    },
  }
}
