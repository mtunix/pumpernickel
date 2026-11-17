// Goal weight: how far it is from the 7-day weight, and when you get there at your real weight trend and at the
// pace set in the profile. Shown on Today (via /api/energy) and in the weekly check-in.
import type { DatabaseSync } from 'node:sqlite'
import { dailyAverages, profileOn, weightOn, type Profile } from './body.ts'
import { addDays } from './dates.ts'
import { kcalPerKg, slope } from './energy.ts'

export const trendRules = { days: 28, minDays: 14 } // window, and days in it with a 7-day average

export type GoalForecast = {
  goalKg: number
  currentKg: number // 7-day average
  toGoKg: number // goal − current: negative while there is weight to lose
  reached: boolean // cut: at or below the goal; gain: at or above it
  trend: { kgPerWeek: number; date: string | null } | null // null with too few weigh-ins
  plan: { kgPerWeek: number; date: string | null } // the pace set in the profile
}

/** Forecasts further away than this are not given (null date). */
const maxWeeks = 260
const round2 = (value: number) => Math.round(value * 100) / 100

/** The date the goal is reached from date at a linear pace, or null when the pace does not lead there. */
function arrival(date: string, toGoKg: number, kgPerWeek: number) {
  const weeks = toGoKg / kgPerWeek
  return Number.isFinite(weeks) && weeks > 0 && weeks <= maxWeeks ? addDays(date, Math.round(weeks * 7)) : null
}

/**
 * The profile's pace from this weight, signed (losing is negative). A rate in % shrinks with the weight as the
 * day target does, so its arrival compounds week by week; a fixed kcal pace loses the same kg every week.
 */
function planned(profile: Profile, kg: number, goalKg: number, date: string) {
  if (profile.goal === 'maintain') return { kgPerWeek: 0, date: null }
  const sign = profile.goal === 'cut' ? -1 : 1
  if (profile.goalMode === 'kcal') {
    const kgPerWeek = (sign * profile.fixedKcal * 7) / kcalPerKg
    return { kgPerWeek: round2(kgPerWeek), date: arrival(date, goalKg - kg, kgPerWeek) }
  }
  const rate = (sign * profile.ratePct) / 100
  const weeks = Math.log(goalKg / kg) / Math.log(1 + rate)
  const ok = rate !== 0 && Number.isFinite(weeks) && weeks > 0 && weeks <= maxWeeks
  return { kgPerWeek: round2(rate * kg), date: ok ? addDays(date, Math.round(weeks * 7)) : null }
}

/** Slope of the daily 7-day averages over the 28 days up to date, in kg per week; null with fewer than 14 of them. */
export function weightTrend(db: DatabaseSync, date: string) {
  const averages = dailyAverages(db, addDays(date, 1 - trendRules.days), date)
  if (averages.length < trendRules.minDays) return null
  const first = Date.parse(averages[0].date)
  const points = averages.map((a) => ({ x: (Date.parse(a.date) - first) / 86_400_000, y: a.kg }))
  return slope(points) * 7
}

/** The goal weight in force on date and the forecasts, or null without a goal weight or weigh-ins. */
export function goalForecast(db: DatabaseSync, date: string): GoalForecast | null {
  const profile = profileOn(db, date)
  const weight = weightOn(db, date)
  if (!profile || profile.goalWeightKg === null || !weight) return null
  const goalKg = profile.goalWeightKg
  const toGoKg = goalKg - weight.kg
  const reached = profile.goal === 'cut' ? toGoKg >= 0 : profile.goal === 'gain' ? toGoKg <= 0 : false
  const trend = weightTrend(db, date)
  return {
    goalKg,
    currentKg: round2(weight.kg),
    toGoKg: round2(toGoKg),
    reached,
    trend: trend === null ? null : { kgPerWeek: round2(trend), date: reached ? null : arrival(date, toGoKg, trend) },
    plan: reached ? { ...planned(profile, weight.kg, goalKg, date), date: null } : planned(profile, weight.kg, goalKg, date),
  }
}
