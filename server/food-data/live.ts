import { foodCountry, type FoodCountry } from './countries.ts'
import { itemFromRef, type FoodItem } from '../../shared/food-data/item.ts'
import { countryName, offToRef } from './off.ts'
import pkg from '../../package.json' with { type: 'json' }

// Identifies the app to Open Food Facts as they ask (app name and where to reach its maintainers), without personal
// data. The URL is package.json's repository.url, the same as the About page's source link: a fork that changes it
// identifies itself.
export const userAgent = `Pumpernickel (+${pkg.repository.url})`

export type LiveError = 'rateLimited' | 'timeout' | 'unavailable'

const baseFields = [
  'code',
  'product_name',
  'generic_name',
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
]

type Product = Record<string, unknown> & { nutriments?: Record<string, unknown>; countries_tags?: string[] }

function productToItem(product: Product, languages: string[]) {
  const countries = (product.countries_tags ?? []).flatMap((tag) => countryName(tag) ?? [])
  const food = offToRef({ ...product.nutriments, ...product }, countries, languages)
  return food && itemFromRef(food, 'off-live')
}

/**
 * A product as the search answers it, with the names the product API gives: the search has `countries` for
 * countries_tags, and each of the brands with a language before it ("xx:Barilla"). Tried 2026-12-28; until then the
 * search took and gave countries_tags as well.
 */
const asProduct = (hit: Product): Product => ({
  ...hit,
  countries_tags: hit.countries as string[] | undefined,
  brands: [hit.brands ?? []].flat().map((brand) => String(brand).replace(/^[a-z]{2}:/, '')),
})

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
 * country: the food country in force (it can change while the server runs; default Germany): names in its
 * languages are asked for and preferred, and "other countries" means all but it.
 */
export function createOffClient(
  options: { fetch?: typeof fetch; now?: () => number; timeoutMs?: number; country?: () => FoodCountry | Promise<FoodCountry> } = {},
) {
  const now = options.now ?? Date.now
  const currentCountry = options.country ?? (() => foodCountry())
  const fieldsFor = (languages: string[]) => [...baseFields, ...languages.flatMap((lang) => [`product_name_${lang}`, `generic_name_${lang}`])].join(',')
  const limits = { product: rateLimit(60, now), search: rateLimit(8, now) }
  const cache = new Map<string, { at: number; value: unknown }>() // oldest first
  const keepMs = 10 * 60_000

  /** Keeps an answer under its URL. Expired ones go (a search answer can be 100 kB+), and at most 100 are kept. */
  function keep(url: string, value: { status: number; data: unknown }) {
    cache.delete(url)
    for (const [key, entry] of cache)
      if (entry.at <= now() - keepMs || cache.size >= 100) cache.delete(key)
      else break
    cache.set(url, { at: now(), value })
  }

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
      keep(url, value)
      return value
    } catch (error) {
      const name = (error as Error).name
      return { status: 0, error: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unavailable' }
    }
  }

  const productUrl = (code: string, languages: string[]) =>
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${fieldsFor(languages)}`

  /** The product with this barcode, or null; error when OFF could not be asked. */
  async function product(code: string): Promise<{ item: FoodItem | null; error?: LiveError }> {
    if (!/^\d{4,14}$/.test(code)) return { item: null } // e.g. GET /api/foods/ref/off:<anything>
    const { languages } = await currentCountry()
    const { data, error } = await getJson('product', productUrl(code, languages))
    if (error) return { item: null, error }
    const body = data as { status?: number; product?: Product }
    return { item: body?.status === 1 && body.product ? productToItem(body.product, languages) : null }
  }

  /**
   * Products matching the query that are not sold in the food country (the local copy has those) and have kcal. Each is
   * kept as product()'s answer: logging it asks for it by its code, when OFF may be down or its limit reached.
   */
  async function searchOther(query: string, limit = 20): Promise<{ items: FoodItem[]; error?: LiveError }> {
    const words = query.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ').trim()
    if (words.length < 2) return { items: [] }
    const country = await currentCountry()
    const { languages } = country
    const params = new URLSearchParams({
      q: `${words} -countries:"${country.tag}"`,
      langs: [...new Set([...languages, 'en'])].join(','),
      page_size: String(limit),
      fields: `${fieldsFor(languages)},countries`,
    })
    const { data, error } = await getJson('search', `https://search.openfoodfacts.org/search?${params}`)
    if (error) return { items: [], error }
    const hits = ((data as { hits?: Product[] })?.hits ?? []).map(asProduct).filter((hit) => !(hit.countries_tags ?? []).includes(country.tag))
    const items: FoodItem[] = []
    for (const hit of hits) {
      const item = productToItem(hit, languages)
      if (!item || item.nutrients.kcal === null) continue
      items.push(item)
      keep(productUrl(item.id.slice('off:'.length), languages), { status: 200, data: { status: 1, product: hit } })
    }
    return { items }
  }

  return { product, searchOther, cacheSize: () => cache.size }
}

export type OffClient = ReturnType<typeof createOffClient>
