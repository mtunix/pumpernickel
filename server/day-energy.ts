// The day energy: everything the app says about one date's energy, with the profile version and the current weight
// in force on that date. Target, eaten, kcal left, macros, label nutrient limits, base, pace and goal forecast.
// Today, the weekly line, the nutrition history, the check-in and the adaptive TDEE all read it here, so the
// composition and the rounding live in one place. The numbers come rounded for display (weight stays as measured).
// A range reads the profile versions, the weigh-ins and the diary once; only the activities are read per date.
import type { DatabaseSync } from 'node:sqlite'
import { dayActivitiesSync, trainingInputsSync, type DayActivity } from './activities/activities.ts'
import type { TrainingInputs } from './activities/from-training.ts'
import { profileVersionsSync, versionOn, type Profile } from './body.ts'
import { diaryTotalsSync as diaryTotals } from './diary/diary.ts'
import type { Eaten } from './diary/rules.ts'
import { adaptiveBase, ageOn, bmr, dailyDeficit, dayTarget, macroTargets, nutrientTargets, paceKgPerWeek, roundEaten } from './energy.ts'
import { goalForecast, type GoalForecast } from './goal.ts'
import { weightLogSync, type WeightInfo } from './weight.ts'

type DayBasics = {
  date: string
  activities: DayActivity[] // training and manual, kcal rounded
  training: TrainingInputs // what the training activities come from (the offline overlay works them out again)
  eaten: Eaten // rounded: kcal and grams whole, salt to 0.1 g
}

export type NotReadyDay = DayBasics & {
  ready: false
  missing: ('profile' | 'weight')[] // what is needed before there is a target
  weight: WeightInfo | null
}

export type ReadyDay = DayBasics & {
  ready: true
  profile: Profile // the version in force on date
  weight: WeightInfo
  bmr: number
  tdeeSource: 'formula' | 'adaptive'
  formulaBase: number // BMR × PAL
  base: number // the base in use: formulaBase, or adaptiveBase of the accepted estimate
  usualActivityKcal: number // adaptive: what came off the accepted TDEE for its usual activity (0 with the formula)
  deficit: number // kcal per day below the base (negative when gaining)
  activityKcal: number
  creditedActivityKcal: number // the profile's share of activityKcal, added to the target
  target: number
  left: number // target − eaten kcal (negative when over)
  macros: { proteinG: number; carbsG: number; fatG: number; ratio: { protein: number; carbs: number; fat: number } }
  nutrients: { fibreMinG: number; saltMaxG: number; sugarMaxG: number; saturatedFatMaxG: number }
  pace: { kgPerWeek: number; pctPerWeek: number } // the goal's pace at this weight, signed (losing is negative)
  goalWeight: GoalForecast | null // null without a goal weight
}

export type EnergyDay = NotReadyDay | ReadyDay

const round = (value: number) => Math.round(value)
const round1 = (value: number) => Math.round(value * 10) / 10
const round2 = (value: number) => Math.round(value * 100) / 100

/** The day energy of every date from..to (both included, oldest first). */
export function energyDays(db: DatabaseSync, from: string, to: string): EnergyDay[] {
  const versions = profileVersionsSync(db)
  const weights = weightLogSync(db)
  return diaryTotals(db, from, to).map(({ date, ...eatenRaw }): EnergyDay => {
    const profile = versionOn(versions, date)
    const weight = weights.current(date)
    const training = trainingInputsSync(db, date)
    const activitiesRaw = dayActivitiesSync(db, date, weight?.kg, training)
    const activities = activitiesRaw.map((a) => ({ ...a, kcal: a.kcal === null ? null : round(a.kcal) }))
    const eaten = roundEaten(eatenRaw)
    if (!profile || !weight) {
      const missing = [...(profile ? [] : ['profile' as const]), ...(weight ? [] : ['weight' as const])]
      return { ready: false, date, missing, weight: weight ?? null, activities, training, eaten }
    }

    const kg = weight.kg
    const bmrKcal = bmr({ sex: profile.sex, kg, heightCm: profile.heightCm, age: ageOn(profile.birthDate, date) })
    const adaptive = profile.tdeeMode === 'adaptive' && profile.adaptiveBaseKcal !== null
    const formulaBase = bmrKcal * profile.pal
    const usualActivityKcal = adaptive ? profile.activityShare * (profile.adaptiveActivityKcal ?? 0) : 0
    const base = adaptive
      ? adaptiveBase({ tdee: profile.adaptiveBaseKcal!, meanActivityKcal: profile.adaptiveActivityKcal ?? 0, activityShare: profile.activityShare })
      : formulaBase
    const deficit = dailyDeficit(profile, kg)
    const activityKcal = activitiesRaw.reduce((sum, activity) => sum + (activity.kcal ?? 0), 0)
    const target = dayTarget({ base, deficit, activityKcal, activityShare: profile.activityShare })
    const macros = macroTargets(profile, target, kg)
    const limits = nutrientTargets(profile, target)
    const kgPerWeek = paceKgPerWeek(profile, kg)
    return {
      ready: true,
      date,
      profile,
      weight,
      activities,
      training,
      eaten,
      bmr: round(bmrKcal),
      tdeeSource: adaptive ? 'adaptive' : 'formula',
      formulaBase: round(formulaBase),
      base: round(base),
      usualActivityKcal: round(base + usualActivityKcal) - round(base), // so that base + it shows the accepted TDEE
      deficit: round(deficit),
      activityKcal: round(activityKcal),
      creditedActivityKcal: round(activityKcal * profile.activityShare),
      target: round(target),
      left: round(target) - eaten.kcal,
      macros: {
        proteinG: round(macros.proteinG),
        carbsG: round(macros.carbsG),
        fatG: round(macros.fatG),
        ratio: { protein: round(macros.ratio.protein), carbs: round(macros.ratio.carbs), fat: round(macros.ratio.fat) },
      },
      nutrients: {
        fibreMinG: round(limits.fibreMinG),
        saltMaxG: round1(limits.saltMaxG),
        sugarMaxG: round(limits.sugarMaxG),
        saturatedFatMaxG: round(limits.saturatedFatMaxG),
      },
      pace: { kgPerWeek: round2(kgPerWeek), pctPerWeek: round2((kgPerWeek * 100) / kg) },
      goalWeight: goalForecast(profile, kg, weights.trendKgPerWeek(date), date, weight.water ? weights.water.settlesAt(date) - weight.water.kg : 0),
    }
  })
}

/** The day energy of one date. */
export function energyDay(db: DatabaseSync, date: string): EnergyDay {
  return energyDays(db, date, date)[0]
}
