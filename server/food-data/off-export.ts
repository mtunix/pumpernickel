// Reading the export of Open Food Facts for the import (import.ts); what a product of it becomes is off.ts's.
import type { Readable } from 'node:stream'
import { createGunzip } from 'node:zlib'
import type { FoodCountry } from './countries.ts'
import { offToRef } from './off.ts'
import type { RefFood } from '../../shared/food-data/item.ts'

/** The full Open Food Facts export (ODbL), tab-separated and gzipped, rebuilt daily. */
export const offDownloadUrl = 'https://static.openfoodfacts.org/data/en.openfoodfacts.org.products.csv.gz'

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
  for await (const { food } of readOffProducts(input, [country], stats, allowTruncated)) yield food
}

/**
 * readOffCsv for several countries in one pass: a product sold in more than one comes once for each, named in that
 * country's languages (stats counts it as often).
 */
export async function* readOffProducts(
  input: Readable,
  countries: readonly FoodCountry[],
  stats: OffStats = emptyOffStats(),
  allowTruncated = false,
): AsyncGenerator<{ country: FoodCountry; food: RefFood }> {
  const gunzip = createGunzip()
  input.on('error', (error) => gunzip.destroy(error))
  const lines = input.pipe(gunzip).setEncoding('utf8')
  input.on('data', (chunk: Buffer) => (stats.bytes += chunk.length)) // compressed bytes, for progress logs
  const anyTag = new RegExp(countries.map(({ tag }) => tag).join('|')) // (one look at a line, however many countries)
  let index: Record<string, number> | null = null
  let columnCount = 0
  let rest = ''

  function* parse(line: string) {
    if (!index) {
      const header = line.split('\t')
      index = Object.fromEntries(csvColumns.map((column) => [column, header.indexOf(column)]))
      const missing = csvColumns.filter((column) => index![column] < 0)
      if (missing.length) throw new Error(`OFF export lacks the columns ${missing.join(', ')}`)
      columnCount = header.length
      return
    }
    stats.lines++
    if (!anyTag.test(line)) return // cheap test before splitting the 200 columns
    const fields = line.split('\t')
    if (fields.length !== columnCount) {
      stats.malformed++
      return
    }
    const tags = new Set(fields[index.countries_tags].split(',')) // the tag itself, not one containing it
    const soldIn = countries.filter(({ tag }) => tags.has(tag))
    if (!soldIn.length) return
    stats.inCountry += soldIn.length
    const product = Object.fromEntries(csvColumns.map((column) => [column, fields[index![column]]]))
    const names = product.countries_en.split(',').filter(Boolean)
    for (const country of soldIn) {
      const food = offToRef(product, names, country.languages)
      if (!food || food.nutrients.kcal === null) continue
      stats.kept++
      yield { country, food }
    }
  }

  try {
    for await (const chunk of lines) {
      const parts = (rest + chunk).split('\n')
      rest = parts.pop()!
      for (const line of parts) yield* parse(line)
    }
  } catch (error) {
    if (!allowTruncated || (error as { code?: string }).code !== 'Z_BUF_ERROR') throw error
    stats.truncated = true
    rest = '' // the last line is incomplete
  }
  if (rest) yield* parse(rest)
}
