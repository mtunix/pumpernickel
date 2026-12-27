// The day energy as pure functions: from what is known of a day (the profile's settings in force, the 7-day weight, its
// training, the activities logged by hand, what was eaten) everything the app says about its energy, rounded for
// display. The server (server/energy/day-energy.ts) and the offline overlay (client/offline/diary-overlay.ts) both ask
// here, so a change waiting on the phone moves every number the way the server will.
import { fromTraining, manualCodes, plannedTraining, type PlannedActivity, type TrainingInputs } from './activities/from-training.ts'
import type { Eaten } from './diary/rules.ts'
import {
  adaptiveBase,
  ageOn,
  bmr,
  dailyDeficit,
  dayTarget,
  macroTargets,
  nutrientTargets,
  paceKgPerWeek,
  roundEaten,
  type Goal,
  type NutrientSettings,
  type Sex,
} from './energy.ts'
import { round } from './food-data/item.ts'

/** An activity done on a day. */
export type DayActivity = {
  source: 'training' | 'manual'
  id: number | null // manual activities only
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null for training activities before the first weigh-in
  note: string // manual: the note; training: the exercises it comes from
  setMinutes: number | null // training: done sets × minutes per set
  overridden: boolean // training: minutes set by hand for this date
}

/** The profile's settings a day's energy counts with (a profile version holds more: its goal weight, when it starts). */
export type EnergySettings = Goal &
  NutrientSettings & {
    sex: Sex
    birthDate: string
    heightCm: number
    pal: number
    macroMode: 'perKg' | 'ratio'
    proteinPerKg: number
    fatPerKg: number
    proteinPct: number
    carbsPct: number
    fatPct: number
    activityShare: number
    tdeeMode: 'formula' | 'adaptive'
    adaptiveBaseKcal: number | null
    adaptiveActivityKcal: number | null
  }

/** The activities of a day, before any rounding: its training, the weight they count with, and the manual ones. */
type Active = {
  training: TrainingInputs
  kg: number | undefined // the 7-day weight; undefined before the first weigh-in
  manual: DayActivity[] // the ones logged by hand, with their kcal unrounded
}

/** What a day's energy is worked out from. */
export type DayInputs = Active & {
  date: string
  settings: EnergySettings
  kg: number
  eaten: Eaten
}

/**
 * What GET /api/energy/:date sends beside its rounded numbers (and training and weight), so that the phone can work them
 * out again: the settings, and the unrounded kcal of the manual activities, by id.
 */
export type EnergyInputs = { settings: EnergySettings; manualKcal: Record<number, number> }

export type DayEnergy = {
  activities: DayActivity[] // training and manual, kcal rounded
  planned: PlannedActivity[] // today only: what the plan still has to come (an estimate), kcal rounded
  eaten: Eaten // rounded: kcal and grams whole, salt to 0.1 g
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
}

const whole = Math.round

/** What was done: From training, then the manual activities; kcal unrounded. */
export const activitiesDone = ({ training, kg, manual }: Active): DayActivity[] => [...fromTraining(training, kg), ...manual]

const stillPlanned = ({ training, kg, manual }: Active) => plannedTraining(training, kg, manualCodes(manual))

/** The kcal of activities together (one without a weight to count with adds none). */
export const kcalOf = (activities: { kcal: number | null }[]) => activities.reduce((sum, { kcal }) => sum + (kcal ?? 0), 0)

/** The activities as they show, each with its kcal rounded. */
export const rounded = <T extends { kcal: number | null }>(activities: T[]): T[] =>
  activities.map((activity) => ({ ...activity, kcal: activity.kcal === null ? null : whole(activity.kcal) }))

/** The day's activities, done and planned, as they show: all there is to say of them before there is a target. */
export const dayActivities = (day: Active): Pick<DayEnergy, 'activities' | 'planned'> => ({
  activities: rounded(activitiesDone(day)),
  planned: rounded(stillPlanned(day)),
})

/** Everything the app says about a day's energy. Sums are of the unrounded kcal; each number is rounded once. */
export function dayEnergy({ date, settings, eaten: eatenExact, ...active }: DayInputs): DayEnergy {
  const { kg } = active
  const eaten = roundEaten(eatenExact)
  const bmrKcal = bmr({ sex: settings.sex, kg, heightCm: settings.heightCm, age: ageOn(settings.birthDate, date) })
  const adaptive = settings.tdeeMode === 'adaptive' && settings.adaptiveBaseKcal !== null
  const formulaBase = bmrKcal * settings.pal
  const usualActivityKcal = adaptive ? settings.activityShare * (settings.adaptiveActivityKcal ?? 0) : 0
  const base = adaptive
    ? adaptiveBase({ tdee: settings.adaptiveBaseKcal!, meanActivityKcal: settings.adaptiveActivityKcal ?? 0, activityShare: settings.activityShare })
    : formulaBase
  const deficit = dailyDeficit(settings, kg)
  const activityKcal = kcalOf(activitiesDone(active))
  const plannedKcal = kcalOf(stillPlanned(active))
  const target = dayTarget({ base, deficit, activityKcal: activityKcal + plannedKcal, activityShare: settings.activityShare })
  const macros = macroTargets(settings, target, kg)
  const limits = nutrientTargets(settings, target)
  const kgPerWeek = paceKgPerWeek(settings, kg)
  return {
    ...dayActivities(active),
    eaten,
    bmr: whole(bmrKcal),
    tdeeSource: adaptive ? 'adaptive' : 'formula',
    formulaBase: whole(formulaBase),
    base: whole(base),
    usualActivityKcal: whole(base + usualActivityKcal) - whole(base), // so that base + it shows the accepted TDEE
    deficit: whole(deficit),
    activityKcal: whole(activityKcal),
    creditedActivityKcal: whole(activityKcal * settings.activityShare),
    plannedKcal: whole(plannedKcal),
    creditedPlannedKcal: whole(plannedKcal * settings.activityShare),
    target: whole(target),
    left: whole(target) - eaten.kcal,
    macros: {
      proteinG: whole(macros.proteinG),
      carbsG: whole(macros.carbsG),
      fatG: whole(macros.fatG),
      ratio: { protein: whole(macros.ratio.protein), carbs: whole(macros.ratio.carbs), fat: whole(macros.ratio.fat) },
    },
    nutrients: {
      fibreMinG: whole(limits.fibreMinG),
      saltMaxG: round(limits.saltMaxG, 1),
      sugarMaxG: whole(limits.sugarMaxG),
      saturatedFatMaxG: whole(limits.saturatedFatMaxG),
    },
    pace: { kgPerWeek: round(kgPerWeek), pctPerWeek: round((kgPerWeek * 100) / kg) },
  }
}

/** A day in the weekly line: its target (null without one) and the kcal eaten, both as shown. */
export type WeekLineDay = { date: string; target: number | null; eaten: number }

/** The weekly line: the targets of the week's days against what was eaten on them. */
export function weekLine(days: WeekLineDay[]) {
  const target = days.reduce((sum, day) => sum + (day.target ?? 0), 0)
  const eaten = days.reduce((sum, day) => sum + day.eaten, 0)
  return { target, eaten, left: target - eaten, days }
}
