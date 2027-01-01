// Reads an OpenNutriTracker export (Settings → Export / Import App Data → Export): a zip with either the JSON
// files or the CSV files. Field names, units and day rules follow ONT's docs/export-format.md and its source
// (lib/core/data/dbo/*.g.dart, csv_data_exporter.dart, day_boundary_calc.dart); see docs/reference/ont-import.md.
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import { isDate } from '../../shared/dates.ts'
import type { MealKey } from '../../shared/diary/meals.ts'
import type { Nutrients, Unit } from '../../shared/food-data/item.ts'
import { readZipEntries, readZipText } from '../platform/zip.ts'
import { t } from '../../shared/i18n/index.ts'

export class OntFormatError extends Error {}

/** A diary item: amount in g/ml (ONT stores it already converted from servings/oz) and the nutrients of that amount. */
export type OntIntake = {
  key: string // ONT id (or one derived from its fields when blank)
  date: string
  meal: MealKey
  name: string
  brand: string | null
  code: string | null // barcode, FDC id, recipe id or a random id for custom meals
  source: string // unknown | custom | off | fdc | recipe
  amount: number
  unit: Unit
  servingAmount: number | null // one serving in g/ml, when ONT knows it
  servings: number | null // logged as servings: amount / servingAmount
  per100: Nutrients
  nutrients: Nutrients
  quickAdd: boolean // ONT's Quick add: a custom meal of 100 g holding the typed values
}

export type OntWeight = { date: string; kg: number }

export type OntActivity = {
  key: string
  date: string
  code: string // ONT's code (Compendium, older edition; 99999 = custom kcal)
  name: string // specificActivity
  description: string
  mets: number
  type: string
  minutes: number
  kcal: number // userKcal if edited, else burnedKcal
}

export type OntRecipe = { key: string; name: string; totalWeightG: number; servings: number | null; per100: Nutrients }

export type OntExport = {
  format: 'json' | 'csv'
  dayStartMinutes: number
  intakes: OntIntake[]
  weights: OntWeight[] // one per date (the last one)
  activities: OntActivity[]
  recipes: OntRecipe[]
  trackedDays: { date: string; calorieGoal: number; proteinGoal: number | null; carbsGoal: number | null; fatGoal: number | null }[]
  goalSettings: Record<string, unknown> | null
}

const meals: Record<string, MealKey> = { breakfast: 'breakfast', lunch: 'lunch', dinner: 'dinner', snack: 'snacks' }

/** Unpacked JSON/CSV text read from one export at most: parsing takes about 4× that in memory (256 MB container, ~105 MB at rest). */
export const maxTextBytes = 24 * 1024 * 1024

/** The JSON and CSV files in the zip at path, by base name (ONT writes them at the top level; photos are skipped). */
export async function readZip(path: string) {
  let entries
  try {
    entries = await readZipEntries(path)
  } catch {
    throw new OntFormatError(t().ont.notZip)
  }
  const files = new Map<string, string>()
  let left = maxTextBytes
  for (const entry of entries) {
    const name = basename(entry.name)
    if (!/\.(json|csv)$/.test(name)) continue
    if (entry.size > left) throw new OntFormatError(t().ont.tooBig(maxTextBytes / 1024 / 1024))
    let content
    try {
      content = await readZipText(path, entry, left)
    } catch {
      throw new OntFormatError(t().ont.notUnpacked(name))
    }
    left -= Buffer.byteLength(content)
    files.set(name, content)
  }
  return files
}

/**
 * The diary day of an ONT timestamp. Timestamps are wall-clock (Dart's toIso8601String, read without time zone
 * conversion). An entry logged before the "day starts at" boundary belongs to the day before; a timestamp at exactly
 * midnight is a day label (added from the calendar or imported) and stays on its date, as in ONT's DayBoundaryCalc.
 */
export function ontDay(timestamp: string, dayStartMinutes: number) {
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?/.exec(timestamp.trim())
  if (!match) throw new OntFormatError(t().ont.notADate(timestamp))
  const [, date, hours = '0', minutes = '0', seconds = '0', fraction = '0'] = match
  if (!isDate(date)) throw new OntFormatError(t().ont.notADate(timestamp)) // (2026-02-30: no day of any calendar)
  const minuteOfDay = Number(hours) * 60 + Number(minutes)
  const midnight = minuteOfDay === 0 && Number(seconds) === 0 && Number(fraction) === 0
  if (midnight || minuteOfDay >= dayStartMinutes) return date
  const previous = new Date(`${date}T00:00:00Z`)
  previous.setUTCDate(previous.getUTCDate() - 1)
  return previous.toISOString().slice(0, 10)
}

const num = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.trim() === '') return null
  const parsed = Number(value.trim().replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null)

/** No amount, serving or energy: refused here, so by the dry run too, not only by the tables once the import runs. */
const isBelow0 = (value: number | null) => value !== null && value < 0

/** ONT's per-100 nutriments in our eight label nutrients. Sodium (mg, or g on old OFF rows) becomes salt (g × 2.5). */
function per100Of(meal: Record<string, unknown>): Nutrients {
  const n = (meal.nutriments ?? {}) as Record<string, unknown>
  const sodium = num(n.sodium100)
  // OFF rows from before ONT's dataVersion 1 hold the minerals in grams as OFF sends them; all others in mg.
  const sodiumInGrams = meal.source === 'off' && (num(meal.dataVersion) ?? 0) < 1
  return {
    kcal: num(n.energyKcal100),
    protein: num(n.proteins100),
    carbs: num(n.carbohydrates100),
    sugar: num(n.sugars100),
    fat: num(n.fat100),
    saturatedFat: num(n.saturatedFat100),
    fibre: num(n.fiber100),
    salt: sodium === null ? null : (sodiumInGrams ? sodium : sodium / 1000) * 2.5,
  }
}

function scaled(per100: Nutrients, amount: number): Nutrients {
  return Object.fromEntries(Object.entries(per100).map(([key, value]) => [key, value === null ? null : (value * amount) / 100])) as Nutrients
}

const derivedKey = (fields: unknown[]) =>
  'derived:' +
  createHash('sha1')
    .update(JSON.stringify(fields.map((f) => (typeof f === 'string' ? f.trim() : (f ?? '')))))
    .digest('hex')
    .slice(0, 16)

/** g or ml: ONT's logged unit, else the unit of the food's size. */
function unitOf(loggedUnit: string, meal: Record<string, unknown>): Unit {
  if (loggedUnit === 'ml' || loggedUnit === 'fl.oz') return 'ml'
  if (loggedUnit === 'g' || loggedUnit === 'oz') return 'g'
  return meal.mealUnit === 'ml' || meal.servingUnit === 'ml' ? 'ml' : 'g'
}

function toIntake(raw: Record<string, unknown>, dayStartMinutes: number): OntIntake {
  const meal = (raw.meal ?? {}) as Record<string, unknown>
  const loggedUnit = String(raw.unit ?? 'g')
  const amount = num(raw.amount)
  const type = meals[String(raw.type)]
  const dateTime = text(raw.dateTime)
  if (amount === null || !type || !dateTime) throw new OntFormatError(t().ont.intakeLacks)
  const per100 = per100Of(meal)
  const servingAmount = num(meal.servingQuantity)
  const servings = loggedUnit.startsWith('serving') && servingAmount ? amount / servingAmount : null
  const source = String(meal.source ?? 'unknown')
  const code = text(meal.code)
  const date = ontDay(dateTime, dayStartMinutes)
  const name = text(meal.name) ?? (source === 'custom' ? t().ont.quickAdd : t().ont.unnamedFood)
  // (A serving counts only for the foods that become yours: of the others it is no portion.)
  const servingBelow0 = (source === 'custom' || source === 'recipe') && isBelow0(servingAmount)
  if (isBelow0(amount) || isBelow0(per100.kcal) || servingBelow0) throw new OntFormatError(t().ont.intakeBelow0(name, date))
  return {
    key: text(raw.id) ?? derivedKey([dateTime, raw.type, amount, loggedUnit, source, code, meal.name, meal.brands]),
    date,
    meal: type,
    name,
    brand: text(meal.brands),
    code,
    source,
    amount,
    unit: unitOf(loggedUnit, meal),
    servingAmount,
    servings,
    per100,
    nutrients: scaled(per100, amount),
    quickAdd: source === 'custom' && meal.mealUnit === 'gml' && String(meal.mealQuantity) === '100' && servingAmount === null && amount === 100,
  }
}

function toActivity(raw: Record<string, unknown>, dayStartMinutes: number): OntActivity {
  const activity = (raw.physicalActivityDBO ?? {}) as Record<string, unknown>
  const date = text(raw.date)
  const minutes = num(raw.duration)
  const kcal = num(raw.userKcal) ?? num(raw.burnedKcal)
  if (!date || minutes === null || kcal === null) throw new OntFormatError(t().ont.activityLacks)
  const code = text(activity.code) ?? ''
  return {
    key: text(raw.id) ?? derivedKey([date, code, activity.specificActivity, minutes, kcal]),
    date: ontDay(date, dayStartMinutes),
    code,
    name: text(activity.specificActivity) ?? '',
    description: text(activity.description) ?? '',
    mets: num(activity.mets) ?? 0,
    type: String(activity.type ?? ''),
    minutes,
    kcal,
  }
}

function toRecipe(raw: Record<string, unknown>): OntRecipe {
  const name = text(raw.name) ?? 'Recipe'
  const totalWeightG = num(raw.totalWeightG) ?? 0
  const servings = num(raw.servingsCount)
  const per100 = per100Of({ nutriments: raw.aggregatedNutrimentsPer100, source: 'recipe' })
  if ([totalWeightG, servings, per100.kcal].some(isBelow0)) throw new OntFormatError(t().ont.recipeBelow0(name))
  return { key: String(raw.id), name, totalWeightG, servings, per100 }
}

/** Minimal CSV as ONT writes it (comma, double quotes doubled, \n); header names lower-cased. */
export function parseCsv(content: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const text = withoutNul(content.replace(/^\uFEFF/, ''))
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  const [header = [], ...data] = rows.filter((r) => r.some((value) => value !== ''))
  const keys = header.map((h) => h.trim().toLowerCase())
  return data.map((values) => Object.fromEntries(keys.map((key, i) => [key, values[i] ?? ''])))
}

// The CSV rows rebuilt into the JSON shapes, so one mapping serves both.
const csvNutriments = {
  energyKcal100: 'kcal_per_100g',
  carbohydrates100: 'carbs_per_100g',
  fat100: 'fat_per_100g',
  proteins100: 'protein_per_100g',
  sugars100: 'sugars_per_100g',
  saturatedFat100: 'saturated_fat_per_100g',
  fiber100: 'fiber_per_100g',
  sodium100: 'sodium_per_100g',
}

function intakeFromCsv(row: Record<string, string>) {
  return {
    id: row.id,
    dateTime: row.date_time,
    type: row.type,
    amount: row.amount,
    unit: row.unit,
    meal: {
      code: row.meal_code,
      name: row.meal_name,
      brands: row.meal_brands,
      source: row.meal_source || 'unknown',
      mealQuantity: row.meal_quantity,
      mealUnit: row.meal_unit,
      servingQuantity: num(row.meal_serving_quantity),
      servingUnit: row.meal_serving_unit,
      nutriments: Object.fromEntries(Object.entries(csvNutriments).map(([key, column]) => [key, row[column]])),
      dataVersion: row.meal_data_version,
    },
  }
}

function activityFromCsv(row: Record<string, string>) {
  return {
    id: row.id,
    date: row.date,
    duration: row.duration,
    burnedKcal: row.burned_kcal,
    userKcal: row.user_kcal,
    physicalActivityDBO: {
      code: row.activity_code,
      specificActivity: row.specific_activity,
      description: row.description,
      mets: row.mets,
      type: row.type,
    },
  }
}

function trackedDayFromCsv(row: Record<string, string>) {
  return {
    day: row.day,
    calorieGoal: row.calorie_goal,
    proteinGoal: row.protein_goal,
    carbsGoal: row.carbs_goal,
    fatGoal: row.fat_goal,
  }
}

/** Text without NULs: neither database stores one, and an odd character in a food's name shouldn't refuse the export. */
const withoutNul = (text: string) => text.replaceAll('\0', '')

function parseJson(name: string, content: string) {
  try {
    return JSON.parse(content, (_key, value) => (typeof value === 'string' ? withoutNul(value) : value))
  } catch {
    throw new OntFormatError(t().ont.notJson(name))
  }
}

function jsonArray(files: Map<string, string>, name: string, required: boolean): Record<string, unknown>[] {
  const content = files.get(name)
  if (content === undefined) {
    if (required) throw new OntFormatError(t().ont.missingFile(name))
    return []
  }
  const parsed = parseJson(name, content)
  if (!Array.isArray(parsed)) throw new OntFormatError(t().ont.notAList(name))
  if (!parsed.every((row) => typeof row === 'object' && row !== null)) throw new OntFormatError(t().ont.notFields(name))
  return parsed
}

/** Parses the files of an ONT export zip (JSON or CSV bundle). */
export function parseOntExport(files: Map<string, string>): OntExport {
  const format = files.has('user_intake.json') ? 'json' : files.has('user_intake.csv') ? 'csv' : null
  if (!format) throw new OntFormatError(t().ont.notOnt)

  let dayStartMinutes = 0
  if (format === 'json' && files.has('tracked_day_boundary.json')) {
    const boundary = parseJson('tracked_day_boundary.json', files.get('tracked_day_boundary.json')!)
    if (boundary?.version === 1) dayStartMinutes = num(boundary.dayStartOffsetMinutes) ?? 0
  } else if (format === 'csv' && files.has('tracked_day_boundary.csv')) {
    dayStartMinutes = num(parseCsv(files.get('tracked_day_boundary.csv')!)[0]?.day_start_offset_minutes) ?? 0
  }
  if (dayStartMinutes < 0 || dayStartMinutes > 1439) throw new OntFormatError(t().ont.dayBoundary)

  const csv = (name: string) => (files.has(name) ? parseCsv(files.get(name)!) : [])
  const rawIntakes = format === 'json' ? jsonArray(files, 'user_intake.json', true) : csv('user_intake.csv').map(intakeFromCsv)
  const rawActivities = format === 'json' ? jsonArray(files, 'user_activity.json', false) : csv('user_activity.csv').map(activityFromCsv)
  const rawDays = format === 'json' ? jsonArray(files, 'user_tracked_day.json', false) : csv('user_tracked_day.csv').map(trackedDayFromCsv)

  // As in ONT's import: of several rows with one id, the first intake and the last activity win.
  const intakes = new Map<string, OntIntake>()
  for (const raw of rawIntakes) {
    const intake = toIntake(raw as Record<string, unknown>, dayStartMinutes)
    if (!intakes.has(intake.key)) intakes.set(intake.key, intake)
  }
  const activities = new Map<string, OntActivity>()
  for (const raw of rawActivities) {
    const activity = toActivity(raw as Record<string, unknown>, dayStartMinutes)
    activities.set(activity.key, activity)
  }
  // Weights are keyed by day in ONT; with several on one date the last one counts.
  const weights = new Map<string, number>()
  for (const raw of jsonArray(files, 'weight_log.json', false)) {
    const kg = num(raw.weightKg)
    const date = text(raw.date)
    if (kg !== null && date && kg >= 20 && kg <= 400) weights.set(ontDay(date, 0), kg)
  }
  const goals = files.get('goal_settings.json')

  return {
    format,
    dayStartMinutes,
    intakes: [...intakes.values()].sort((a, b) => a.date.localeCompare(b.date)),
    weights: [...weights].map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date)),
    activities: [...activities.values()].sort((a, b) => a.date.localeCompare(b.date)),
    recipes: jsonArray(files, 'user_recipes.json', false).map(toRecipe),
    trackedDays: rawDays
      .map((raw) => ({
        date: ontDay(String(raw.day), 0),
        calorieGoal: num(raw.calorieGoal) ?? 0,
        proteinGoal: num(raw.proteinGoal),
        carbsGoal: num(raw.carbsGoal),
        fatGoal: num(raw.fatGoal),
      }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    goalSettings: goals === undefined ? null : parseJson('goal_settings.json', goals),
  }
}
