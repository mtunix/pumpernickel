// What Profile & targets' form (ProfilePage.tsx) shows of the settings, and what it saves of them. It keeps every value
// as typed text, in the units shown (imperial: the height in feet and inches, the goal weight in lb, macros in g/lb);
// numbers are converted when saving.
import {
  feetAndInches,
  feetAndInchesToCm,
  formatNumber,
  formatWeight,
  getUnits,
  inputNumber,
  kgToShown,
  parseNumber,
  perKgToShown,
  shownToKg,
  shownToPerKg,
  type UnitSystem,
  weightUnit,
} from '../common/units.ts'
import type { ProfileSettings, WeightInfo } from '../energy/nutrition-types.ts'
import { getT } from '../i18n/index.ts'
import { dailyDeficit, paceKgPerWeek, type Goal } from '../../shared/energy.ts'

export type Form = Record<Exclude<keyof ProfileSettings, 'validFrom'>, string> & { heightFt: string; heightIn: string }

const textFields = ['sex', 'birthDate', 'goal', 'goalMode', 'macroMode', 'tdeeMode'] as const

/** The fields shown in other units with imperial: stored value → text, text → stored value. */
const converted = {
  goalWeightKg: { shown: (kg: number, units: UnitSystem) => kgToShown(kg, units), stored: shownToKg },
  proteinPerKg: { shown: perKgToShown, stored: shownToPerKg },
  fatPerKg: { shown: perKgToShown, stored: shownToPerKg },
} as const
const isConverted = (key: string): key is keyof typeof converted => key in converted

/** The settings as the form shows them. */
export function toForm(settings: Partial<ProfileSettings>, units: UnitSystem): Form {
  const form = { heightFt: '', heightIn: '' } as Form
  for (const [key, value] of Object.entries(settings)) {
    if (key === 'validFrom') continue // (a change applies from the date chosen on the page)
    // The activity share is entered in %; with imperial some are shown converted, to 2 decimals. Numbers as a field
    // holds them (a decimal comma in German).
    const shown =
      key === 'activityShare'
        ? Math.round(Number(value) * 100)
        : isConverted(key) && typeof value === 'number' && units === 'imperial'
          ? inputNumber(converted[key].shown(value, units), 2)
          : value
    form[key as keyof Form] = shown === null || shown === undefined ? '' : typeof shown === 'number' ? inputNumber(shown, 6) : String(shown)
  }
  if (units === 'imperial' && typeof settings.heightCm === 'number') {
    const { feet, inches } = feetAndInches(settings.heightCm)
    Object.assign(form, { heightFt: String(feet), heightIn: inputNumber(inches, 1) })
  }
  return form
}

/**
 * The profile to save. A converted field left as it was shown keeps its stored value (so saving in imperial doesn't
 * move 175 cm to 175.01 cm); one that was changed is converted exactly (5′ 11″ = 180.34 cm).
 */
export function fromForm(form: Form, validFrom: string, units: UnitSystem, initial: { form: Form; profile: Partial<ProfileSettings> }) {
  const profile: Record<string, unknown> = { validFrom }
  for (const [key, value] of Object.entries(form)) {
    if (key === 'heightFt' || key === 'heightIn') continue
    if ((textFields as readonly string[]).includes(key)) profile[key] = value
    else if (key === 'adaptiveBaseKcal' || key === 'adaptiveActivityKcal' || key === 'goalWeightKg')
      profile[key] = value.trim() === '' ? null : parseNumber(value)
    else profile[key] = parseNumber(value)
    if (units === 'imperial' && isConverted(key) && typeof profile[key] === 'number') {
      const unchanged = initial.form[key] === value && typeof initial.profile[key] === 'number'
      profile[key] = unchanged ? initial.profile[key] : converted[key].stored(profile[key] as number, units)
    }
  }
  if (units === 'imperial') {
    const unchanged = initial.form.heightFt === form.heightFt && initial.form.heightIn === form.heightIn
    profile.heightCm =
      unchanged && initial.profile.heightCm !== undefined
        ? initial.profile.heightCm
        : feetAndInchesToCm(parseNumber(form.heightFt), form.heightIn.trim() ? parseNumber(form.heightIn) : 0)
  }
  profile.activityShare = Number(profile.activityShare) / 100
  return profile
}

const weightText = (kg: number, units: UnitSystem) => formatWeight(kg, units, { digits: 2 })

/**
 * What the pace means for this body weight (the 7-day average), with the server's own pace math (shared/energy.ts):
 * "0.5 %" → kg a week and kcal a day, "500 kcal" → % and kg a week (lb with imperial).
 */
export function paceHint(goal: string, goalMode: string, value: string, weight: WeightInfo | null, units: UnitSystem = getUnits()) {
  const amount = parseNumber(value)
  const kgText = (kg: number) => weightText(kg, units)
  const t = getT().profile.pace
  if (goal === 'maintain' || !(amount > 0)) return undefined
  if (!weight) return t.noWeight(weightUnit(units))
  const pace = { goal, goalMode, ratePct: amount, fixedKcal: amount } as Goal
  const perWeekKg = Math.abs(paceKgPerWeek(pace, weight.kg))
  const kcalPerDay = Math.abs(dailyDeficit(pace, weight.kg))
  const direction = goal === 'cut' ? 'cut' : 'gain'
  const first =
    goalMode === 'kcal'
      ? t.byKcal(direction, kgText(perWeekKg), formatNumber((perWeekKg / weight.kg) * 100, { digits: 2, fixed: true }), kgText(weight.kg))
      : t.byRate(direction, kgText(perWeekKg), formatNumber(kcalPerDay, { digits: 0 }))
  return t.full(first, kgText(perWeekKg * (30 / 7)), kgText(weight.kg))
}
