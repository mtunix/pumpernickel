// What the add sheet can still do offline: your foods (own, copies, recipes) and combos are kept on the phone, in your
// own database (idb.ts; refreshed whenever they are loaded online) and searched here by the server's own search
// (shared/diary/rules.ts: matching, folding ä = ae = a, order); the suggestions per meal are the last ones loaded,
// with their foods as loaded since.
// BLS/USDA/OFF need the connection.
import { findCombos, findFoods, offered } from '../../shared/diary/rules.ts'
import type { Combo, FoodSearch, Suggestions, YourFood } from '../diary/diary-types.ts'
import { keptOfPerson } from '../common/person.ts'
import * as idb from './idb.ts'

type Saved<T> = { key: string; value: T; at?: number } // at: when it was loaded (ms); one saved by an older version has none

const memory = new Map<string, Saved<unknown>>()

async function loadSaved<T>(key: string): Promise<Saved<T> | undefined> {
  if (memory.has(key)) return memory.get(key) as Saved<T>
  try {
    const saved = await idb.get<Saved<T>>('data', key)
    if (saved) memory.set(key, saved)
    return saved
  } catch {
    return undefined
  }
}

const load = async <T>(key: string) => (await loadSaved<T>(key))?.value

async function save(key: string, value: unknown) {
  const saved: Saved<unknown> = { key, value, at: Date.now() }
  memory.set(key, saved)
  try {
    await idb.put('data', saved)
  } catch {
    // IndexedDB unavailable: kept for this session only
  }
}

/** Which answers are kept for offline use, and under which key. */
function savedKeyOf(url: string) {
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  if (path === '/api/your-foods' && !search) return 'foods'
  if (path === '/api/combos' && !search) return 'combos'
  if (path === '/api/diary/suggestions' && params.get('meal')) return `suggestions:${params.get('meal')}`
  if (path === '/api/combos/suggestions' && params.get('meal')) return `comboSuggestions:${params.get('meal')}`
  return undefined
}

/** Called with every answer loaded online: keeps the ones needed offline. */
export function keepForOffline(url: string, data: unknown) {
  const key = savedKeyOf(url)
  if (key) void save(key, data)
}

let lastRefresh = 0

keptOfPerson(() => {
  memory.clear()
  lastRefresh = 0
})

/**
 * Loads your foods and combos (api.get keeps them, see keepForOffline): when the app starts, after syncing, and when
 * the add sheet opens (then at most once a minute).
 */
export async function refreshOfflineData(get: (url: string) => Promise<unknown>, { force = true } = {}) {
  if (!force && Date.now() - lastRefresh < 60_000) return
  lastRefresh = Date.now()
  await Promise.all(['/api/your-foods', '/api/combos'].map((url) => get(url).catch(() => {}))) // offline: keep what is saved
}

export const searchFoods = (foods: YourFood[], query: string, limit = 20) =>
  findFoods(
    foods.filter((food) => !food.archived),
    query,
  ).slice(0, limit)

export const searchCombos = (combos: Combo[], query: string) =>
  findCombos(
    combos.filter((combo) => !combo.archived),
    query,
  )

/** Suggestions without a saved answer for that meal: favourites, and the foods logged in the last 30 days. */
function suggestionsFrom(foods: YourFood[], date: string): Suggestions {
  const active = foods.filter((food) => !food.archived)
  const monthAgo = new Date(Date.parse(`${date}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10)
  return {
    favourites: findFoods(
      active.filter((food) => food.favourite),
      '',
    ),
    recent: active
      .filter((food) => food.lastUsed && food.lastUsed >= monthAgo)
      .sort((a, b) => b.lastUsed!.localeCompare(a.lastUsed!))
      .slice(0, 10),
  }
}

/**
 * The suggestions last loaded for a meal. Your foods are loaded more often: one loaded since is as it is now (its
 * nutrients, what its portions weigh), so that "+" says what will be logged.
 */
async function savedSuggestions(meal: string | null): Promise<Suggestions | undefined> {
  const saved = await loadSaved<Suggestions>(`suggestions:${meal}`)
  const foods = await loadSaved<YourFood[]>('foods')
  if (!saved || !foods || (foods.at ?? 0) <= (saved.at ?? 0)) return saved?.value
  const now = new Map(foods.value.map((food) => [food.foodId, food]))
  const asNow = <T extends YourFood>(food: T): T => {
    const found = now.get(food.foodId)
    return found ? { ...food, ...found, last: food.last && offered(food.last, found.portions) } : food
  }
  const { favourites, recent, usual } = saved.value
  return {
    favourites: favourites.map(asNow),
    recent: recent.map(asNow),
    usual: usual?.map(({ food, amount }) => ({ food: asNow(food), amount: offered(amount, now.get(food.foodId)?.portions ?? food.portions) })),
  }
}

/** The answer to a GET that failed for lack of a network, from the saved data; undefined when there is none. */
export async function offlineAnswer(url: string): Promise<unknown> {
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  const query = params.get('q') ?? ''
  if (path === '/api/foods/search') {
    const result: FoodSearch & { offline: true } = {
      yours: searchFoods((await load<YourFood[]>('foods')) ?? [], query),
      generic: [],
      products: [],
      databaseMissing: false,
      offline: true,
    }
    return result
  }
  if (path === '/api/foods/search-other') return { items: [], error: 'unavailable' }
  if (path === '/api/combos' && params.has('q')) return searchCombos((await load<Combo[]>('combos')) ?? [], query)
  if (path === '/api/diary/suggestions') {
    return (
      (await savedSuggestions(params.get('meal'))) ??
      suggestionsFrom((await load<YourFood[]>('foods')) ?? [], params.get('date') ?? new Date().toISOString().slice(0, 10))
    )
  }
  if (path === '/api/combos/suggestions') return (await load<Combo[]>(`comboSuggestions:${params.get('meal')}`)) ?? []
  const key = savedKeyOf(url)
  return key ? load(key) : undefined
}

/** Your food with this barcode (with or without leading zeros), from the saved foods. */
export async function offlineBarcode(code: string): Promise<YourFood | null> {
  const key = code.replace(/^0+/, '')
  const foods = (await load<YourFood[]>('foods')) ?? []
  return foods.find((food) => !food.archived && food.barcodes.some((barcode) => barcode.replace(/^0+/, '') === key)) ?? null
}
