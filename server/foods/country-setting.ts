// The food country, a setting of the instance (one food import for everyone): stored in training.db
// (instance_settings "food_country", the ISO code), else FOOD_COUNTRY from the environment, else Germany.
// GET/PUT /api/foods/country; the import job reads it too.
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { requestEm } from '../platform/request-em.ts'
import { requireAdmin } from '../auth/guards.ts'
import { getInstanceSetting, setInstanceSetting } from '../settings/settings.ts'
import { foodCountries, foodCountry, type FoodCountry } from './countries.ts'

export const foodCountryKey = 'food_country' as const

// Where the food country in force comes from: the app (stored), FOOD_COUNTRY (env), or neither (default: Germany).
export type CountryChoice = { country: FoodCountry; from: 'stored' | 'env' | 'default' }

/** FOOD_COUNTRY, the food country while none is stored. Throws for an unknown code, so a typo stops the start. */
export function envFoodCountry(env: string | undefined): CountryChoice {
  return env?.trim() ? { country: foodCountry(env), from: 'env' } : { country: foodCountry(), from: 'default' }
}

/** The food country in force: the stored one, else fallback (FOOD_COUNTRY or Germany). */
export async function currentFoodCountry(em: EntityManager, fallback: CountryChoice): Promise<CountryChoice> {
  return countryOf(await getInstanceSetting<string>(em, foodCountryKey), fallback)
}

/** The country of a stored code, else fallback. */
function countryOf(code: string | undefined, fallback: CountryChoice): CountryChoice {
  if (!code) return fallback
  try {
    return { country: foodCountry(code), from: 'stored' }
  } catch {
    return fallback // a code no longer in the table: as if none were stored
  }
}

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

/**
 * GET /api/foods/country → { code, name, generic, from, countries: [{ code, name }] };
 * PUT { code } stores it (400 for a code not in the table). Search, status and the live search use it at once.
 */
export function registerFoodCountryRoutes(app: Express, fallback: CountryChoice) {
  const countries = foodCountries.map(({ code, name }) => ({ code, name }))
  async function answer(em: EntityManager) {
    const { country, from } = await currentFoodCountry(em, fallback)
    return { code: country.code, name: country.name, generic: country.generic ?? null, from, countries }
  }

  app.get('/api/foods/country', async (_req, res) => {
    res.json(await answer(requestEm()))
  })

  app.put('/api/foods/country', requireAdmin, async (req, res) => {
    const code = req.body?.code
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: 'The food country is a country code, e.g. "DE".' })
      return
    }
    try {
      await setInstanceSetting(requestEm(), foodCountryKey, foodCountry(code).code)
    } catch (error) {
      res.status(400).json({ error: (error as Error).message })
      return
    }
    res.json(await answer(requestEm()))
  })
}
