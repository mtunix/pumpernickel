// Filling a database of foods from packs: each downloaded, unless it is there from before, checked, and put in. The
// work of the filling worker (fill-worker.ts), which has no part in answering requests.
import { createFoods } from '../../server/food-data/database-writer.ts'
import type { FoodsDatabase } from '../../server/food-data/database.ts'
import { readPack, type FoodPack } from '../../server/food-data/pack.ts'
import type { PackProblem, PackWork } from '../../shared/food-data/packs.ts'
import type { PackStore } from './store.ts'

/** What to fill: a new database, for the country, from these packs, the generic one first (as the import does). */
export type FillJob = { id: string; country: string; packs: FoodPack[] }

export type FillStep = Pick<PackWork, 'step' | 'done' | 'total'>

/** Why a fill ended, for the person (PackProblem). */
export class FillError extends Error {
  readonly problem: PackProblem
  constructor(problem: PackProblem, cause?: unknown) {
    super((cause as Error | undefined)?.message ?? problem, { cause })
    this.name = 'FillError'
    this.problem = problem
  }
}

/** The problem an error stands for: a disk without room comes as the browser's own error or as SQLite's (FULL, IOERR). */
export function problemOf(error: unknown): PackProblem {
  if (error instanceof FillError) return error.problem
  const { name, resultCode } = (error ?? {}) as { name?: string; resultCode?: number }
  return name === 'QuotaExceededError' || [10, 13].includes((resultCode ?? 0) & 0xff) ? 'noRoom' : 'other'
}

export type FillOptions = {
  store: PackStore
  /** Where a pack's file is. */
  addressOf: (file: string) => string
  fetch?: typeof fetch
  /** Opens the new, empty database called id; asked for once every pack is there. */
  open: (id: string) => Promise<{ db: FoodsDatabase; close: () => void }>
  progress?: (step: FillStep) => void
  /** A download nothing comes from for so long has ended. */
  stalledMs?: number
}

const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')

/** Downloads a pack and keeps it, once it is known to be the file the manifest names. */
async function download(pack: FoodPack, { store, addressOf, fetch: ask = fetch, progress = () => {}, stalledMs = 30_000 }: FillOptions) {
  const stop = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  /** waited for, unless it takes stalledMs. */
  const inTime = <T>(waited: Promise<T>) => {
    clearTimeout(timer)
    return Promise.race([waited, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('Nothing came any more.')), stalledMs)))])
  }
  const bytes = new Uint8Array(pack.bytes)
  let done = 0
  try {
    let response: Response
    try {
      // (no-store: the browser would keep a second copy.)
      response = await inTime(ask(addressOf(pack.file), { cache: 'no-store', signal: stop.signal }))
    } catch (error) {
      throw new FillError('offline', error)
    }
    if (!response.ok || !response.body) throw new FillError('gone', new Error(`${pack.file}: HTTP ${response.status}`))
    try {
      const reader = response.body.getReader()
      for (;;) {
        const { value } = await inTime(reader.read())
        if (!value) break
        if (done + value.length > bytes.length) throw new FillError('damaged')
        bytes.set(value, done)
        progress({ step: 'download', done: (done += value.length), total: pack.bytes })
      }
    } catch (error) {
      throw error instanceof FillError ? error : new FillError('cutOff', error)
    }
  } finally {
    clearTimeout(timer)
    stop.abort()
  }
  if (done < pack.bytes) throw new FillError('cutOff')
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== pack.sha256) throw new FillError('damaged')
  await store.keep(pack.file, bytes)
}

/** Unzipped text of a pack kept in the store. */
async function* textOf(store: PackStore, file: string) {
  const body = await store.open(file)
  if (!body) throw new FillError('interrupted')
  const reader = body.pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    yield value
  }
}

/** Fills a new database as the job says. It is whole once this is fulfilled, and closed however it ends. */
export async function fillFoods(job: FillJob, options: FillOptions) {
  const { store, open, progress = () => {} } = options
  const there = await store.files()
  for (const pack of job.packs) if (!there.includes(pack.file)) await download(pack, options)

  const { db, close } = await open(job.id)
  try {
    const foods = createFoods(db)
    const total = job.packs.reduce((sum, pack) => sum + pack.foods, 0)
    let done = 0
    const meta: Record<string, string> = { country: job.country, imported_at: new Date().toISOString() }
    for (const pack of job.packs) {
      let read
      try {
        read = await readPack(textOf(store, pack.file))
      } catch (error) {
        await store.drop(pack.file) // (whole as it is, it will never do)
        throw error
      }
      for await (const food of read.foods) {
        foods.add(food)
        if (++done % 2000 === 0) progress({ step: 'fill', done, total })
      }
      meta[`${pack.source}_version`] = read.about.version
    }
    progress({ step: 'index', done: 0, total: 0 })
    for (const { source } of job.packs) meta[`${source}_rows`] = String(foods.count(source))
    foods.finish(meta)
  } finally {
    close()
  }
}
