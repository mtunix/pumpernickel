// Goal weight: how far it is from the 7-day weight, and when you get there at your real weight trend and at the
// pace set in the profile. Part of the day energy (day-energy.ts), so shown on Today and in the weekly check-in.
import type { Profile } from '../body/index.ts'
import { addDays } from '../../shared/dates.ts'
import { paceKgPerWeek } from '../../shared/energy.ts'

export type GoalForecast = {
  goalKg: number
  currentKg: number // 7-day average
  toGoKg: number // goal − current: negative while there is weight to lose
  reached: boolean // cut: at or below the goal; gain: at or above it
  trend: { kgPerWeek: number; date: string | null } | null // null with too few weigh-ins
  plan: { kgPerWeek: number; date: string | null } // the pace set in the profile
  waterToComeKg: number // creatine water still to come (+, filling up) or to go (−, stopped) the dates allow for; 0 when they don't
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
  const kgPerWeek = paceKgPerWeek(profile, kg)
  if (profile.goal === 'maintain') return { kgPerWeek: 0, date: null }
  if (profile.goalMode === 'kcal') return { kgPerWeek: round2(kgPerWeek), date: arrival(date, goalKg - kg, kgPerWeek) }
  const rate = ((profile.goal === 'cut' ? -1 : 1) * profile.ratePct) / 100 // per week, of the weight then
  const weeks = Math.log(goalKg / kg) / Math.log(1 + rate)
  const ok = rate !== 0 && Number.isFinite(weeks) && weeks > 0 && weeks <= maxWeeks
  return { kgPerWeek: round2(kgPerWeek), date: ok ? addDays(date, Math.round(weeks * 7)) : null }
}

/**
 * The forecast on date from the profile in force, the current weight and its trend; null without a goal weight.
 * The trend is the one without creatine water (body/weight.ts). waterToComeKg is the creatine water the scale will
 * still gain (stores filling up) or lose (stopped): the arrival dates start from the weight once that has settled, so a
 * loading phase doesn't push the goal out of reach and stopping doesn't bring it closer than it is. If the water alone
 * settles past the goal, nothing is left to lose (or gain) for it: then they start from the weight on the scale, as the
 * latest dates it is reached, and allow for no water.
 */
export function goalForecast(profile: Profile, kg: number, trendKgPerWeek: number | null, date: string, waterToComeKg = 0): GoalForecast | null {
  if (profile.goalWeightKg === null) return null
  const goalKg = profile.goalWeightKg
  const toGoKg = goalKg - kg
  const reached = profile.goal === 'cut' ? toGoKg >= 0 : profile.goal === 'gain' ? toGoKg <= 0 : false
  const waterKg = (goalKg - kg - waterToComeKg) * toGoKg > 0 ? waterToComeKg : 0
  const fromKg = kg + waterKg
  const plan = planned(profile, fromKg, goalKg, date)
  return {
    goalKg,
    currentKg: round2(kg),
    toGoKg: round2(toGoKg),
    reached,
    trend: trendKgPerWeek === null ? null : { kgPerWeek: round2(trendKgPerWeek), date: reached ? null : arrival(date, goalKg - fromKg, trendKgPerWeek) },
    plan: reached ? { ...plan, date: null } : plan,
    waterToComeKg: round2(waterKg),
  }
}
