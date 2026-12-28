// The routes of the food packs, which only the app without a server has: what is here and what the site offers, and the
// country's products fetched, taken out, or the work stopped. Asked again while work is under way, as the server's food
// import is (server/food-data/import-runner.routes.ts).
import type { Express, Response } from 'express'
import type { FoodCountry } from '../../server/food-data/countries.ts'
import type { FoodPacks } from './packs.ts'

/** GET, POST (fetch the products, or their newer pack), DELETE (take them out) and POST …/stop; each answers the status. */
export function registerFoodPackRoutes(app: Express, packs: FoodPacks, currentCountry: () => Promise<FoodCountry>) {
  const answer = async (res: Response, act: (country: FoodCountry) => unknown = () => {}) => {
    const country = await currentCountry()
    await packs.follow(country) // (it may have been changed just now)
    await act(country)
    res.json(packs.status(country))
  }
  app.get('/api/foods/packs', (_req, res) => answer(res))
  app.post('/api/foods/packs', (_req, res) => answer(res, (country) => packs.addProducts(country)))
  app.delete('/api/foods/packs', (_req, res) => answer(res, (country) => packs.removeProducts(country)))
  app.post('/api/foods/packs/stop', (_req, res) => answer(res, () => packs.cancel()))
}
