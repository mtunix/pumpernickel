// Making a foods.db (database.ts says what it is and reads it): its layout, and the writer the import (import.ts)
// fills it with.
import { existsSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { defaultFoodCountry } from './countries.ts'
import { barcodeKey } from './database.ts'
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
