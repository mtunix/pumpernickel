import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { countryNameOf, foodCountry, type FoodCountry } from './countries.ts'
import { countryOfMeta, findByBarcode, findById, readMeta, searchFoods } from './database.ts'
import type { FoodItem, RefSource } from '../../shared/food-data/item.ts'
import type { FoodImportRunner } from './import-runner.ts'
import { createOffClient, type LiveError, type OffClient } from './live.ts'
import { queryWords } from '../../shared/food-data/normalize.ts'
import type { FoodsStore } from './store.ts'
import { t } from '../../shared/i18n/index.ts'

/**
 * Hook for the user's own foods (they live in training.db, outside this module). When given, search answers
 * start with a `yours` group from search(), and the barcode lookup asks byBarcode() before foods.db (each answers at
 * once or as a promise).
 * A "yours" item that is a copy of a reference food sets refId to that food's id ("bls:C133000"); the
 * reference food is then left out of the generic/products groups so it isn't listed twice. copiesOf() gives your copies
 * (not the archived ones) of the reference foods of these ids: one that search() didn't find takes the reference
 * food's place in its group, as it is what logging the reference food would log.
 */
export type YourFoods = {
  // context: the add sheet's meal and date (?meal=&date=), to rank your foods for that meal
  search(query: string, limit: number, context?: { meal: string; date: string }): FoodItem[] | Promise<FoodItem[]>
  byBarcode?(code: string): FoodItem | null | Promise<FoodItem | null>
  copiesOf?(refIds: string[], context?: { meal: string; date: string }): FoodItem[] | Promise<FoodItem[]>
}

export type FoodOptions = {
  envCountry?: string // FOOD_COUNTRY: the food country while none is stored in the app (country.ts)
  dbPath?: string // foods.db's path, for createApp, which opens it as the store (app.ts)
  store?: Pick<FoodsStore, 'get'> // foods.db; without it (as in most tests) there is no reference data
  off?: OffClient
  fetch?: typeof fetch // for the live OFF calls (tests pass a fake)
  yours?: YourFoods
  importRunner?: FoodImportRunner // the food import run by the server (import-runner.ts); without it, it is off
}

function limitParam(value: unknown, fallback: number) {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : fallback
}

/** Looks up a reference food ("bls:…", "off:…"): null when there is none, with the error when OFF could not be asked. */
export type RefFood = (id: string) => Promise<{ item: FoodItem | null; error?: LiveError }>

/**
 * country: the food country in force, asked on every request (it is a setting that can change while the server runs;
 * default Germany), at once or as a promise (the stored setting). A foods.db built for another country isn't used.
 */
export function registerFoodRoutes(app: Express, options: Omit<FoodOptions, 'dbPath'> & { country?: () => FoodCountry | Promise<FoodCountry> } = {}) {
  const store = options.store ?? { get: () => null }
  const currentCountry = options.country ?? (() => foodCountry())
  const off = options.off ?? createOffClient({ fetch: options.fetch, country: currentCountry })
  const metas = new WeakMap<DatabaseSync, Record<string, string>>() // read once per opened file

  /**
   * foods.db when it can be used: there, and built for the food country. Else db is null; databaseCountry says
   * which country the file is for (null without a file), so the app can ask for a new import.
   */
  async function foods() {
    const country = await currentCountry()
    const countryInfo = { code: country.code, name: country.name, generic: country.generic ?? null }
    const file = store.get()
    if (!file) return { db: null, meta: null, databaseMissing: true, country: countryInfo, databaseCountry: null }
    if (!metas.has(file)) metas.set(file, readMeta(file))
    const meta = metas.get(file)!
    const code = countryOfMeta(meta)
    return {
      db: code === country.code ? file : null,
      meta,
      databaseMissing: false,
      country: countryInfo,
      databaseCountry: { code, name: countryNameOf(code) },
    }
  }

  // { yours, generic (BLS or USDA: country.generic says which), products (OFF products sold in the food country),
  // databaseMissing, country, databaseCountry }, each group best first. With ?meal=&date= (the add sheet), yours are
  // ranked for that meal.
  app.get('/api/foods/search', async (req, res) => {
    const query = String(req.query.q ?? '')
    const limit = limitParam(req.query.limit, 20)
    const words = queryWords(query)
    const { db, databaseMissing, country, databaseCountry } = await foods()
    const about = { databaseMissing, country, databaseCountry }
    if (words.join('').length < 2) {
      res.json({ yours: [], generic: [], products: [], ...about })
      return
    }
    const context = req.query.meal && req.query.date ? { meal: String(req.query.meal), date: String(req.query.date) } : undefined
    const yours = (await options.yours?.search(query, limit, context)) ?? []
    const copied = new Set(yours.map((item) => item.refId))
    const search = (source: RefSource) =>
      db
        ? searchFoods(db, words, source, limit + copied.size)
            .filter((item) => !copied.has(item.id))
            .slice(0, limit)
        : []
    const generic = country.generic ? search(country.generic) : []
    const products = search('off')
    const copies =
      (await options.yours?.copiesOf?.(
        [...generic, ...products].map((item) => item.id),
        context,
      )) ?? []
    const copyOf = new Map(copies.map((copy) => [copy.refId, copy]))
    const asLogged = (item: FoodItem) => copyOf.get(item.id) ?? item
    res.json({ yours, generic: generic.map(asLogged), products: products.map(asLogged), ...about })
  })

  /** One reference food; an OFF product that is not in foods.db is looked up live. */
  const refFood: RefFood = async (id) => {
    const { db } = await foods()
    const item = db && findById(db, id)
    return item || !id.startsWith('off:') ? { item: item ?? null } : off.product(id.slice('off:'.length))
  }

  app.get('/api/foods/ref/:id', async (req, res) => {
    const { item, error } = await refFood(req.params.id)
    if (item) res.json(item)
    else res.status(404).json({ error: error ? t().foods.offNotAsked : t().diary.noSuchFood, databaseMissing: (await foods()).databaseMissing })
  })

  // Own foods, then foods.db, then the live OFF API (source 'off-live').
  app.get('/api/foods/barcode/:code', async (req, res) => {
    const { code } = req.params
    if (!/^\d{4,14}$/.test(code)) {
      res.status(400).json({ error: t().foods.barcode })
      return
    }
    const { db, databaseMissing } = await foods() // a foods.db for another country isn't asked: live OFF instead
    const known = (await options.yours?.byBarcode?.(code)) ?? (db && findByBarcode(db, code))
    if (known) {
      res.json(known)
      return
    }
    const { item, error } = await off.product(code)
    if (item) res.json(item)
    else res.status(404).json({ error: t().foods.noProduct, databaseMissing, liveError: error ?? null })
  })

  // "Other countries": live OFF search for products not sold in the food country.
  // error: null | rateLimited | timeout | unavailable.
  app.get('/api/foods/search-other', async (req, res) => {
    const { items, error } = await off.searchOther(String(req.query.q ?? ''), limitParam(req.query.limit, 20))
    res.json({ items, error: error ?? null })
  })

  /**
   * The food country, and when, for which country and from what foods.db was built (bls, usda: no version and 0 rows
   * when the country doesn't use that source). Without a file only the countries.
   */
  async function foodsStatus() {
    const { meta, databaseMissing, country, databaseCountry } = await foods()
    if (!meta) return { databaseMissing, country, databaseCountry }
    const source = (name: string) => ({ version: meta[`${name}_version`] ?? null, rows: Number(meta[`${name}_rows`] ?? 0) })
    return {
      databaseMissing,
      country,
      databaseCountry,
      importedAt: meta.imported_at ?? null,
      bls: source('bls'),
      usda: source('usda'),
      off: source('off'),
    }
  }

  app.get('/api/foods/status', async (_req, res) => {
    res.json(await foodsStatus())
  })

  return { refFood, foodsStatus }
}
