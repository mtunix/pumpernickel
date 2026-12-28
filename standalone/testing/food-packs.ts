// The food packs in a test: made from the importers' samples (Germany with the BLS, France, the United Kingdom with the
// USDA's), offered by a site that can fail, kept in memory.
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildFoodPacks } from '../../scripts/food-packs.ts'
import { foodCountry } from '../../server/food-data/countries.ts'
import type { FoodsDatabase } from '../../server/food-data/database.ts'
import type { FoodPacks as Manifest } from '../../server/food-data/pack.ts'
import { fillFoods, type FillJob, type FillStep } from '../foods/fill.ts'
import type { PackTools } from '../foods/packs.ts'
import { foodsDatabase } from '../foods/sqlite.ts'
import { storeIn } from '../foods/store.ts'
import { loadSqlite } from '../wasm-sqlite.ts'

export const samples = join(import.meta.dirname, '../../server/food-data/fixtures')

/** Builds the samples' packs in a folder of their own, removed by remove. */
export async function samplePacks() {
  const dir = mkdtempSync(join(tmpdir(), 'food-packs-'))
  const out = join(dir, 'foods')
  const manifest: Manifest = await buildFoodPacks({
    out,
    off: join(samples, 'off-sample.csv.gz'),
    bls: join(samples, 'bls-sample.zip'),
    usda: [join(samples, 'usda-sample.zip')],
    countries: ['DE', 'FR', 'GB', 'AT'].map(foodCountry),
    minRows: { bls: 1, usda: 1, off: 1 },
    log: () => {},
  })
  return { out, manifest, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

/** A cache of the browser's, in memory. */
export function memoryCache() {
  const kept = new Map<string, Uint8Array<ArrayBuffer>>()
  return {
    match: async (url: string) => (kept.has(url) ? new Response(kept.get(url)) : undefined),
    put: async (url: string, response: Response) => void kept.set(url, new Uint8Array(await response.arrayBuffer())),
    delete: async (url: string) => kept.delete(url),
    keys: async () => [...kept.keys()].map((url) => ({ url })),
  } as unknown as Cache
}

/** A site with the packs in folder; answer: what it says instead for a file, once set. */
export function sampleSite(folder: string) {
  const site = {
    asked: [] as string[],
    answer: undefined as ((file: string) => Response | Promise<Response> | undefined) | undefined,
    fetch: (async (url: string | URL | Request) => {
      const file = String(url).split('/').at(-1)!
      site.asked.push(file)
      return (await site.answer?.(file)) ?? new Response(readFileSync(join(folder, file)))
    }) as typeof fetch,
  }
  return site
}

/** The databases in memory: the filled ones by their id, and whether each is held. */
export async function memoryDatabases() {
  const sqlite3: Sqlite3Static = await loadSqlite()
  const files = new Map<string, { db: FoodsDatabase; held: boolean }>()
  const open = async (id: string) => {
    const file = files.get(id) ?? { db: foodsDatabase(sqlite3, new sqlite3.oo1.DB(':memory:')), held: false }
    if (file.held) throw new Error(`${id} is held`)
    file.held = true
    files.set(id, file)
    return { db: file.db, close: () => void (file.held = false) }
  }
  return {
    files,
    open,
    ids: async () => [...files.keys()],
    remove: async (id: string) => {
      if (files.get(id)?.held) throw new Error(`${id} is held`)
      files.delete(id)
    },
  }
}

/** Everything of the browser's that packs.ts works with; what is given instead of it. */
export async function testTools(folder: string, manifest: Manifest, instead: Partial<PackTools> = {}) {
  const site = sampleSite(folder)
  const databases = await memoryDatabases()
  const store = instead.store ?? storeIn(memoryCache())
  const tools: PackTools = {
    store,
    manifest: async () => manifest,
    fill: (job: FillJob, progress: (step: FillStep) => void) => ({
      done: fillFoods(job, { store, addressOf: (file) => `http://site/foods/${file}`, fetch: site.fetch, open: databases.open, progress }),
      stop: () => {},
    }),
    databases,
    between: (work) => work(),
    ...instead,
  }
  return { tools, site, databases, store }
}
