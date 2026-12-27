import type { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import type { FoodCountry } from './countries.ts'
import { round, type RefFood, type Unit } from '../../shared/food-data/item.ts'

/** The full Open Food Facts export (ODbL), tab-separated and gzipped, rebuilt daily. */
export const offDownloadUrl = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz'

function text(value: unknown) {
  const string = Array.isArray(value) ? value.join(', ') : String(value ?? '')
  return string.trim() || null
}

function number(value: unknown) {
  if (value === undefined || value === null || value === '') return null
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'))
  return Number.isFinite(parsed) ? parsed : null
}

/** A nutrient in g per 100: kept when it is plausible (0–100). */
function grams(value: unknown) {
  const parsed = number(value)
  return parsed !== null && parsed >= 0 && parsed <= 100 ? round(parsed) : null
}

function amount(value: unknown, max: number) {
  const parsed = number(value)
  return parsed !== null && parsed > 0 && parsed <= max ? round(parsed) : null
}

/**
 * "500 g" → g, "1,5 l", "250ml" or "1 Liter" → ml; null when the text names no unit. A unit ends where no letter
 * follows, of any alphabet (\b knows only a–z: the l of "1 Löffel" would be litres).
 */
export function unitOf(value: unknown): Unit | null {
  const match = String(value ?? '')
    .toLowerCase()
    .match(/(?:^|[\d\s(])(kg|mg|g|ml|cl|dl|l|litern?|liters|litres?)(?![\p{L}\p{N}])/u)
  return match ? (match[1].endsWith('g') ? 'g' : 'ml') : null
}

/** "en:czech-republic" → "Czech Republic"; tags in other languages are left out. */
export function countryName(tag: string) {
  if (!tag.startsWith('en:')) return null
  return tag
    .slice(3)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** The first of these fields that has text. */
function firstText(product: Record<string, unknown>, fields: string[]) {
  for (const field of fields) {
    const value = text(product[field])
    if (value) return value
  }
  return null
}

/**
 * An Open Food Facts product (a CSV row or an API product, same field names) as a reference food.
 * The name prefers the food country's languages (product_name_fr, … as the API offers them, in the order of
 * `languages`); the CSV only has product_name, the name in the product's main language, which for products sold
 * in a country is mostly its language.
 * Returns null without a usable barcode; kcal is null when the product has no energy value.
 */
export function offToRef(product: Record<string, unknown>, countries: string[], languages: string[] = []): RefFood | null {
  const code = String(product.code ?? '').trim()
  if (!/^\d{4,14}$/.test(code)) return null
  const kj = number(product['energy-kj_100g']) ?? number(product['energy_100g'])
  const energy = number(product['energy-kcal_100g']) ?? (kj === null ? null : kj / 4.184)
  const kcal = energy !== null && energy >= 0 && energy <= 1000 ? round(energy, 1) : null
  const brand = Array.isArray(product.brands) ? text(product.brands[0]) : text(String(product.brands ?? '').split(',')[0])
  const quantity = text(product.quantity)
  const salt = grams(product.salt_100g)
  const sodium = grams(product.sodium_100g)
  const alcoholVolume = number(product.alcohol_100g) // % vol
  const nutriscore = String(product.nutriscore_grade ?? '')
  return {
    source: 'off',
    refId: code,
    name:
      firstText(product, [
        ...languages.map((lang) => `product_name_${lang}`),
        'product_name',
        ...languages.map((lang) => `generic_name_${lang}`),
        'generic_name',
        'abbreviated_product_name',
      ]) ??
      brand ??
      code,
    brand,
    unit: unitOf(quantity) ?? unitOf(product.product_quantity_unit) ?? unitOf(product.serving_size) ?? 'g',
    nutrients: {
      kcal,
      protein: grams(product.proteins_100g),
      carbs: grams(product.carbohydrates_100g),
      sugar: grams(product.sugars_100g),
      fat: grams(product.fat_100g),
      saturatedFat: grams(product['saturated-fat_100g']),
      fibre: grams(product.fiber_100g),
      salt: salt ?? (sodium === null ? null : round(sodium * 2.5)),
    },
    alcohol: alcoholVolume && alcoholVolume > 0 && alcoholVolume <= 100 ? round(alcoholVolume * 0.789) : null,
    quantity,
    packageAmount: amount(product.product_quantity, 20000),
    servingName: text(product.serving_size),
    servingAmount: amount(product.serving_quantity, 5000),
    popularity: number(product.unique_scans_n),
    countries,
    nutriscore: /^[a-e]$/.test(nutriscore) ? nutriscore : null,
  }
}

const csvColumns = [
  'code',
  'product_name',
  'generic_name',
  'abbreviated_product_name',
  'brands',
  'quantity',
  'product_quantity',
  'serving_size',
  'serving_quantity',
  'countries_tags',
  'countries_en',
  'nutriscore_grade',
  'unique_scans_n',
  'energy-kcal_100g',
  'energy-kj_100g',
  'energy_100g',
  'proteins_100g',
  'carbohydrates_100g',
  'sugars_100g',
  'fat_100g',
  'saturated-fat_100g',
  'fiber_100g',
  'salt_100g',
  'sodium_100g',
  'alcohol_100g',
]

// inCountry: products sold in the food country (with or without kcal)
export type OffStats = { bytes: number; lines: number; inCountry: number; kept: number; malformed: number; truncated: boolean }

export const emptyOffStats = (): OffStats => ({ bytes: 0, lines: 0, inCountry: 0, kept: 0, malformed: 0, truncated: false })

/**
 * Streams the gzipped OFF export and yields the products sold in the country that have an energy value.
 * Never holds more than a chunk in memory. allowTruncated (development only) accepts a file that was cut off,
 * e.g. the first few hundred MB of the export, and drops its incomplete last line.
 */
export async function* readOffCsv(input: Readable, country: FoodCountry, stats: OffStats = emptyOffStats(), allowTruncated = false): AsyncGenerator<RefFood> {
  const gunzip = createGunzip()
  input.on('error', (error) => gunzip.destroy(error))
  const lines = input.pipe(gunzip).setEncoding('utf8')
  input.on('data', (chunk: Buffer) => (stats.bytes += chunk.length)) // compressed bytes, for progress logs
  let index: Record<string, number> | null = null
  let columnCount = 0
  let rest = ''

  function parse(line: string) {
    if (!index) {
      const header = line.split('\t')
      index = Object.fromEntries(csvColumns.map((column) => [column, header.indexOf(column)]))
      const missing = csvColumns.filter((column) => index![column] < 0)
      if (missing.length) throw new Error(`OFF export lacks the columns ${missing.join(', ')}`)
      columnCount = header.length
      return null
    }
    stats.lines++
    if (!line.includes(country.tag)) return null // cheap test before splitting the 200 columns
    const fields = line.split('\t')
    if (fields.length !== columnCount) {
      stats.malformed++
      return null
    }
    if (!fields[index.countries_tags].split(',').includes(country.tag)) return null // the tag itself, not one containing it
    stats.inCountry++
    const product = Object.fromEntries(csvColumns.map((column) => [column, fields[index![column]]]))
    const food = offToRef(product, product.countries_en.split(',').filter(Boolean), country.languages)
    if (!food || food.nutrients.kcal === null) return null
    stats.kept++
    return food
  }

  try {
    for await (const chunk of lines) {
      const parts = (rest + chunk).split('\n')
      rest = parts.pop()!
      for (const line of parts) {
        const food = parse(line)
        if (food) yield food
      }
    }
  } catch (error) {
    if (!allowTruncated || (error as { code?: string }).code !== 'Z_BUF_ERROR') throw error
    stats.truncated = true
    rest = '' // the last line is incomplete
  }
  const food = rest ? parse(rest) : null
  if (food) yield food
}
