// Shapes of the history, adaptive TDEE, check-in and ONT import APIs (server/energy/nutrition-history.ts,
// server/energy/adaptive.ts, server/import-ont/), and the texts derived from them.
import { formatDayRange } from '../common/dates.ts'
import { getT } from '../i18n/index.ts'
import { formatKcal, formatNumber } from '../common/units.ts'
import type { GoalForecast, Nutrients } from './nutrition-types.ts'
import type { TrainingReview } from '../training/types.ts'

export type Estimate = {
  from: string | null
  to: string
  tdee: number | null
  reason: 'tooFewDays' | 'tooFewCompleteDays' | 'tooFewWeights' | null
  meanIntake: number | null
  kgPerWeek: number | null
  meanActivityKcal: number | null
  days: number
  completeDays: number
  weightDays: number
  rules: { minDays: number; minCompleteShare: number; minWeightDays: number }
}

export type AdaptiveSummary = {
  date: string
  estimate: Estimate
  suggestedBase: number | null // the base accepting the estimate gives: TDEE − credited share of its usual activity
  current: {
    tdeeMode: 'formula' | 'adaptive'
    base: number
    formulaBase: number
    adaptiveBaseKcal: number | null
    adaptiveActivityKcal: number | null
    activityShare: number
  } | null
  differs: boolean // suggestedBase and the base in use more than 100 kcal apart
}

export type DayTargets = Nutrients // kcal and macros as targets, fibre a minimum, sugar/sat. fat/salt maxima

export type HistoryDay = {
  date: string
  logged: boolean
  complete: boolean
  eaten: Nutrients
  targets: DayTargets | null
  proteinHit: boolean | null
  formulaBase: number | null
  base: number | null
}

export type WeekSummary = {
  start: string
  end: string
  days: number
  loggedDays: number
  completeDays: number
  proteinDaysHit: number
  eaten: Nutrients | null // per logged day
  targets: DayTargets | null
  formulaBase: number | null
  base: number | null
}

export type DietPhase = {
  from: string
  to: string | null
  goal: 'cut' | 'maintain' | 'gain'
  goalMode: 'rate' | 'kcal'
  ratePct: number
  fixedKcal: number
}

export type NutritionHistory = {
  from: string
  to: string
  days: HistoryDay[]
  weeks: (WeekSummary & { adaptive: Estimate })[]
  phases: DietPhase[]
}

export type CheckIn = {
  date: string
  week: WeekSummary
  weight: {
    kg: number
    asOf: string
    changeKg: number | null
    changePct: number | null
    water: { kg: number; changeKg: number | null } | null // creatine water; changeKg is the change without it
  } | null
  goal: { goal: DietPhase['goal']; pctPerWeek: number; kgPerWeek: number } | null
  goalWeight: GoalForecast | null // as of last Sunday
  adaptive: AdaptiveSummary
  // last week: among the days due (due: missing in answers from before it, 7), as needed (due null) among all days
  supplements?: { id: number; name: string; dose: number; unit: string; full: number; partial: number; due?: number | null }[]
  training?: TrainingReview | null // last week's; null without sets or a plan in it, missing in answers from before it
}

type Choice = 'skip' | 'replace'
export type ImportOptions = { diary: Choice; weights: Choice; activities: Choice; markComplete: boolean }

export type ImportPlan = {
  format: 'json' | 'csv'
  dayStartMinutes: number
  from: string | null
  to: string | null
  diary: { total: number; new: number; alreadyImported: number; days: number; withFood: number; quickAdds: number; newFoods: number; conflictDates: string[] }
  weights: { total: number; new: number; same: number; conflictDates: string[] }
  activities: { total: number; new: number; alreadyImported: number; approximate: { name: string; ontCode: string; code: string }[]; conflictDates: string[] }
  profile: {
    lastWeight: { date: string; kg: number } | null
    lastCalorieGoal: { date: string; kcal: number; proteinG: number | null; carbsG: number | null; fatG: number | null } | null
    goalSettings: { kcalAdjustment?: number | null; carbGoalPct?: number | null; proteinGoalPct?: number | null; fatGoalPct?: number | null } | null
  }
}

export type ImportResult = { entries: number; foods: number; weights: number; activities: number; completeDays: number; skippedDates: string[] }

/** Why there is no estimate yet, e.g. "Needs 21 days of logging, have 9." */
export function estimateReason(estimate: Estimate) {
  const { rules } = estimate
  const t = getT().history.estimateReason
  if (estimate.reason === 'tooFewDays') return t.tooFewDays(rules.minDays, estimate.days)
  if (estimate.reason === 'tooFewCompleteDays')
    return t.tooFewCompleteDays(Math.ceil(rules.minCompleteShare * estimate.days), estimate.days, estimate.completeDays)
  if (estimate.reason === 'tooFewWeights') return t.tooFewWeights(rules.minWeightDays, estimate.weightDays)
  return ''
}

/** A change with its sign and that many decimals: "+0.42", "−300", "±0.00" ("+0,42" in German). */
const signed = (value: number, digits = 0) => formatNumber(value, { digits, fixed: true, signed: true })

/** "Cut −0.5 % / week", "Gain +300 kcal / day", "Maintain". */
export function phaseLabel(phase: Pick<DietPhase, 'goal' | 'goalMode' | 'ratePct' | 'fixedKcal'>) {
  const t = getT().history.phase
  if (phase.goal === 'maintain') return t.maintain
  const sign = phase.goal === 'cut' ? -1 : 1
  const pace =
    phase.goalMode === 'rate'
      ? t.perWeek(formatNumber(sign * phase.ratePct, { digits: 2, signed: true }))
      : t.perDay(formatNumber(sign * phase.fixedKcal, { digits: 0, signed: true }))
  return `${phase.goal === 'cut' ? t.cut : t.gain} ${pace}`
}

export { signed }

/** "2,450", "2.450" (common/units.ts). */
export { formatKcal }

/** "9–15 Nov" or "27 Oct – 2 Nov" (common/dates.ts). */
export const formatRange = formatDayRange
