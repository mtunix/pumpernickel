// Food packs: the reference foods as files an app without a server downloads and makes its own foods.db from
// (database-writer.ts), as the import does from the sources themselves. One pack has one source's foods: the BLS, the
// USDA's, or the Open Food Facts products of one country. scripts/food-packs.ts makes them.
// A pack is lines of JSON, gzipped: what it is (PackAbout), a food a line (pack, below, without the empty ones at the
// end), and last how many there are, so one cut off is noticed. The search's folded names and the indexes aren't in
// it: the device makes them, which takes it seconds and saves most of the download.
import type { RefFood, RefSource } from '../../shared/food-data/item.ts'

/** The format of the packs this app makes and reads; another one is refused. */
export const packFormat = 1

export type PackAbout = {
  source: RefSource
  country?: string // the food country's code; the generic foods (BLS, USDA) are for no single one
  made: string // YYYY-MM-DD
  version: string // the download it was made from, with its date, as the import's meta has it
}

/** The manifest of the packs offered, foods.json beside them. */
export type FoodPacks = { format: number; made: string; packs: FoodPack[] }
export type FoodPack = PackAbout & { file: string; bytes: number; foods: number; sha256: string }

/** Whose data each source's pack is, in the pack itself: what its licence asks of a copy. */
export const packCredits: Record<RefSource, { credit: string; licence: string; changes: string }> = {
  bls: {
    credit:
      'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, https://blsdb.de',
    licence: 'CC BY 4.0, https://creativecommons.org/licenses/by/4.0/',
    changes: 'Changed: only energy, seven nutrients and alcohol are kept; traces count as 0; missing salt is sodium × 2.5.',
  },
  usda: {
    credit: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central, https://fdc.nal.usda.gov/',
    licence: 'CC0 1.0, https://creativecommons.org/publicdomain/zero/1.0/',
    changes: 'Changed: only energy, seven nutrients, alcohol and household portions are kept; carbohydrate is without fibre; salt is sodium × 2.5.',
  },
  off: {
    credit: 'Contains data from Open Food Facts, https://openfoodfacts.org, available under the Open Database License. © Open Food Facts contributors',
    licence:
      'This database is made available under the Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/; its contents under the Database Contents License 1.0, https://opendatacommons.org/licenses/dbcl/1-0/',
    changes: 'Changed: only the products of one country with an energy value, and of those only names, amounts, nutrients, Nutri-Score, countries and scans.',
  },
}

type Packed = string | number | null | string[] | RefFood['portions']

/** A food as its line has it, from its barcode or code on; those often empty stand last. */
const pack = (food: RefFood): Packed[] => [
  food.refId,
  food.name,
  food.brand,
  food.unit,
  food.nutrients.kcal,
  food.nutrients.protein,
  food.nutrients.carbs,
  food.nutrients.sugar,
  food.nutrients.fat,
  food.nutrients.saturatedFat,
  food.nutrients.fibre,
  food.nutrients.salt,
  food.countries,
  food.quantity,
  food.packageAmount,
  food.servingName,
  food.servingAmount,
  food.nutriscore,
  food.popularity,
  food.alcohol,
  food.portions?.length ? food.portions : null,
]

function unpack(source: RefSource, line: Packed[]): RefFood {
  const at = <T>(i: number) => (line[i] ?? null) as T
  const portions = at<NonNullable<RefFood['portions']> | null>(20)
  return {
    source,
    refId: at(0),
    name: at(1),
    brand: at(2),
    unit: at(3),
    nutrients: { kcal: at(4), protein: at(5), carbs: at(6), sugar: at(7), fat: at(8), saturatedFat: at(9), fibre: at(10), salt: at(11) },
    countries: at(12),
    quantity: at(13),
    packageAmount: at(14),
    servingName: at(15),
    servingAmount: at(16),
    nutriscore: at(17),
    popularity: at(18),
    alcohol: at(19),
    ...(portions && { portions }),
  }
}

/** The first line of a pack. */
export const packStart = (about: PackAbout) => `${JSON.stringify({ pack: packFormat, ...about, ...packCredits[about.source] })}\n`

/** A food's line. */
export function packFood(food: RefFood) {
  const line = pack(food)
  while (line.at(-1) === null) line.pop()
  return `${JSON.stringify(line)}\n`
}

/** The last line of a pack with that many foods. */
export const packEnd = (foods: number) => `${JSON.stringify({ foods })}\n`

async function* linesOf(text: AsyncIterable<string>) {
  let rest = ''
  for await (const piece of text) {
    const lines = (rest + piece).split('\n')
    rest = lines.pop()!
    yield* lines
  }
  if (rest) yield rest
}

/**
 * Reads a pack from its unzipped text, piece by piece: what it is at once, its foods as they are asked for. Throws on
 * anything but a pack of this format, and at its end on one that isn't whole; so only a foods.db filled to the end is
 * put into use.
 */
export async function readPack(text: AsyncIterable<string>): Promise<{ about: PackAbout; foods: AsyncGenerator<RefFood> }> {
  const lines = linesOf(text)
  const first = await lines.next()
  let start: Partial<PackAbout> & { pack?: number } = {}
  try {
    start = JSON.parse(first.value ?? '')
  } catch {
    // (an error page, say)
  }
  if (typeof start?.pack !== 'number') throw new Error('This is not a food pack.')
  if (start.pack !== packFormat) throw new Error(`The food pack has format ${start.pack}, this app reads ${packFormat}.`)
  const { source, country, made, version } = start as PackAbout
  async function* foods() {
    let count = 0
    for await (const line of lines) {
      const read = JSON.parse(line) as Packed[] | { foods: number }
      if (!Array.isArray(read)) {
        if (read.foods === count) return
        break
      }
      count++
      yield unpack(source, read)
    }
    throw new Error('The food pack is incomplete.')
  }
  return { about: { source, ...(country !== undefined && { country }), made, version }, foods: foods() }
}
