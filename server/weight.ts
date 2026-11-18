// Current weight: the mean of the weigh-ins of the 7 days up to a date, its change over a week and its trend.
// Every question "what does the user weigh on this date" (Today, the targets, the adaptive TDEE, the goal forecast,
// activity kcal, the weight chart) is answered here, so the window rule lives in one place.
import type { DatabaseSync } from 'node:sqlite'
import { addDays } from './dates.ts'
import { slope } from './energy.ts'

export type WeightInfo = {
  kg: number // mean of the weigh-ins asOf−6..asOf
  asOf: string // the asked date, or the last date with weigh-ins before it when its window is empty
  count: number // weigh-ins in the window
  fewDataPoints: boolean // fewer than 3
  weighIn: number | null // the weigh-in on the asked date itself
  changeKg: number | null // this 7-day average minus the one 7 days earlier
  changePct: number | null // the same in % of body weight (per week)
}

/** The trend is the slope of the daily 7-day averages over `days` days; it needs `minDays` of them. */
export const trendRules = { days: 28, minDays: 14 }

export type WeightLog = {
  /** Current weight on date, falling back to the last known one; undefined before the first weigh-in. */
  current(date: string): WeightInfo | undefined
  /** The 7-day average on date itself (no fallback), null without weigh-ins in date−6..date. */
  average(date: string): number | null
  /** The 7-day average on each date from..to that has weigh-ins in its window, oldest first. */
  averages(from: string, to: string): { date: string; kg: number }[]
  /** Slope of the daily averages over the 28 days up to date, in kg per week; null with fewer than 14 of them. */
  trendKgPerWeek(date: string): number | null
}

/** All weigh-ins, read once (one row per date, a few thousand at most); every answer after that is in memory. */
export function weightLog(db: DatabaseSync): WeightLog {
  const rows = db.prepare('SELECT date, kg FROM weights ORDER BY date').all() as { date: string; kg: number }[]
  const kgOn = new Map(rows.map((row) => [row.date, row.kg]))
  const means = new Map<string, { kg: number; count: number } | null>()

  function windowMean(date: string) {
    if (!means.has(date)) {
      // Compensated (Neumaier) sum, as SQLite's avg(): 80.3 + 80.2 + … gives 80.325 and not 80.32499999999999,
      // which would round to 80.32 on the screen.
      let sum = 0
      let compensation = 0
      let count = 0
      for (let back = 6; back >= 0; back--) {
        const kg = kgOn.get(addDays(date, -back))
        if (kg === undefined) continue
        const next = sum + kg
        compensation += Math.abs(sum) >= Math.abs(kg) ? sum - next + kg : kg - next + sum
        sum = next
        count++
      }
      means.set(date, count ? { kg: (sum + compensation) / count, count } : null)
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

  function averages(from: string, to: string) {
    const list = []
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const mean = windowMean(date)
      if (mean) list.push({ date, kg: mean.kg })
    }
    return list
  }

  return {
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
      return {
        kg: mean.kg,
        asOf,
        count: mean.count,
        fewDataPoints: mean.count < 3,
        weighIn: kgOn.get(date) ?? null,
        changeKg,
        changePct: before && changeKg !== null ? (changeKg / before.kg) * 100 : null,
      }
    },
    average: (date) => windowMean(date)?.kg ?? null,
    averages,
    trendKgPerWeek(date) {
      const list = averages(addDays(date, 1 - trendRules.days), date)
      if (list.length < trendRules.minDays) return null
      const first = Date.parse(list[0].date)
      return slope(list.map((a) => ({ x: (Date.parse(a.date) - first) / 86_400_000, y: a.kg }))) * 7
    },
  }
}
