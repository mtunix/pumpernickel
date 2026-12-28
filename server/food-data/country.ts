// The food country, a setting of the instance (one food import for everyone): stored in training.db
// (instance_settings "food_country", the ISO code), else FOOD_COUNTRY from the environment, else Germany.
// GET/PUT /api/foods/country are in country.routes.ts; the import job reads it too (import-country.ts).
import type { EntityManager } from '@mikro-orm/core'
import { getInstanceSetting } from '../settings/index.ts'
import { foodCountry, type FoodCountry } from './countries.ts'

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
export function countryOf(code: string | undefined, fallback: CountryChoice): CountryChoice {
  if (!code) return fallback
  try {
    return { country: foodCountry(code), from: 'stored' }
  } catch {
    return fallback // a code no longer in the table: as if none were stored
  }
}
