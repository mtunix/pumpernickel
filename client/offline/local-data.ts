// What the add sheet can still do offline: your foods (own, copies, recipes) and combos are kept on the phone
// (refreshed whenever they are loaded online) and searched here with the server's folding (ä = ae = a, see
// server/foods/normalize.ts); the suggestions per meal are the last ones loaded. BLS/OFF need the connection.
import { queryWords, searchText } from '../../server/foods/normalize.ts'
import type { Combo, FoodSearch, Suggestions, YourFood } from '../diary-types.ts'
import * as idb from './idb.ts'

type Saved<T> = { key: string; value: T }

const memory = new Map<string, unknown>()

async function load<T>(key: string): Promise<T | undefined> {
  if (memory.has(key)) return memory.get(key) as T
  try {
    const saved = await idb.get<Saved<T>>('data', key)
    if (saved) memory.set(key, saved.value)
    return saved?.value
  } catch {
    return undefined
  }
}

async function save(key: string, value: unknown) {
  memory.set(key, value)
  try {
    await idb.put('data', { key, value })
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

/**
 * Loads your foods and combos (api.get keeps them, see keepForOffline): when the app starts, after syncing, and when
 * the add sheet opens (then at most once a minute).
 */
export async function refreshOfflineData(get: (url: string) => Promise<unknown>, { force = true } = {}) {
  if (!force && Date.now() - lastRefresh < 60_000) return
  lastRefresh = Date.now()
  await Promise.all(['/api/your-foods', '/api/combos'].map((url) => get(url).catch(() => {}))) // offline: keep what is saved
}

/** True when every query word is in the folded text; words under 3 letters must start a word (as on the server). */
function matches(text: string, words: string[]) {
  const tokens = text.split(' ')
  return words.every((word) => (word.length >= 3 ? text.includes(word) : tokens.some((token) => token.startsWith(word))))
}

/** Most used first, then most recently used, then names starting with the first word, then shorter names (as on the server). */
function byUse(firstWord = '') {
  return (a: YourFood, b: YourFood) =>
    b.uses - a.uses ||
    (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '') ||
    Number(searchText(b.name).startsWith(firstWord)) - Number(searchText(a.name).startsWith(firstWord)) ||
    a.name.length - b.name.length
}

export function searchFoods(foods: YourFood[], query: string, limit = 20) {
  const words = queryWords(query)
  return foods
    .filter((food) => !food.archived && matches(searchText(`${food.name} ${food.brand ?? ''}`), words))
    .sort(byUse(words[0]))
    .slice(0, limit)
}

export function searchCombos(combos: Combo[], query: string) {
  const words = queryWords(query)
  return combos.filter((combo) => {
    const text = searchText(`${combo.name} ${combo.items.map((item) => item.food.name).join(' ')}`)
    return !combo.archived && words.every((word) => text.includes(word))
  })
}

/** Suggestions without a saved answer for that meal: favourites, and the foods logged in the last 30 days. */
function suggestionsFrom(foods: YourFood[], date: string): Suggestions {
  const active = foods.filter((food) => !food.archived)
  const monthAgo = new Date(Date.parse(`${date}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10)
  return {
    favourites: active.filter((food) => food.favourite).sort(byUse()),
    recent: active
      .filter((food) => food.lastUsed && food.lastUsed >= monthAgo)
      .sort((a, b) => b.lastUsed!.localeCompare(a.lastUsed!))
      .slice(0, 10),
  }
}

/** The answer to a GET that failed for lack of a network, from the saved data; undefined when there is none. */
export async function offlineAnswer(url: string): Promise<unknown> {
  const [path, search = ''] = url.split('?')
  const params = new URLSearchParams(search)
  const query = params.get('q') ?? ''
  if (path === '/api/foods/search') {
    const result: FoodSearch & { offline: true } = { yours: searchFoods((await load<YourFood[]>('foods')) ?? [], query), generic: [], germany: [], databaseMissing: false, offline: true }
    return result
  }
  if (path === '/api/foods/search-other') return { items: [], error: 'unavailable' }
  if (path === '/api/combos' && search) return searchCombos((await load<Combo[]>('combos')) ?? [], query)
  if (path === '/api/diary/suggestions') {
    const saved = await load<Suggestions>(`suggestions:${params.get('meal')}`)
    return saved ?? suggestionsFrom((await load<YourFood[]>('foods')) ?? [], params.get('date') ?? new Date().toISOString().slice(0, 10))
  }
  if (path === '/api/combos/suggestions') return (await load<Combo[]>(`comboSuggestions:${params.get('meal')}`)) ?? []
  if (path === '/api/activities/search') return []
  const key = savedKeyOf(url)
  return key ? load(key) : undefined
}

/** Your food with this barcode (with or without leading zeros), from the saved foods. */
export async function offlineBarcode(code: string): Promise<YourFood | null> {
  const key = code.replace(/^0+/, '')
  const foods = (await load<YourFood[]>('foods')) ?? []
  return foods.find((food) => !food.archived && food.barcodes.some((barcode) => barcode.replace(/^0+/, '') === key)) ?? null
}

/** For tests: forget what is in memory. */
export function resetLocalData() {
  memory.clear()
  lastRefresh = 0
}
