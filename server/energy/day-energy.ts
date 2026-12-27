// The day energy: everything the app says about one date's energy, with the profile version and the current weight
// in force on that date. Target, eaten, kcal left, macros, label nutrient limits, base, pace and goal forecast.
// Today, the weekly line, the nutrition history, the check-in and the adaptive TDEE all read it here. What is read of a
// date is put together by dayEnergy (shared/day-energy.ts), which rounds too (weight stays as measured) and which the
// phone asks as well; the 7-day weight and the goal forecast need the whole weight log, so they are worked out here only.
// A range reads the profile versions, the weigh-ins, the diary and the activities once.
// Through the ORM (orm.ts).
import type { EntityManager } from '@mikro-orm/core'
import { activitiesFrom } from '../activities/index.ts'
import type { TrainingInputs } from '../../shared/activities/from-training.ts'
import { loadWeightLog, profileVersions, type Profile, type WeightInfo } from '../body/index.ts'
import { diaryTotals } from '../diary/index.ts'
import { dayActivities, dayEnergy, type DayActivity, type DayEnergy, type EnergyInputs, type EnergySettings } from '../../shared/day-energy.ts'
import type { Eaten } from '../../shared/diary/rules.ts'
import { roundEaten } from '../../shared/energy.ts'
import { versionOn } from '../../shared/profile.ts'
import { goalForecast, type GoalForecast } from './goal.ts'

type DayBasics = {
  date: string
  training: TrainingInputs // what the training activities come from (the offline overlay works them out again)
}

export type NotReadyDay = DayBasics &
  Pick<DayEnergy, 'activities' | 'planned' | 'eaten'> & {
    ready: false
    missing: ('profile' | 'weight')[] // what is needed before there is a target
    weight: WeightInfo | null
  }

export type ReadyDay = DayBasics &
  DayEnergy & {
    ready: true
    profile: Profile // the version in force on date
    weight: WeightInfo
    goalWeight: GoalForecast | null // null without a goal weight
    inputs: EnergyInputs // for the phone, to work the day out again (with training and weight)
  }

export type EnergyDay = NotReadyDay | ReadyDay

/** The settings of a profile version the day energy counts with, and no more: they go to the phone. */
function settingsOf(profile: Profile): EnergySettings {
  const { validFrom: _starts, goalWeightKg: _forecastOnly, ...settings } = profile
  return settings
}

/** The day energy of every date from..to (both included, oldest first). */
export async function energyDays(em: EntityManager, from: string, to: string): Promise<EnergyDay[]> {
  const versions = await profileVersions(em)
  const weights = await loadWeightLog(em)
  const read = await activitiesFrom(em, from, to)
  return (await diaryTotals(em, from, to)).map(({ date, ...eaten }) => {
    const weight = weights.current(date)
    const training = read.training(date)
    return energyDayOf(date, eaten, versionOn(versions, date), weight, training, read.manual(date), weights)
  })
}

/** The day energy of date from what was read for it. */
function energyDayOf(
  date: string,
  eaten: Eaten,
  profile: Profile | undefined,
  weight: WeightInfo | undefined,
  training: TrainingInputs,
  manual: DayActivity[],
  weights: Awaited<ReturnType<typeof loadWeightLog>>,
): EnergyDay {
  if (!profile || !weight) {
    const missing = [...(profile ? [] : ['profile' as const]), ...(weight ? [] : ['weight' as const])]
    return { ready: false, date, missing, weight: weight ?? null, training, ...dayActivities({ training, kg: weight?.kg, manual }), eaten: roundEaten(eaten) }
  }
  const { kg } = weight
  const settings = settingsOf(profile)
  return {
    ready: true,
    date,
    profile,
    weight,
    training,
    ...dayEnergy({ date, settings, kg, training, manual, eaten }),
    goalWeight: goalForecast(profile, kg, weights.trendKgPerWeek(date), date, weight.water ? weights.water.settlesAt(date) - weight.water.kg : 0),
    inputs: { settings, manualKcal: Object.fromEntries(manual.map(({ id, kcal }) => [id, kcal])) },
  }
}

/** The day energy of one date. */
export async function energyDay(em: EntityManager, date: string): Promise<EnergyDay> {
  return (await energyDays(em, date, date))[0]
}
