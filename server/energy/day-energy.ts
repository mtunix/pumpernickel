// The day energy: everything the app says about one date's energy, with the profile version and the current weight
// in force on that date. Target, eaten, kcal left, macros, label nutrient limits, base, pace and goal forecast.
// Today, the weekly line, the nutrition history, the check-in and the adaptive TDEE all read it here, so the
// composition and the rounding live in one place. The numbers come rounded for display (weight stays as measured).
// A range reads the profile versions, the weigh-ins, the diary and the activities once.
// Through the ORM (orm.ts).
import type { EntityManager } from '@mikro-orm/core'
import { activitiesFrom, type DayActivity } from '../activities/index.ts'
import { manualCodes, plannedTraining, type PlannedActivity, type TrainingInputs } from '../../shared/activities/from-training.ts'
import { loadWeightLog, profileVersions, type Profile, type WeightInfo } from '../body/index.ts'
import { diaryTotals } from '../diary/index.ts'
import type { Eaten } from '../../shared/diary/rules.ts'
import { adaptiveBase, ageOn, bmr, dailyDeficit, dayTarget, macroTargets, nutrientTargets, paceKgPerWeek, roundEaten } from '../../shared/energy.ts'
import { versionOn } from '../../shared/profile.ts'
import { goalForecast, type GoalForecast } from './goal.ts'

type DayBasics = {
  date: string
  activities: DayActivity[] // training and manual, kcal rounded
  planned: PlannedActivity[] // today only: what the plan still has to come (an estimate), kcal rounded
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
  plannedKcal: number // today: kcal of planned, not part of activityKcal (the adaptive TDEE never sees it)
  creditedPlannedKcal: number // the profile's share of plannedKcal, added to the target too until it is logged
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
export async function energyDays(em: EntityManager, from: string, to: string): Promise<EnergyDay[]> {
  const versions = await profileVersions(em)
  const weights = await loadWeightLog(em)
  const read = await activitiesFrom(em, from, to)
  return (await diaryTotals(em, from, to)).map(({ date, ...eatenRaw }) => {
    const weight = weights.current(date)
    const training = read.training(date)
    return energyDayOf(date, eatenRaw, versionOn(versions, date), weight, training, read.activities(date, weight?.kg, training), weights)
  })
}

/** The day energy of date from what was read for it. */
function energyDayOf(
  date: string,
  eatenRaw: Eaten,
  profile: Profile | undefined,
  weight: WeightInfo | undefined,
  training: TrainingInputs,
  activitiesRaw: DayActivity[],
  weights: Awaited<ReturnType<typeof loadWeightLog>>,
): EnergyDay {
  const activities = activitiesRaw.map((a) => ({ ...a, kcal: a.kcal === null ? null : round(a.kcal) }))
  const plannedRaw = plannedTraining(training, weight?.kg, manualCodes(activitiesRaw))
  const planned = plannedRaw.map((a) => ({ ...a, kcal: a.kcal === null ? null : round(a.kcal) }))
  const eaten = roundEaten(eatenRaw)
  if (!profile || !weight) {
    const missing = [...(profile ? [] : ['profile' as const]), ...(weight ? [] : ['weight' as const])]
    return { ready: false, date, missing, weight: weight ?? null, activities, planned, training, eaten }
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
  const plannedKcal = plannedRaw.reduce((sum, activity) => sum + (activity.kcal ?? 0), 0)
  const target = dayTarget({ base, deficit, activityKcal: activityKcal + plannedKcal, activityShare: profile.activityShare })
  const macros = macroTargets(profile, target, kg)
  const limits = nutrientTargets(profile, target)
  const kgPerWeek = paceKgPerWeek(profile, kg)
  return {
    ready: true,
    date,
    profile,
    weight,
    activities,
    planned,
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
    plannedKcal: round(plannedKcal),
    creditedPlannedKcal: round(plannedKcal * profile.activityShare),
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
}

/** The day energy of one date. */
export async function energyDay(em: EntityManager, date: string): Promise<EnergyDay> {
  return (await energyDays(em, date, date))[0]
}
