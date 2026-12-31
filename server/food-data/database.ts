import { defaultFoodCountry } from './countries.ts'
import { itemFromRef, type FoodItem, type RefFood, type RefSource } from '../../shared/food-data/item.ts'
import { englishForms } from '../../shared/food-data/normalize.ts'

// foods.db holds only reference data for one food country (OFF products sold there, plus the generic foods: BLS for
// Germany, USDA for the English-speaking countries; meta key "country"). It is rebuilt by import.ts and can be
// deleted any time. Reading it is here, making it in database-writer.ts.

/**
 * What reading and filling foods.db need of a SQLite connection: node:sqlite's DatabaseSync has it, and an adapter
 * gives it to a SQLite elsewhere. get and run take their parameters in the order of the ?; all takes an object, its
 * keys the names in the SQL without their $.
 */
export type FoodsDatabase = {
  exec(sql: string): void
  prepare(sql: string): {
    get(...params: FoodsValue[]): FoodsRow | undefined
    all(): FoodsRow[]
    all(named: Record<string, FoodsValue>): FoodsRow[]
    run(...params: FoodsValue[]): { changes: number | bigint }
  }
}
type FoodsValue = string | number | null
type FoodsRow = Record<string, unknown>

export function barcodeKey(code: string) {
  return code.replace(/^0+/, '')
}

export function readMeta(db: FoodsDatabase) {
  const rows = db.prepare('SELECT key, value FROM meta').all()
  return Object.fromEntries(rows.map((row) => [row.key, String(row.value)])) as Record<string, string>
}

/** What foods.db was built from: of each source the version (null: not used) and how many foods. */
export type FoodsInfo = { country: string; importedAt: string | null } & Record<RefSource, { version: string | null; rows: number }>

const infos = new WeakMap<FoodsDatabase, FoodsInfo>()

/** What foods.db says of itself (its meta table), read once per opened file. */
export function foodsInfo(db: FoodsDatabase): FoodsInfo {
  const known = infos.get(db)
  if (known) return known
  const meta = readMeta(db)
  const source = (name: RefSource) => ({ version: meta[`${name}_version`] ?? null, rows: Number(meta[`${name}_rows`] ?? 0) })
  const info = {
    country: meta.country ?? defaultFoodCountry, // files from before the food country was a setting are German
    importedAt: meta.imported_at ?? null,
    bls: source('bls'),
    usda: source('usda'),
    off: source('off'),
  }
  infos.set(db, info)
  return info
}

/** The meta entries of a source, as foodsInfo reads them, for who fills a foods.db. */
export const sourceMeta = (source: RefSource, version: string, rows: number): Record<string, string> => ({
  [`${source}_version`]: version,
  [`${source}_rows`]: String(rows),
})

type Row = Record<string, string | number | null>

function rowToItem(row: Row): FoodItem {
  const num = (key: string) => (row[key] === null ? null : Number(row[key]))
  return itemFromRef({
    source: row.source as RefFood['source'],
    refId: String(row.ref_id),
    name: String(row.name),
    brand: row.brand as string | null,
    unit: row.unit as RefFood['unit'],
    nutrients: {
      kcal: num('kcal'),
      protein: num('protein'),
      carbs: num('carbs'),
      sugar: num('sugar'),
      fat: num('fat'),
      saturatedFat: num('saturated_fat'),
      fibre: num('fibre'),
      salt: num('salt'),
    },
    alcohol: num('alcohol'),
    quantity: row.quantity as string | null,
    packageAmount: num('package_amount'),
    servingName: row.serving_name as string | null,
    servingAmount: num('serving_amount'),
    portions: row.portions ? JSON.parse(String(row.portions)) : [], // undefined in a file from before the column
    popularity: num('popularity'),
    countries: JSON.parse(String(row.countries)),
    nutriscore: row.nutriscore as string | null,
  })
}

// Reads take every column (*): a file from before the portions column has one fewer.

/** One food by its API id ("bls:<code>", "usda:<fdc id>" or "off:<barcode>"). */
export function findById(db: FoodsDatabase, id: string) {
  const [, source, refId] = id.match(/^(bls|usda|off):(.+)$/) ?? []
  if (!source) return null
  const row = db.prepare('SELECT * FROM ref_foods WHERE source = ? AND ref_id = ?').get(source, refId)
  return row ? rowToItem(row as Row) : null
}

export function findByBarcode(db: FoodsDatabase, code: string) {
  const row = db.prepare('SELECT * FROM ref_foods WHERE barcode = ? ORDER BY popularity DESC LIMIT 1').get(barcodeKey(code))
  return row ? rowToItem(row as Row) : null
}

/** SQL: text lower case with umlauts spelled out and spaces and hyphens removed (a rough fold of a raw name). */
function sqlFold(text: string) {
  const pairs = [
    ['ä', 'ae'],
    ['ö', 'oe'],
    ['ü', 'ue'],
    ['Ä', 'ae'],
    ['Ö', 'oe'],
    ['Ü', 'ue'],
    ['ß', 'ss'],
    [' ', ''],
    ['-', ''],
  ]
  return pairs.reduce((expr, [from, to]) => `replace(${expr}, '${from}', '${to}')`, `lower(${text})`)
}

// The name without its first "( … )": "Kräuterquark (aus Magerquark)" → "Kräuterquark ".
const outsideParens = `substr(f.name, 1, instr(f.name, '(') - 1) || ' ' || substr(f.name, instr(f.name, ')') + 1)`

/**
 * Foods of one source matching all query words, best matches first. Per word 0 = a whole word,
 * 2 = the start of a word, 4 = inside a word, plus 2 when the name has the word only in parentheses
 * ("Kräuterquark (aus Magerquark)" for "magerquark"); plus 0 when the name starts with the first word as a
 * whole word ("Milch fettarm", also "Hafer Flocken" for "haferflocken"), 1 when it starts with it as part of a
 * word ("Milchreis", "Joghurt-Dip"), else 2. Ties: OFF by popularity (scans); then shorter names first ("Apfel roh" before
 * "Apfel getrocknet"). Words of 3+ letters use the trigram index; shorter ones must start a word.
 */
export function searchFoods(db: FoodsDatabase, words: string[], source: RefSource, limit: number) {
  if (!words.length) return []
  // USDA names are English and often plural ("Apples, raw"): a word matches by the part its singular and plural share,
  // and either form counts as the whole word (shared/food-data/normalize.ts). Elsewhere the word is its only form.
  const english = source === 'usda' ? words.map(englishForms) : null
  if (english) words = english.map((word) => word.stem)
  const params: Record<string, string | number> = { source, limit, first: words[0] }
  /** SQL: the i-th word (any of its forms) is a whole word of `text`, which has spaces around it. */
  const wholeWord = (i: number, text: string) =>
    (english?.[i].forms ?? [words[i]])
      .map((form, k) => {
        params[`w${i}f${k}`] = form
        return `${text} LIKE ('% ' || $w${i}f${k} || ' %')`
      })
      .join(' OR ')
  const scores = words.map((word, i) => {
    params[`w${i}`] = word
    return `CASE WHEN ${wholeWord(i, `(' ' || f.search_name || ' ')`)} THEN 0
                 WHEN (' ' || f.search_name) LIKE ('% ' || $w${i} || '%') THEN 2 ELSE 4 END
            + CASE WHEN instr(f.name, '(') > 0 AND ${sqlFold('f.name')} LIKE ('%' || $w${i} || '%')
                        AND ${sqlFold(outsideParens)} NOT LIKE ('%' || $w${i} || '%') THEN 2 ELSE 0 END`
  })
  // The first word as the name's first word, or its first two words joined ("Hafer Flocken"); spaces removed,
  // "Hafer Flocken" starts with "haferflocken" too.
  // A hyphen in the name's first word makes it a compound ("Joghurt-Dip"): only the start of it.
  const start = `CASE WHEN (${wholeWord(0, `(' ' || substr(f.search_name || ' ', 1, instr(f.search_name || ' ', ' ')))`)}
                         OR (replace(substr(f.search_name, 1, length($first) + 1), ' ', '') = $first
                             AND substr(f.search_name, length($first) + 2, 1) IN ('', ' ')))
                        AND NOT (instr(f.name, '-') > 0 AND (instr(f.name, ' ') = 0 OR instr(f.name, '-') < instr(f.name, ' '))) THEN 0
                      WHEN replace(f.search_name, ' ', '') LIKE ($first || '%') THEN 1 ELSE 2 END`
  const score = `(${start}) + ${scores.join(' + ')}`
  const long = words.filter((word) => word.length >= 3)
  const shortFilters = words.flatMap((word, i) => (word.length < 3 ? [`(' ' || f.search_name) LIKE ('% ' || $w${i} || '%')`] : []))
  let from = 'ref_foods f'
  const where = ['f.source = $source', ...shortFilters]
  if (long.length) {
    from = 'ref_foods_fts JOIN ref_foods f ON f.id = ref_foods_fts.rowid'
    where.unshift('ref_foods_fts MATCH $match')
    params.match = long.map((word) => `"${word}"`).join(' ')
  } else if (source === 'off') {
    // Only short words: OFF is too big to scan, so its names must start with the first word (uses the index).
    where.push('f.search_name >= $first AND f.search_name < $firstEnd')
    params.firstEnd = words[0].slice(0, -1) + String.fromCodePoint(words[0].codePointAt(words[0].length - 1)! + 1)
  }
  const rows = db
    .prepare(
      `SELECT f.*, ${score} AS score
       FROM ${from} WHERE ${where.join(' AND ')}
       ORDER BY score, coalesce(f.popularity, 0) DESC, length(f.name), f.name
       LIMIT $limit`,
    )
    .all(params)
  return rows.map((row) => rowToItem(row as Row))
}
