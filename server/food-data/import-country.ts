// The food country the import job builds foods.db for (import.ts), from its flag, training.db or the environment.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { countryOf, envFoodCountry, foodCountryKey } from './country.ts'
import { foodCountry } from './countries.ts'

/**
 * The code stored in training.db at db, else undefined (also when it has no settings table yet, as an older file).
 * SQL of its own, not the ORM's: the import job (another process) only reads the file, read-only, while the app may
 * be writing it; an ORM there would bring the tables up to date first (migrate), which is the app's to do. (A file
 * the app has not brought up to date since the settings were split has it in app_settings.)
 */
function storedCodeIn(db: DatabaseSync) {
  for (const table of ['instance_settings', 'app_settings']) {
    try {
      const row = db.prepare(`SELECT value FROM ${table} WHERE key = ?`).get(foodCountryKey)
      return row ? (JSON.parse(String(row.value)) as string) : undefined
    } catch (error) {
      // Anything else (a locked file, …) must not quietly import another country.
      if (!/no such table/.test((error as Error).message)) throw error
    }
  }
  return undefined
}

/**
 * The import job's country: --country, else the one stored in training.db (when the file is there), else
 * FOOD_COUNTRY, else Germany. An unknown --country or FOOD_COUNTRY throws. (The server starts the job with --country;
 * this is for running it by hand. With DATABASE_URL=postgres://… the stored country is not read: give --country.)
 */
export function importFoodCountry(options: { flag?: string; trainingDbPath: string; env?: string }) {
  const fallback = envFoodCountry(options.env) // checked even when not used, as the server does at start
  if (options.flag) return { country: foodCountry(options.flag), from: 'flag' as const }
  if (!existsSync(options.trainingDbPath)) return fallback
  const db = new DatabaseSync(options.trainingDbPath, { readOnly: true, timeout: 5000 }) // waits while the app writes
  try {
    return countryOf(storedCodeIn(db), fallback)
  } finally {
    db.close()
  }
}
