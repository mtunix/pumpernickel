// GET/PUT /api/foods/country: the food country in force and the countries to choose from; an admin changes it.
// The setting itself is country.ts's.
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { requestEm } from '../platform/request-em.ts'
import { requireAdmin } from '../auth/index.ts'
import { setInstanceSetting } from '../settings/index.ts'
import { foodCountries, foodCountry } from './countries.ts'
import { currentFoodCountry, foodCountryKey, type CountryChoice } from './country.ts'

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
