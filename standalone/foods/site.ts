// Where the site has the food packs: beside the app, in foods/ (scripts/food-packs.ts makes them).
import type { FoodPacks as Manifest } from '../../server/food-data/pack.ts'
import { FillError } from './fill.ts'

export const addressOf = (file: string) => new URL(`${import.meta.env.BASE_URL}foods/${file}`, self.location.origin).href

/** The site's list of packs, as it is now. */
export async function manifest(ask: typeof fetch = fetch): Promise<Manifest> {
  let response: Response
  try {
    response = await ask(addressOf('foods.json'), { cache: 'no-cache', signal: AbortSignal.timeout(15_000) })
  } catch (error) {
    throw new FillError('offline', error)
  }
  if (!response.ok) throw new FillError('gone', new Error(`foods.json: HTTP ${response.status}`))
  try {
    return await response.json()
  } catch (error) {
    throw new FillError('gone', error) // (a web server may answer with the app's page for what it doesn't have)
  }
}
