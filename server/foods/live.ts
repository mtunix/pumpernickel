import { itemFromRef, type FoodItem } from './item.ts'
import { countryName, offToRef } from './off.ts'

// Identifies the app to Open Food Facts as they ask, without personal data.
export const userAgent = 'TrainingLog/1.0 (self-hosted personal app)'

export type LiveError = 'rateLimited' | 'timeout' | 'unavailable'

const productFields = [
  'code',
  'product_name',
  'product_name_de',
  'generic_name',
  'generic_name_de',
  'abbreviated_product_name',
  'brands',
  'quantity',
  'product_quantity',
  'product_quantity_unit',
  'serving_size',
  'serving_quantity',
  'nutriscore_grade',
  'countries_tags',
  'unique_scans_n',
  'nutriments',
].join(',')

type Product = Record<string, unknown> & { nutriments?: Record<string, unknown>; countries_tags?: string[] }

function productToItem(product: Product) {
  const countries = (product.countries_tags ?? []).flatMap((tag) => countryName(tag) ?? [])
  const food = offToRef({ ...product.nutriments, ...product }, countries)
  return food && itemFromRef(food, 'off-live')
}

/** Allows `max` calls per minute; beyond that calls are refused, not queued. */
function rateLimit(max: number, now: () => number) {
  const calls: number[] = []
  return () => {
    while (calls.length && calls[0] <= now() - 60_000) calls.shift()
    if (calls.length >= max) return false
    calls.push(now())
    return true
  }
}

/**
 * The live Open Food Facts API: product by barcode (v2 product API) and full-text search (search-a-licious).
 * OFF allows 100 product reads and 10 searches per minute; we stay below that, keep answers for 10 minutes,
 * give up after a few seconds and report problems as an error value instead of throwing.
 */
export function createOffClient(options: { fetch?: typeof fetch; now?: () => number; timeoutMs?: number } = {}) {
  const now = options.now ?? Date.now
  const limits = { product: rateLimit(60, now), search: rateLimit(8, now) }
  const cache = new Map<string, { at: number; value: unknown }>() // oldest first
  const keepMs = 10 * 60_000

  async function getJson(kind: keyof typeof limits, url: string): Promise<{ status: number; data?: unknown; error?: LiveError }> {
    const cached = cache.get(url)
    if (cached && cached.at > now() - keepMs) return cached.value as { status: number; data: unknown }
    if (!limits[kind]()) return { status: 0, error: 'rateLimited' }
    try {
      const response = await (options.fetch ?? fetch)(url, {
        headers: { 'User-Agent': userAgent, Accept: 'application/json' },
        signal: AbortSignal.timeout(options.timeoutMs ?? 5000),
      })
      if (response.status === 429) return { status: 429, error: 'rateLimited' }
      if (!response.ok && response.status !== 404) return { status: response.status, error: 'unavailable' }
      const value = { status: response.status, data: await response.json() }
      // Expired answers go (a search answer can be 100 kB+), and at most 100 are kept.
      for (const [key, entry] of cache) if (entry.at <= now() - keepMs || cache.size >= 100) cache.delete(key)
      else break
      cache.delete(url)
      cache.set(url, { at: now(), value })
      return value
    } catch (error) {
      const name = (error as Error).name
      return { status: 0, error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unavailable' }
    }
  }

  /** The product with this barcode, or null; error when OFF could not be asked. */
  async function product(code: string): Promise<{ item: FoodItem | null; error?: LiveError }> {
    if (!/^\d{4,14}$/.test(code)) return { item: null } // e.g. GET /api/foods/ref/off:<anything>
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${productFields}`
    const { data, error } = await getJson('product', url)
    if (error) return { item: null, error }
    const body = data as { status?: number; product?: Product }
    return { item: body?.status === 1 && body.product ? productToItem(body.product) : null }
  }

  /** Products matching the query that are not sold in Germany (the local copy has those) and have kcal. */
  async function searchOther(query: string, limit = 20): Promise<{ items: FoodItem[]; error?: LiveError }> {
    const words = query.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').trim()
    if (words.length < 2) return { items: [] }
    const params = new URLSearchParams({
      q: `${words} -countries_tags:"en:germany"`,
      langs: 'de,en',
      page_size: String(limit),
      fields: productFields,
    })
    const { data, error } = await getJson('search', `https://search.openfoodfacts.org/search?${params}`)
    if (error) return { items: [], error }
    const hits = ((data as { hits?: Product[] })?.hits ?? []).filter(
      (hit) => !(hit.countries_tags ?? []).includes('en:germany'),
    )
    const items = hits.flatMap((hit) => productToItem(hit) ?? [])
    return { items: items.filter((item) => item.nutrients.kcal !== null) }
  }

  return { product, searchOther, cacheSize: () => cache.size }
}

export type OffClient = ReturnType<typeof createOffClient>
