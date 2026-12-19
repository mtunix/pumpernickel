// Shapes of the body & energy API's JSON (server/body/profile.ts, server/activities/activities.ts,
// server/energy/energy.routes.ts).
import type { PlannedActivity, TrainingInputs } from '../../shared/activities/from-training.ts'

export type { PlannedActivity }

export type ProfileSettings = {
  sex: 'male' | 'female'
  birthDate: string
  heightCm: number
  pal: number // activity level of a day without training
  goal: 'cut' | 'maintain' | 'gain'
  goalMode: 'rate' | 'kcal'
  ratePct: number // % body weight per week, as an amount (the goal gives the direction)
  fixedKcal: number // kcal per day, as an amount
  macroMode: 'perKg' | 'ratio'
  proteinPerKg: number
  fatPerKg: number
  proteinPct: number
  carbsPct: number
  fatPct: number
  activityShare: number // 0–1 of activity kcal added to the day's target
  fibreMinG: number
  saltMaxG: number
  sugarMaxPct: number
  saturatedFatMaxPct: number
  tdeeMode: 'formula' | 'adaptive'
  adaptiveBaseKcal: number | null // the accepted adaptive TDEE
  adaptiveActivityKcal: number | null // daily mean activity kcal in that estimate's window (taken off the base)
  goalWeightKg: number | null // optional, for the forecast only
}

export type Profile = ProfileSettings & { validFrom: string }

export type WeightInfo = {
  kg: number // 7-day average
  asOf: string // date of that average (earlier than asked when the last week has no weigh-ins)
  count: number
  fewDataPoints: boolean
  weighIn: number | null // the weigh-in on the asked date
  changeKg: number | null // vs the 7-day average a week earlier
  changePct: number | null
  water?: WaterInfo | null // null until creatine (a supplement holding water) has been logged; missing in answers saved before it existed
}

/** server/body/weight.ts: the creatine water in the 7-day average. */
export type WaterInfo = {
  kg: number // estimated water in the window
  withoutKg: number // the 7-day average without it
  changeKg: number | null // per week, without the water
}

/** server/energy/goal.ts: the goal weight and when it is reached at the weight trend and at the profile's pace. */
export type GoalForecast = {
  goalKg: number
  currentKg: number // 7-day average
  toGoKg: number // goal − current: negative while there is weight to lose
  reached: boolean
  trend: { kgPerWeek: number; date: string | null } | null // null with fewer than 14 days of 7-day averages in 28
  plan: { kgPerWeek: number; date: string | null } // date null: the pace doesn't lead there (or too far away)
  waterToComeKg?: number // creatine water the scale will still gain (+) or lose (−); the dates allow for it
}

export type Weights = {
  weighIns: { date: string; kg: number }[]
  averages: { date: string; kg: number }[]
  withoutWater?: { date: string; kg: number }[] // the averages without creatine water, when it held some in the range
}

export type CompendiumActivity = { code: string; met: number; heading: string; description: string; curated: boolean }

export type DayActivity = {
  source: 'training' | 'manual'
  id: number | null
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null
  note: string // manual: the note; training: its exercises
  setMinutes: number | null // training: done sets × minutes per set
  overridden: boolean // training: minutes set by hand for this date
}

export type TrainingActivity = { exerciseId: number; activityCode: string | null; minutesPerSet: number }

export type Nutrients = {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre: number
  sugar: number
  saturatedFat: number
  salt: number
}

export type Energy =
  | {
      ready: false
      date: string
      missing: ('profile' | 'weight')[]
      weight: WeightInfo | null
      activities: DayActivity[]
      planned?: PlannedActivity[] // today: the plan's sessions not logged yet (missing in copies of older versions)
      training?: TrainingInputs
    }
  | {
      ready: true
      date: string
      training?: TrainingInputs // what From training comes from (missing in copies saved by older versions)
      profileValidFrom: string
      weight: WeightInfo
      goalWeight: GoalForecast | null
      bmr: number
      tdeeSource: 'formula' | 'adaptive'
      pal: number
      base: number
      usualActivityKcal: number // adaptive: taken off the accepted TDEE for the usual activity it holds
      deficit: number // negative when gaining
      activities: DayActivity[]
      activityKcal: number
      activityShare: number
      creditedActivityKcal: number
      // Today: the plan's sessions not logged yet, their kcal and the share counted in the target until they are
      // (all three missing in copies saved by older versions)
      planned?: PlannedActivity[]
      plannedKcal?: number
      creditedPlannedKcal?: number
      target: number
      eaten: Nutrients
      left: number
      macros: { proteinG: number; carbsG: number; fatG: number; ratio: { protein: number; carbs: number; fat: number } }
      nutrients: { fibreMinG: number; saltMaxG: number; sugarMaxG: number; saturatedFatMaxG: number }
      week: {
        start: string
        end: string
        target: number
        eaten: number
        left: number
        days: { date: string; target: number | null; eaten: number }[]
      }
    }
