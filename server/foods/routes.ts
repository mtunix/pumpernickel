import type { Express } from 'express'
import { findByBarcode, findById, readMeta, searchFoods } from './database.ts'
import type { FoodItem } from './item.ts'
import { createOffClient, type OffClient } from './live.ts'
import { queryWords } from './normalize.ts'
import { openFoodsStore, type FoodsStore } from './store.ts'

/**
 * Hook for the user's own foods (they live in training.db, outside this module). When given, search answers
 * start with a `yours` group from search(), and the barcode lookup asks byBarcode() before foods.db.
 * A "yours" item that is a copy of a reference food sets refId to that food's id ("bls:C133000"); the
 * reference food is then left out of the generic/germany groups so it isn't listed twice.
 */
export type YourFoods = {
  // context: the add sheet's meal and date (?meal=&date=), to rank your foods for that meal
  search(query: string, limit: number, context?: { meal: string; date: string }): FoodItem[]
  byBarcode?(code: string): FoodItem | null
}

export type FoodOptions = {
  dbPath?: string // foods.db; without it (as in most tests) there is no reference data
  store?: FoodsStore
  off?: OffClient
  fetch?: typeof fetch // for the live OFF calls (tests pass a fake)
  yours?: YourFoods
}

function limitParam(value: unknown, fallback: number) {
  const limit = Number(value)
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : fallback
}

export function registerFoodRoutes(app: Express, options: FoodOptions = {}) {
  const store = options.store ?? openFoodsStore(options.dbPath)
  const off = options.off ?? createOffClient({ fetch: options.fetch })

  // { yours, generic (BLS), germany (OFF products sold in Germany), databaseMissing }, each group best first.
  // With ?meal=&date= (the add sheet), yours are ranked for that meal.
  app.get('/api/foods/search', (req, res) => {
    const query = String(req.query.q ?? '')
    const limit = limitParam(req.query.limit, 20)
    const words = queryWords(query)
    const db = store.get()
    if (words.join('').length < 2) {
      res.json({ yours: [], generic: [], germany: [], databaseMissing: !db })
      return
    }
    const context = req.query.meal && req.query.date ? { meal: String(req.query.meal), date: String(req.query.date) } : undefined
    const yours = options.yours?.search(query, limit, context) ?? []
    const copied = new Set(yours.map((item) => item.refId))
    const search = (source: 'bls' | 'off') =>
      db ? searchFoods(db, words, source, limit + copied.size).filter((item) => !copied.has(item.id)).slice(0, limit) : []
    res.json({ yours, generic: search('bls'), germany: search('off'), databaseMissing: !db })
  })

  /** One reference food; an OFF product that is not in foods.db is looked up live. */
  async function refFood(id: string) {
    const db = store.get()
    return (db && findById(db, id)) ?? (id.startsWith('off:') ? (await off.product(id.slice(4))).item : null)
  }

  app.get('/api/foods/ref/:id', async (req, res) => {
    const item = await refFood(req.params.id)
    if (item) res.json(item)
    else res.status(404).json({ error: 'No such food.', databaseMissing: !store.get() })
  })

  // Own foods, then foods.db, then the live OFF API (source 'off-live').
  app.get('/api/foods/barcode/:code', async (req, res) => {
    const { code } = req.params
    if (!/^\d{4,14}$/.test(code)) {
      res.status(400).json({ error: 'A barcode has 4 to 14 digits.' })
      return
    }
    const db = store.get()
    const known = options.yours?.byBarcode?.(code) ?? (db && findByBarcode(db, code))
    if (known) {
      res.json(known)
      return
    }
    const { item, error } = await off.product(code)
    if (item) res.json(item)
    else res.status(404).json({ error: 'No product with this barcode.', databaseMissing: !db, liveError: error ?? null })
  })

  // "Other countries": live OFF search for products not sold in Germany. error: null | rateLimited | timeout | unavailable.
  app.get('/api/foods/search-other', async (req, res) => {
    const { items, error } = await off.searchOther(String(req.query.q ?? ''), limitParam(req.query.limit, 20))
    res.json({ items, error: error ?? null })
  })

  /** When and from what foods.db was built; { databaseMissing: true } before the first import. */
  function foodsStatus() {
    const db = store.get()
    if (!db) return { databaseMissing: true }
    const meta = readMeta(db)
    const source = (name: string) => ({ version: meta[`${name}_version`] ?? null, rows: Number(meta[`${name}_rows`] ?? 0) })
    return { databaseMissing: false, importedAt: meta.imported_at ?? null, bls: source('bls'), off: source('off') }
  }

  app.get('/api/foods/status', (_req, res) => {
    res.json(foodsStatus())
  })

  return { refFood, foodsStatus }
}
