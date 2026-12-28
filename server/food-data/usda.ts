import type { Readable } from 'node:stream'
import { setTimeout } from 'node:timers/promises'
import { round, type Nutrients, type Portion, type RefFood } from '../../shared/food-data/item.ts'
import { openZipEntry, readZipEntries, type ZipEntry } from '../platform/zip.ts'
import { downloadTo } from './download.ts'

/**
 * USDA FoodData Central (public domain, CC0 1.0), the CSV downloads from https://fdc.nal.usda.gov/download-datasets:
 * SR Legacy (7,793 common foods, final release April 2018) and Foundation Foods (fewer foods, analysed anew, updated
 * twice a year). Each is a zip with one folder of CSV files.
 */
export const usdaDownloadUrls = [
  'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip',
  'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip',
]

// FDC nutrient ids (nutrient.csv). Energy: Foundation Foods often have only the Atwater values, so the specific
// factors come first, then the general ones, then "Energy" (all SR Legacy foods have that one).
const nutrientIds = {
  kcalSpecific: 2048, // Energy (Atwater Specific Factors), kcal
  kcalGeneral: 2047, // Energy (Atwater General Factors), kcal
  kcal: 1008, // Energy, kcal
  protein: 1003,
  carbs: 1005, // Carbohydrate, by difference: includes fibre, so fibre is taken off (available carbs, as on EU labels)
  sugar: 2000, // Sugars, Total (SR Legacy)
  sugarNlea: 1063, // Sugars, Total NLEA (Foundation Foods)
  fat: 1004,
  saturatedFat: 1258,
  fibre: 1079,
  sodium: 1093, // mg; salt = sodium × 2.5
  alcohol: 1018, // only for the kcal check
}
const wanted = new Set(Object.values(nutrientIds).map(String))

// Food categories (food_category.csv) that are rarely what a search for a plain food means: baby foods, fast food,
// meals and side dishes, Alaska Native foods, restaurant foods, branded foods, quality control materials.
const specialCategories = new Set(['3', '21', '22', '24', '25', '26', '27'])

// Measure units that are not household portions but yields (cooked/raw weights) or plain weights.
const skippedUnits = new Set(['paired cooked w', 'paired raw w', 'dripping w', 'orig ckd g', 'orig rw g'])

/** Fields of one CSV line ("" in a quoted field is a quote), or null when a quoted field goes on in the next line. */
export function csvFields(line: string): string[] | null {
  const fields: string[] = []
  let i = 0
  for (;;) {
    let value: string
    if (line.charCodeAt(i) === 34) {
      value = ''
      let from = i + 1
      for (;;) {
        const quote = line.indexOf('"', from)
        if (quote < 0) return null
        value += line.slice(from, quote)
        if (line.charCodeAt(quote + 1) !== 34) {
          i = quote + 1
          break
        }
        value += '"'
        from = quote + 2
      }
    } else {
      const comma = line.indexOf(',', i)
      const end = comma < 0 ? line.length : comma
      value = line.slice(i, end)
      i = end
    }
    fields.push(value)
    if (i >= line.length) return fields
    i++ // the comma
  }
}

/**
 * Streams the records of a CSV file as objects of the wanted columns (all text). Only a chunk and one record are in
 * memory at a time, so the 36 MB food_nutrient.csv costs next to nothing.
 */
async function* csvRecords<C extends string>(input: Readable, name: string, columns: readonly C[]) {
  let index: number[] | null = null
  let rest = ''
  let pending = ''
  function record(line: string) {
    if (line.endsWith('\r')) line = line.slice(0, -1)
    pending = pending ? `${pending}\n${line}` : line
    const fields = csvFields(pending)
    if (!fields) return null
    pending = ''
    if (!index) {
      const header = fields.map((field) => field.replace(/^\uFEFF/, ''))
      index = columns.map((column) => header.indexOf(column))
      const missing = columns.filter((_, i) => index![i] < 0)
      if (missing.length) throw new Error(`FoodData Central ${name} lacks the columns ${missing.join(', ')}`)
      return null
    }
    if (fields.length === 1 && !fields[0]) return null // an empty line
    return Object.fromEntries(columns.map((column, i) => [column, fields[index![i]] ?? ''])) as Record<C, string>
  }
  for await (const chunk of input.setEncoding('utf8')) {
    const lines = (rest + chunk).split('\n')
    rest = lines.pop()!
    for (const line of lines) {
      const found = record(line)
      if (found) yield found
    }
  }
  const last = rest ? record(rest) : null
  if (last) yield last
  if (pending) throw new Error(`FoodData Central ${name} ends inside a quoted field`)
}

type UsdaFood = {
  fdcId: string
  name: string
  foundation: boolean
  special: boolean // in one of the specialCategories
  values: Map<number, number>
  portions: (Portion & { weightOnly: boolean })[]
}

export type UsdaStats = { read: number; withoutEnergy: number; sameName: number }
export const emptyUsdaStats = (): UsdaStats => ({ read: 0, withoutEnergy: 0, sameName: 0 })

/** "Apples, raw, with skin (Includes foods for USDA's Food Distribution Program)" → without the note in parentheses. */
export function usdaName(description: string) {
  return description.replace(/\s*\(Includes foods for USDA's Food Distribution Program\)/i, '').trim()
}

/** "0.50" → "0.5", "1.0" → "1"; a missing count is 1. */
function count(amount: string) {
  const number = Number(amount)
  return amount.trim() && Number.isFinite(number) && number > 0 ? String(round(number, 3)) : '1'
}

/**
 * The English name of an FDC portion, as given: SR Legacy has the words in `modifier` ("1" + "cup, chopped"),
 * Foundation Foods a measure unit plus an optional modifier ("1" + "cup" + "slices" → "1 cup, slices"; "each" is
 * left out before a word: "1 medium"). null for the yields that are no household portions.
 */
export function usdaPortionName(row: { amount: string; unit: string | null; description: string; modifier: string }) {
  if (row.description.trim()) return row.description.trim() // FNDDS style: the whole text in portion_description
  const unit = row.unit && row.unit !== 'undetermined' ? row.unit : ''
  if (skippedUnits.has(unit)) return null
  const modifier = row.modifier.trim()
  if (!unit || (unit === 'each' && /^\p{L}/u.test(modifier))) return modifier ? `${count(row.amount)} ${modifier}` : null
  return `${count(row.amount)} ${unit}${modifier ? `, ${modifier}` : ''}`
}

/** One folder of a FoodData Central CSV download: its foods with the wanted nutrients and the portions. */
async function readDataset(path: string, entries: Map<string, ZipEntry>, folder: string) {
  const open = (file: string) => openZipEntry(path, entries.get(folder + file)!)
  const foundation = entries.has(`${folder}foundation_food.csv`)
  // The dataset's own list: food.csv of Foundation Foods also has its samples and older versions of the foods.
  const ids = new Set<string>()
  const list = foundation ? 'foundation_food.csv' : 'sr_legacy_food.csv'
  for await (const row of csvRecords(open(list), list, ['fdc_id'])) ids.add(row.fdc_id)

  const units = new Map<string, string>()
  if (entries.has(`${folder}measure_unit.csv`)) {
    for await (const row of csvRecords(open('measure_unit.csv'), 'measure_unit.csv', ['id', 'name'])) units.set(row.id, row.name)
  }

  const foods = new Map<string, UsdaFood>()
  for await (const row of csvRecords(open('food.csv'), 'food.csv', ['fdc_id', 'description', 'food_category_id'])) {
    if (!ids.has(row.fdc_id) || !row.description.trim()) continue
    const special = specialCategories.has(row.food_category_id)
    foods.set(row.fdc_id, { fdcId: row.fdc_id, name: usdaName(row.description), foundation, special, values: new Map(), portions: [] })
  }

  const nutrientColumns = ['fdc_id', 'nutrient_id', 'amount'] as const
  for await (const row of csvRecords(open('food_nutrient.csv'), 'food_nutrient.csv', nutrientColumns)) {
    if (!wanted.has(row.nutrient_id)) continue
    const amount = Number(row.amount)
    if (row.amount.trim() && Number.isFinite(amount)) foods.get(row.fdc_id)?.values.set(Number(row.nutrient_id), amount)
  }

  if (entries.has(`${folder}food_portion.csv`)) {
    const portionColumns = ['fdc_id', 'seq_num', 'amount', 'measure_unit_id', 'portion_description', 'modifier', 'gram_weight'] as const
    const rows: { food: UsdaFood; seq: number; portion: UsdaFood['portions'][number] }[] = []
    for await (const row of csvRecords(open('food_portion.csv'), 'food_portion.csv', portionColumns)) {
      const food = foods.get(row.fdc_id)
      const grams = Number(row.gram_weight)
      if (!food || !(grams > 0)) continue
      const unit = units.get(row.measure_unit_id) ?? null
      const name = usdaPortionName({ amount: row.amount, unit, description: row.portion_description, modifier: row.modifier })
      if (!name) continue
      // Plain weights ("1 oz", "1 lb") come after the household measures: the first portion is what a food is
      // logged with at first.
      const weightOnly = /^(oz|lb)$/.test(unit ?? '') || /^[\d.]+ (oz|lb)\b/.test(name)
      rows.push({ food, seq: Number(row.seq_num) || rows.length + 1e6, portion: { name, amount: round(grams), weightOnly } })
    }
    rows.sort((a, b) => a.seq - b.seq) // stable: Foundation Foods have no seq_num and keep the file's order
    for (const { food, portion } of rows) {
      if (!food.portions.some((p) => p.name === portion.name)) food.portions.push(portion)
    }
  }
  return [...foods.values()]
}

function toRef(food: UsdaFood): RefFood {
  const value = (id: number) => food.values.get(id) ?? null
  const rounded = (number: number | null) => (number === null ? null : round(number))
  const { kcalSpecific, kcalGeneral, kcal, carbs, fibre, sodium } = nutrientIds
  const energy = value(kcalSpecific) ?? value(kcalGeneral) ?? value(kcal)
  const fibreValue = value(fibre)
  const byDifference = value(carbs)
  const nutrients: Nutrients = {
    kcal: rounded(energy),
    protein: rounded(value(nutrientIds.protein)),
    carbs: byDifference === null ? null : round(Math.max(0, byDifference - (fibreValue ?? 0))),
    sugar: rounded(value(nutrientIds.sugar) ?? value(nutrientIds.sugarNlea)),
    fat: rounded(value(nutrientIds.fat)),
    saturatedFat: rounded(value(nutrientIds.saturatedFat)),
    fibre: rounded(fibreValue),
    salt: value(sodium) === null ? null : round((value(sodium)! * 2.5) / 1000),
  }
  const household = food.portions.filter((p) => !p.weightOnly)
  const portions = [...household, ...food.portions.filter((p) => p.weightOnly)]
  return {
    source: 'usda',
    refId: food.fdcId,
    name: food.name,
    brand: null,
    unit: 'g', // FDC gives everything per 100 g, drinks too
    nutrients,
    alcohol: rounded(value(nutrientIds.alcohol)),
    quantity: null,
    packageAmount: null,
    servingName: null,
    servingAmount: null,
    portions: portions.map(({ name, amount }) => ({ name, amount })),
    // No scans as for OFF: the search ranks ties by this instead. USDA lists household measures mostly for foods
    // that are eaten often ("Egg, whole, raw, fresh": 6, "Egg, whole, dried": 2); special categories come last.
    popularity: food.special ? 0 : 1 + household.length,
    countries: [],
    nutriscore: null,
  }
}

const known = (food: RefFood) => Object.values(food.nutrients).filter((value) => value !== null).length

/** A zip's files by name, and its folders with the tables of SR Legacy or Foundation Foods that are read here. */
async function usdaZip(path: string) {
  const entries = new Map((await readZipEntries(path)).map((entry) => [entry.name, entry]))
  const folders = [...entries.keys()]
    .filter((name) => /(^|\/)(foundation_food|sr_legacy_food)\.csv$/.test(name))
    .map((name) => name.replace(/[^/]*$/, ''))
    .filter((folder) => entries.has(`${folder}food.csv`) && entries.has(`${folder}food_nutrient.csv`))
  return { entries, folders }
}

/**
 * Downloads a zip of FoodData Central to the file path; returns its version. Its server has two files at the address of
 * the Foundation Foods and hands out either, one of them without food.csv and food_nutrient.csv (December 2026: every
 * other time), so a zip without them is asked for again. The last one is left as it is: readUsda says what it lacks.
 */
export async function downloadUsda(path: string, url: string) {
  for (let left = 12; ; left--) {
    const version = await downloadTo(path, url)
    if (left === 1 || (await usdaZip(path)).folders.length) return version
    await setTimeout(500)
  }
}

/**
 * Reads FoodData Central CSV downloads (zips; each may hold SR Legacy or Foundation Foods) and yields their foods
 * with energy. A name in both (96 foods, e.g. "Broccoli, raw") is kept once: the one with more nutrients known, on a
 * tie the Foundation food (analysed more recently). Everything is read before the first food is yielded; that is a
 * few MB for the ~8,200 foods.
 */
export async function* readUsda(paths: string[], stats: UsdaStats = emptyUsdaStats()): AsyncGenerator<RefFood> {
  const byName = new Map<string, RefFood & { foundation: boolean }>()
  for (const path of paths) {
    const { entries, folders } = await usdaZip(path)
    if (!folders.length) throw new Error(`${path} holds no FoodData Central SR Legacy or Foundation Foods CSV files`)
    for (const folder of folders) {
      for (const food of await readDataset(path, entries, folder)) {
        stats.read++
        const ref = { ...toRef(food), foundation: food.foundation }
        if (ref.nutrients.kcal === null) {
          stats.withoutEnergy++
          continue
        }
        const key = ref.name.toLowerCase()
        const other = byName.get(key)
        if (other) {
          stats.sameName++
          const better = known(ref) - known(other) || Number(ref.foundation) - Number(other.foundation)
          if (better <= 0) continue
        }
        byName.set(key, ref)
      }
    }
  }
  for (const { foundation: _, ...food } of byName.values()) yield food
}
