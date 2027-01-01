// Units: everything is stored metric (kg, cm, g, ml), in the database, the API, the exports and the ONT import. With
// the `units` setting 'imperial' the app shows and takes lb, ft + in, in, oz and fl oz instead; only display and input
// convert. This is the one place for the conversions, the unit labels, the step a load goes up or down by and the formatting of a
// number with its unit (pure, used by the client through client/common/units.ts and by the server for its messages).
// A value typed in lb is stored as the exact kg (185 lb = 83.91458… kg, not rounded), so it shows as typed again.
// Numbers are written in the locale now (locale.ts): "80.5" in English, "80,5" in German.
import { t } from './i18n/index.ts'
import { currentLocale, type Locale } from './locale.ts'

export const unitSystems = ['metric', 'imperial'] as const
export type UnitSystem = (typeof unitSystems)[number]

export const isUnitSystem = (value: unknown): value is UnitSystem => unitSystems.includes(value as UnitSystem)

// Exact by definition (international pound, inch and avoirdupois ounce; the US fluid ounce, as on US labels)
export const kgPerLb = 0.45359237
export const cmPerIn = 2.54
export const gPerOz = 28.349523125
export const mlPerFlOz = 29.5735295625

type Format = {
  digits?: number // at most this many decimals (default 1)
  fixed?: boolean // always that many ("80.0")
  signed?: boolean // "+0.4", "−0.4", "±0.0"
  grouping?: boolean // thousands separators; default: in German ("1.234,5"), not in English ("1234.5")
}

const numberFormats = new Map<string, Intl.NumberFormat>()

function numberFormat(locale: Locale, digits: number, fixed: boolean, grouping: boolean) {
  const key = `${locale} ${digits} ${fixed} ${grouping}`
  let format = numberFormats.get(key)
  if (!format) {
    format = new Intl.NumberFormat(locale, { minimumFractionDigits: fixed ? digits : 0, maximumFractionDigits: digits, useGrouping: grouping })
    numberFormats.set(key, format)
  }
  return format
}

/**
 * A number as shown: rounded to `digits` decimals, trailing zeros dropped unless fixed, in the locale now (decimal
 * point or comma; grouping in German only, see Format). A minus is U+2212 "−".
 */
export function formatNumber(value: number, { digits = 1, fixed = false, signed = false, grouping }: Format = {}) {
  const factor = 10 ** digits
  const rounded = Math.round(Math.abs(value) * factor) / factor
  const locale = currentLocale()
  const text = numberFormat(locale, digits, fixed, grouping ?? locale === 'de-DE').format(rounded)
  const sign = rounded === 0 ? (signed ? '±' : '') : value < 0 ? '−' : signed ? '+' : ''
  return `${sign}${text}`
}

/** kcal as shown: whole and grouped, "2,450" (en), "2.450" (de). */
export const formatKcal = (kcal: number) => formatNumber(Math.round(kcal), { digits: 0, grouping: true })

/** A count as shown: grouped, "12,345 products", "12.345 Produkte". */
export const formatCount = (count: number) => formatNumber(count, { digits: 0, grouping: true })

/** "11 MB", "0.9 MB" */
export const megabytes = (bytes: number) => `${formatNumber(Math.max(bytes / 1e6, 0.1), { digits: bytes < 10e6 ? 1 : 0 })} MB`

/**
 * A number as a field holds it (to `digits` decimals, default 2): the locale's decimal separator, never grouped and
 * with a plain "-", so parseNumber reads it back ("80,5" in German).
 */
export function inputNumber(value: number, digits = 2) {
  const text = formatNumber(Math.abs(value), { digits, grouping: false })
  return value < 0 && text !== '0' ? `-${text}` : text
}

/**
 * A number as typed, with a decimal point or comma in every language ("47,5" and "47.5"): NaN when it is none.
 * Thousands separators are not taken: "1.234,5" is NaN, and "1.234" is 1.234 (a decimal point, as in English).
 */
export function parseNumber(text: string) {
  const trimmed = text.trim().replace(/^[−–]/, '-').replace(',', '.')
  return /^-?(\d+\.?\d*|\.\d+)$/.test(trimmed) ? Number(trimmed) : NaN
}

// Weight: body weight, goal weight, loads on sets, creatine water

export const weightUnit = (units: UnitSystem) => (units === 'imperial' ? 'lb' : 'kg')

/** kg in the unit shown (unrounded). */
export const kgToShown = (kg: number, units: UnitSystem) => (units === 'imperial' ? kg / kgPerLb : kg)

/** A weight in the unit shown → kg, exact. */
export const shownToKg = (value: number, units: UnitSystem) => (units === 'imperial' ? value * kgPerLb : value)

/** "80.2 kg", "176.8 lb"; the number alone with unit: false. Body weight to 1 decimal, loads to 2 (digits). */
export function formatWeight(kg: number, units: UnitSystem, options: Format & { unit?: boolean } = {}) {
  const number = formatNumber(kgToShown(kg, units), options)
  return options.unit === false ? number : `${number} ${weightUnit(units)}`
}

/** A rate of weight: "−0.42 kg/week", "−0.9 lb/week" (signed, 2 decimals). */
export const formatWeightPerWeek = (kg: number, units: UnitSystem, digits = 2) =>
  `${formatWeight(kg, units, { digits, fixed: true, signed: true, unit: false })} ${t().units.perWeek(weightUnit(units))}`

/**
 * The step of a suggested load (heavierKg, lighterKg), from the value shown: 1 kg below 10 kg, else 2.5 kg; 1 lb below
 * 20 lb, else 5 lb (the usual plates). − and + on the Training screen go by 1 instead.
 */
export function loadStep(shown: number, units: UnitSystem) {
  return units === 'imperial' ? (Math.abs(shown) < 20 ? 1 : 5) : Math.abs(shown) < 10 ? 1 : 2.5
}

/** A load in the unit shown, as a field holds it: to 2 decimals. */
export const loadShown = (kg: number, units: UnitSystem) => Math.round(kgToShown(kg, units) * 100) / 100

/** The next heavier load (one step up from what is shown), in kg: 40 → 42.5 kg; 185 → 190 lb. */
export const heavierKg = (kg: number, units: UnitSystem) => {
  const shown = loadShown(kg, units)
  return shownToKg(shown + loadStep(shown, units), units)
}

/**
 * The load of a lighter week, in kg: 90 %, in whole steps down from what is shown (at least one, so it is lighter for
 * the stall rule too: shared/training/stall.ts): 40 → 35 kg, 41 → 36 kg, 10 → 9 kg, 185 → 165 lb. bodyKg: the body
 * weight the kg are added to, 90 % of both then: 20 → 10 kg at 80 kg, and 0, without any added, once none is left. Null
 * without kg to take off, when one step takes off more than a quarter (3 → 2 kg), or all that is added is less than the
 * 5 % that make a lighter week (2.5 kg at 80 kg).
 */
export const lighterKg = (kg: number, units: UnitSystem, bodyKg = 0) => {
  const shown = loadShown(kg, units)
  const load = shown + kgToShown(bodyKg, units)
  if (shown === 0 || load <= 0) return null
  const step = loadStep(shown - load * 0.1, units)
  const lighter = shown - Math.max(1, Math.round((load * 0.1) / step)) * step
  if (bodyKg && shown > 0 && lighter <= 0) return kg >= (kg + bodyKg) * 0.05 ? 0 : null
  return shown - lighter > load / 4 ? null : shownToKg(lighter, units)
}

// Length: waist and neck (cm or in), height (cm or ft + in)

export const lengthUnit = (units: UnitSystem) => (units === 'imperial' ? 'in' : 'cm')

export const cmToShown = (cm: number, units: UnitSystem) => (units === 'imperial' ? cm / cmPerIn : cm)

export const shownToCm = (value: number, units: UnitSystem) => (units === 'imperial' ? value * cmPerIn : value)

/** "81 cm", "32.5 in" (1 decimal). */
export function formatLength(cm: number, units: UnitSystem, options: Format & { unit?: boolean } = {}) {
  const number = formatNumber(cmToShown(cm, units), options)
  return options.unit === false ? number : `${number} ${lengthUnit(units)}`
}

/** A height in feet and inches, the inches to `digits` decimals (11.96 in → 6 ft 0 in, not 5 ft 12 in). */
export function feetAndInches(cm: number, digits = 1) {
  const factor = 10 ** digits
  const steps = Math.round((cm / cmPerIn) * factor)
  return { feet: Math.floor(steps / (12 * factor)), inches: (steps % (12 * factor)) / factor }
}

export const feetAndInchesToCm = (feet: number, inches: number) => (feet * 12 + inches) * cmPerIn

/** "175 cm", "5′ 9″" (whole inches, as heights are said; inchDigits: 1 for limits like 3′ 3.4″). */
export function formatHeight(cm: number, units: UnitSystem, inchDigits = 0) {
  if (units === 'metric') return `${formatNumber(cm)} cm`
  const { feet, inches } = feetAndInches(cm, inchDigits)
  return `${feet}′ ${formatNumber(inches, { digits: inchDigits })}″`
}

// Per body weight: macro targets in g per kg (or per lb)

export const perBodyWeightUnit = (units: UnitSystem) => (units === 'imperial' ? 'g/lb' : 'g/kg')

/** g per kg body weight → in the unit shown (2 g/kg = 0.91 g/lb). */
export const perKgToShown = (perKg: number, units: UnitSystem) => (units === 'imperial' ? perKg * kgPerLb : perKg)

export const shownToPerKg = (value: number, units: UnitSystem) => (units === 'imperial' ? value / kgPerLb : value)

// Food amounts: logged in g or ml (the food's unit); with imperial oz or fl oz can be typed too

export type FoodUnit = 'g' | 'ml'

/** The units an amount of a food can be typed in: its own (g or ml) first, then oz or fl oz with imperial. */
export function amountUnits(unit: FoodUnit, units: UnitSystem): { label: string; per: number }[] {
  const own = { label: unit, per: 1 }
  if (units === 'metric') return [own]
  return [own, unit === 'ml' ? { label: 'fl oz', per: mlPerFlOz } : { label: 'oz', per: gPerOz }]
}

/** "250 g", "8.82 oz" (an amount of the food's unit shown in another unit, see amountUnits). */
export const formatAmount = (amount: number, unit: { label: string; per: number }, digits = 2) => `${formatNumber(amount / unit.per, { digits })} ${unit.label}`

// Limits in messages ("The waist must be between …"), in the unit shown and rounded inwards to 0.1, so a value typed
// at a limit shown is allowed (20 kg = 44.09 lb shows as 44.1 lb).

const inwards = (min: number, max: number) => [Math.ceil(min * 10 - 1e-9) / 10, Math.floor(max * 10 + 1e-9) / 10]

/** "20 and 400 kg", "44.1 and 881.8 lb". */
export function weightLimits(minKg: number, maxKg: number, units: UnitSystem) {
  const [min, max] = inwards(kgToShown(minKg, units), kgToShown(maxKg, units))
  return `${formatNumber(min)} ${t().units.and} ${formatNumber(max)} ${weightUnit(units)}`
}

/** "30–250" (cm), "11.9–98.4" (in): the numbers, the unit is lengthUnit's. */
export function lengthLimits(minCm: number, maxCm: number, units: UnitSystem) {
  const [min, max] = inwards(cmToShown(minCm, units), cmToShown(maxCm, units))
  return `${formatNumber(min)}–${formatNumber(max)}`
}

/** "100 and 250 cm", "3′ 3.4″ and 8′ 2.4″". */
export function heightLimits(minCm: number, maxCm: number, units: UnitSystem) {
  if (units === 'metric') return `${formatNumber(minCm)} ${t().units.and} ${formatNumber(maxCm)} cm`
  const [min, max] = inwards(minCm / cmPerIn, maxCm / cmPerIn)
  return `${formatHeight(min * cmPerIn, units, 1)} ${t().units.and} ${formatHeight(max * cmPerIn, units, 1)}`
}

/** The unit a food's amounts are shown in: its own (g, ml) with metric, oz or fl oz with imperial. */
export const foodAmountUnit = (unit: FoodUnit, units: UnitSystem) => amountUnits(unit, units).at(-1)!

/** An amount of a food (stored in g or ml) as shown: "150 g" (1 decimal), "5.29 oz", "6.76 fl oz" (2 decimals). */
export function formatFoodAmount(amount: number, unit: FoodUnit, units: UnitSystem) {
  const shown = foodAmountUnit(unit, units)
  return formatAmount(amount, shown, shown.per === 1 ? 1 : 2)
}
