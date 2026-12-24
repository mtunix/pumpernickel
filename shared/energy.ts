// The energy math (docs/reference/body-and-energy.md, "Body & energy") as pure functions (no database), so each step is
// easy to test.

/** kcal in one kg of body weight change. */
export const kcalPerKg = 7700

export type Sex = 'male' | 'female'

/** Full years on date (both "YYYY-MM-DD"). */
export function ageOn(birthDate: string, date: string) {
  const years = Number(date.slice(0, 4)) - Number(birthDate.slice(0, 4))
  return date.slice(5) < birthDate.slice(5) ? years - 1 : years
}

/** Basal metabolic rate after Mifflin-St Jeor, in kcal per day. */
export function bmr(p: { sex: Sex; kg: number; heightCm: number; age: number }) {
  return 10 * p.kg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161)
}

export type Goal = { goal: 'cut' | 'maintain' | 'gain'; goalMode: 'rate' | 'kcal'; ratePct: number; fixedKcal: number }

/**
 * kcal per day below the base TDEE (negative when gaining). ratePct is % of body weight per week
 * and fixedKcal kcal per day, both as amounts; the goal gives the direction.
 */
export function dailyDeficit(goal: Goal, kg: number) {
  if (goal.goal === 'maintain') return 0
  const amount = goal.goalMode === 'kcal' ? goal.fixedKcal : ((goal.ratePct / 100) * kg * kcalPerKg) / 7
  return goal.goal === 'cut' ? amount : -amount
}

/**
 * The goal's pace in kg per week at this weight, signed (losing is negative): the same pace as dailyDeficit, which
 * is this times 7,700 / 7 the other way round.
 */
export function paceKgPerWeek(goal: Goal, kg: number) {
  if (goal.goal === 'maintain') return 0
  const amount = goal.goalMode === 'kcal' ? (goal.fixedKcal * 7) / kcalPerKg : (goal.ratePct / 100) * kg
  return goal.goal === 'cut' ? -amount : amount
}

/** kcal of an activity on top of the resting energy the base TDEE already holds for that time. */
export function activityKcal(met: number, kg: number, minutes: number) {
  return Math.max(0, met - 1) * kg * (minutes / 60)
}

/** The day's kcal target: base − deficit + the credited share of the day's activity kcal. */
export function dayTarget(p: { base: number; deficit: number; activityKcal: number; activityShare: number }) {
  return p.base - p.deficit + p.activityShare * p.activityKcal
}

export type MacroSettings =
  { macroMode: 'perKg'; proteinPerKg: number; fatPerKg: number } | { macroMode: 'ratio'; proteinPct: number; carbsPct: number; fatPct: number }

export type MacroTargets = {
  proteinG: number
  carbsG: number
  fatG: number
  ratio: { protein: number; carbs: number; fat: number } // % of kcal
}

/** Grams of protein, carbs and fat for a day's kcal target (4/4/9 kcal per g). */
export function macroTargets(settings: MacroSettings, kcal: number, kg: number): MacroTargets {
  let proteinG, carbsG, fatG
  if (settings.macroMode === 'perKg') {
    proteinG = settings.proteinPerKg * kg
    fatG = settings.fatPerKg * kg
    carbsG = Math.max(0, (kcal - 4 * proteinG - 9 * fatG) / 4) // carbs fill the rest
  } else {
    proteinG = (kcal * settings.proteinPct) / 100 / 4
    carbsG = (kcal * settings.carbsPct) / 100 / 4
    fatG = (kcal * settings.fatPct) / 100 / 9
  }
  const total = 4 * proteinG + 4 * carbsG + 9 * fatG || 1
  return {
    proteinG,
    carbsG,
    fatG,
    ratio: { protein: (400 * proteinG) / total, carbs: (400 * carbsG) / total, fat: (900 * fatG) / total },
  }
}

export type NutrientSettings = { fibreMinG: number; saltMaxG: number; sugarMaxPct: number; saturatedFatMaxPct: number }

/** The label nutrients' targets; sugar and saturated fat are limits in % of the day's kcal. */
export function nutrientTargets(settings: NutrientSettings, kcal: number) {
  return {
    fibreMinG: settings.fibreMinG,
    saltMaxG: settings.saltMaxG,
    sugarMaxG: (kcal * settings.sugarMaxPct) / 100 / 4,
    saturatedFatMaxG: (kcal * settings.saturatedFatMaxPct) / 100 / 9,
  }
}

/** Slope of the least-squares line through the points, in y per x. */
export function slope(points: { x: number; y: number }[]) {
  const n = points.length
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n
  let num = 0
  let den = 0
  for (const p of points) {
    num += (p.x - meanX) * (p.y - meanY)
    den += (p.x - meanX) ** 2
  }
  return den === 0 ? 0 : num / den
}

export type AdaptiveDay = {
  intakeKcal: number
  complete: boolean // "I logged everything today"
  weightAvg: number | null // 7-day average weight on that day
  activityKcal: number // the day's activities (training and manual)
}

export const adaptiveRules = { minDays: 21, minCompleteShare: 0.8, minWeightDays: 14 }

export type AdaptiveEstimate =
  | { tdee: number; meanIntake: number; kgPerWeek: number; meanActivityKcal: number; completeDays: number; days: number }
  | { tdee: null; reason: 'tooFewDays' | 'tooFewCompleteDays' | 'tooFewWeights'; completeDays: number; days: number }

/**
 * Estimated TDEE from intake and weight trend over a window (usually the last 28 days, oldest first).
 * Weight change = slope of a line through the daily 7-day averages; TDEE = mean intake of the complete
 * days − slope (kg/day) × 7,700. Needs 21+ days, 80 % of them complete, and 14+ days with a weight average.
 * The TDEE holds the activities of the window; meanActivityKcal (over all its days) is their daily mean, for adaptiveBase.
 */
export function adaptiveTdee(days: AdaptiveDay[]): AdaptiveEstimate {
  const complete = days.filter((day) => day.complete)
  const counts = { completeDays: complete.length, days: days.length }
  if (days.length < adaptiveRules.minDays) return { tdee: null, reason: 'tooFewDays', ...counts }
  if (complete.length < adaptiveRules.minCompleteShare * days.length) return { tdee: null, reason: 'tooFewCompleteDays', ...counts }
  const weights = days.flatMap((day, x) => (day.weightAvg === null ? [] : [{ x, y: day.weightAvg }]))
  if (weights.length < adaptiveRules.minWeightDays) return { tdee: null, reason: 'tooFewWeights', ...counts }
  const kgPerDay = slope(weights)
  const meanIntake = complete.reduce((sum, day) => sum + day.intakeKcal, 0) / complete.length
  const meanActivityKcal = days.reduce((sum, day) => sum + day.activityKcal, 0) / days.length
  return { tdee: meanIntake - kgPerDay * kcalPerKg, meanIntake, kgPerWeek: kgPerDay * 7, meanActivityKcal, ...counts }
}

/**
 * The daily base from an accepted adaptive TDEE. That TDEE already holds the usual activity, and dayTarget credits
 * the day's activity on top, so the share credited for the usual activity comes off here: over a window like the
 * estimate's, the targets then average TDEE − deficit, and a day with more activity than usual still gets more.
 */
export function adaptiveBase(p: { tdee: number; meanActivityKcal: number; activityShare: number }) {
  return p.tdee - p.activityShare * p.meanActivityKcal
}

/** What was eaten, rounded for display as everywhere in the app: kcal and grams whole, salt to 0.1 g. */
export function roundEaten<T extends Record<'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'sugar' | 'saturatedFat' | 'salt', number>>(eaten: T): T {
  const round = Math.round
  return {
    ...eaten,
    kcal: round(eaten.kcal),
    protein: round(eaten.protein),
    carbs: round(eaten.carbs),
    fat: round(eaten.fat),
    fibre: round(eaten.fibre),
    sugar: round(eaten.sugar),
    saturatedFat: round(eaten.saturatedFat),
    salt: Math.round(eaten.salt * 10) / 10,
  }
}
