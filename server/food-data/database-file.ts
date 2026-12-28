// The import's foods.db (import.ts): a new file, filled (database-writer.ts) and closed, or thrown away.
import { existsSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { defaultFoodCountry } from './countries.ts'
import { columns, createFoods, schemaVersion } from './database-writer.ts'
import type { RefSource } from '../../shared/food-data/item.ts'

/** Writes a new foods.db at path (replacing whatever is there). */
export function createFoodsWriter(path: string) {
  rmSync(path, { force: true })
  const db = new DatabaseSync(path)
  const foods = createFoods(db)

  return {
    add: foods.add,
    count: foods.count,

    /** Copies one source's foods from an existing foods.db of the same country (to re-import only the other source). */
    copySource(oldPath: string, source: RefSource, country: string) {
      foods.commit()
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

    /** Builds the search index, stores the meta data and closes the file. */
    finish(meta: Record<string, string>) {
      foods.finish(meta)
      db.close()
    },

    abort() {
      if (db.isOpen) db.close()
      rmSync(path, { force: true })
    },
  }
}

export type FoodsWriter = ReturnType<typeof createFoodsWriter>
