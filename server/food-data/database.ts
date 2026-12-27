import { existsSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { defaultFoodCountry } from './countries.ts'
import { itemFromRef, type FoodItem, type RefFood, type RefSource } from '../../shared/food-data/item.ts'
import { englishForms, searchText } from '../../shared/food-data/normalize.ts'

// foods.db holds only reference data for one food country (OFF products sold there, plus the generic foods: BLS for
// Germany, USDA for the English-speaking countries; meta key "country"). It is rebuilt by import.ts and can be
// deleted any time.
// The portions column came later without a new schema version: it is only added, so files without it are read
// (no portions) and kept (copySource) as before.
export const schemaVersion = '1'

const schema = `
  CREATE TABLE ref_foods (
    id INTEGER PRIMARY KEY,
    source TEXT NOT NULL, -- 'bls' | 'usda' | 'off'
    ref_id TEXT NOT NULL, -- BLS code, FDC id or OFF barcode as given
    name TEXT NOT NULL,
    brand TEXT,
    search_name TEXT NOT NULL, -- name and brand folded for search, see normalize.ts
    barcode TEXT, -- OFF barcode without leading zeros, for lookups
    unit TEXT NOT NULL, -- 'g' | 'ml': what the nutrients and portion amounts refer to
    kcal REAL,
    protein REAL,
    carbs REAL,
    sugar REAL,
    fat REAL,
    saturated_fat REAL,
    fibre REAL,
    salt REAL,
    alcohol REAL, -- only for the kcal check
    quantity TEXT,
    package_amount REAL,
    serving_name TEXT,
    serving_amount REAL,
    portions TEXT, -- JSON array of { name, amount } (USDA household measures), else NULL
    popularity INTEGER,
    countries TEXT NOT NULL, -- JSON array of English country names
    nutriscore TEXT
  );
  CREATE UNIQUE INDEX ref_foods_ref ON ref_foods (source, ref_id);
  CREATE INDEX ref_foods_barcode ON ref_foods (barcode);
  CREATE INDEX ref_foods_name ON ref_foods (source, search_name);
  -- Trigram index: finds any part of a word ("brot" in "vollkornbrot").
  CREATE VIRTUAL TABLE ref_foods_fts USING fts5(
    search_name, content = 'ref_foods', content_rowid = 'id', tokenize = 'trigram remove_diacritics 1'
  );
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

const columns = [
  'source',
  'ref_id',
  'name',
  'brand',
  'search_name',
  'barcode',
  'unit',
  'kcal',
  'protein',
  'carbs',
  'sugar',
  'fat',
  'saturated_fat',
  'fibre',
  'salt',
  'alcohol',
  'quantity',
  'package_amount',
  'serving_name',
  'serving_amount',
  'portions',
  'popularity',
  'countries',
  'nutriscore',
].join(', ')

export function barcodeKey(code: string) {
  return code.replace(/^0+/, '')
}

/** Writes a new foods.db at path (replacing whatever is there). */
export function createFoodsWriter(path: string) {
  rmSync(path, { force: true })
  const db = new DatabaseSync(path)
  // A fresh file that is thrown away on failure: no journal needed.
  db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -32000')
  db.exec(schema)
  const insert = db.prepare(`INSERT OR IGNORE INTO ref_foods (${columns}) VALUES (${columns.replace(/\w+/g, '?')})`)
  let inTransaction = false

  return {
    /** Adds a food; false when the source already has one with this id. */
    add(food: RefFood) {
      if (!inTransaction) db.exec('BEGIN')
      inTransaction = true
      const n = food.nutrients
      const { changes } = insert.run(
        food.source,
        food.refId,
        food.name,
        food.brand,
        food.brand ? `${searchText(food.name)} ${searchText(food.brand)}` : searchText(food.name),
        food.source === 'off' ? barcodeKey(food.refId) : null,
        food.unit,
        n.kcal,
        n.protein,
        n.carbs,
        n.sugar,
        n.fat,
        n.saturatedFat,
        n.fibre,
        n.salt,
        food.alcohol,
        food.quantity,
        food.packageAmount,
        food.servingName,
        food.servingAmount,
        food.portions?.length ? JSON.stringify(food.portions) : null,
        food.popularity,
        JSON.stringify(food.countries),
        food.nutriscore,
      )
      return changes > 0
    },

    /** Copies one source's foods from an existing foods.db of the same country (to re-import only the other source). */
    copySource(oldPath: string, source: RefSource, country: string) {
      if (inTransaction) db.exec('COMMIT')
      inTransaction = false
      if (!existsSync(oldPath)) throw new Error(`No ${oldPath} to keep the ${source} data from`)
      db.prepare('ATTACH DATABASE ? AS old').run(oldPath)
      try {
        const version = db.prepare("SELECT value FROM old.meta WHERE key = 'schema_version'").get()?.value
        if (version !== schemaVersion) throw new Error(`${oldPath} has another layout; import ${source} again`)
        const oldCountry = db.prepare("SELECT value FROM old.meta WHERE key = 'country'").get()?.value ?? defaultFoodCountry
        if (oldCountry !== country) throw new Error(`${oldPath} is for ${oldCountry}, not ${country}; import ${source} again`)
        // the columns both files have (an older file has no portions)
        const old = new Set(
          db
            .prepare("SELECT name FROM pragma_table_info('ref_foods', 'old')")
            .all()
            .map((row) => row.name),
        )
        const shared = columns
          .split(', ')
          .filter((column) => old.has(column))
          .join(', ')
        db.prepare(`INSERT INTO ref_foods (${shared}) SELECT ${shared} FROM old.ref_foods WHERE source = ?`).run(source)
        return Object.fromEntries(
          db
            .prepare("SELECT key, value FROM old.meta WHERE key LIKE ? || '_%'")
            .all(source)
            .map((row) => [row.key, row.value]),
        ) as Record<string, string>
      } finally {
        db.exec('DETACH DATABASE old')
      }
    },

    count(source: RefSource) {
      return Number(db.prepare('SELECT count(*) AS n FROM ref_foods WHERE source = ?').get(source)!.n)
    },

    /** Builds the search index, stores the meta data and closes the file. */
    finish(meta: Record<string, string>) {
      if (inTransaction) db.exec('COMMIT')
      inTransaction = false
      db.exec("INSERT INTO ref_foods_fts (ref_foods_fts) VALUES ('rebuild')")
      db.exec("INSERT INTO ref_foods_fts (ref_foods_fts) VALUES ('optimize')")
      const insertMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
      for (const [key, value] of Object.entries({ ...meta, schema_version: schemaVersion })) insertMeta.run(key, value)
      db.exec('ANALYZE')
      db.close()
    },

    abort() {
      if (db.isOpen) db.close()
      rmSync(path, { force: true })
    },
  }
}

export type FoodsWriter = ReturnType<typeof createFoodsWriter>

export function readMeta(db: DatabaseSync) {
  const rows = db.prepare('SELECT key, value FROM meta').all()
  return Object.fromEntries(rows.map((row) => [row.key, String(row.value)])) as Record<string, string>
}

/** The country code foods.db was built for; files from before the food country was a setting are German. */
export const countryOfMeta = (meta: Record<string, string>) => meta.country ?? defaultFoodCountry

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
export function findById(db: DatabaseSync, id: string) {
  const [, source, refId] = id.match(/^(bls|usda|off):(.+)$/) ?? []
  if (!source) return null
  const row = db.prepare('SELECT * FROM ref_foods WHERE source = ? AND ref_id = ?').get(source, refId)
  return row ? rowToItem(row as Row) : null
}

export function findByBarcode(db: DatabaseSync, code: string) {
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
export function searchFoods(db: DatabaseSync, words: string[], source: RefSource, limit: number) {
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
