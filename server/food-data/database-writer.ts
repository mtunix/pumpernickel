// Making a foods.db (database.ts says what it is and reads it) on any SQLite connection: its layout, and what fills it.
// The import does it in a file of its own (database-file.ts); an app without a server from packs (pack.ts).
import { barcodeKey, type FoodsDatabase } from './database.ts'
import type { RefFood, RefSource } from '../../shared/food-data/item.ts'
import { searchText } from '../../shared/food-data/normalize.ts'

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
  -- Trigram index: finds any part of a word ("brot" in "vollkornbrot").
  CREATE VIRTUAL TABLE ref_foods_fts USING fts5(
    search_name, content = 'ref_foods', content_rowid = 'id', tokenize = 'trigram remove_diacritics 1'
  );
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

/** The other indexes: made once the foods are in, which takes less time than keeping them up with each food. */
const indexes = `
  CREATE INDEX ref_foods_barcode ON ref_foods (barcode);
  CREATE INDEX ref_foods_name ON ref_foods (source, search_name);
`

export const columns = [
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

/** Makes the tables of a foods.db in the empty database db, to be filled: add the foods, then finish. */
export function createFoods(db: FoodsDatabase) {
  // A fresh file that is thrown away on failure: no journal needed.
  db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA cache_size = -32000')
  db.exec(schema)
  const insert = db.prepare(`INSERT OR IGNORE INTO ref_foods (${columns}) VALUES (${columns.replace(/\w+/g, '?')})`)
  let inTransaction = false

  /** Ends the transaction of the foods added so far. */
  function commit() {
    if (inTransaction) db.exec('COMMIT')
    inTransaction = false
  }

  return {
    commit,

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

    count(source: RefSource) {
      return Number(db.prepare('SELECT count(*) AS n FROM ref_foods WHERE source = ?').get(source)!.n)
    },

    /** Builds the indexes and stores the meta data. */
    finish(meta: Record<string, string>) {
      commit()
      // The search index first: with an index on search_name there, SQLite reads the names through it, out of the rows'
      // order, and FTS5 then writes a piece for every few names (3 times as long). Its pieces are merged once, at the end.
      db.exec("INSERT INTO ref_foods_fts (ref_foods_fts, rank) VALUES ('automerge', 0), ('crisismerge', 2000)")
      db.exec("INSERT INTO ref_foods_fts (ref_foods_fts) VALUES ('rebuild')")
      db.exec("INSERT INTO ref_foods_fts (ref_foods_fts) VALUES ('optimize')")
      db.exec(indexes)
      const insertMeta = db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)')
      for (const [key, value] of Object.entries({ ...meta, schema_version: schemaVersion })) insertMeta.run(key, value)
      db.exec('ANALYZE')
    },
  }
}
