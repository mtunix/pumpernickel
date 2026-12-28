// The filling worker: downloads and fills one database of foods (fill.ts), says how far it is, and ends. Started by the
// worker that answers requests (browser.ts), so that nobody waits for it. One at a time, by a Web Lock: when the
// database went to another tab, the filling worker of the one before may live a moment longer.
import { loadSqlite } from '../wasm-sqlite.ts'
import { fillFoods, problemOf, type FillJob } from './fill.ts'
import { names } from '../names.ts'
import { addressOf } from './site.ts'
import { openFoodsFile } from './sqlite.ts'
import { openStore } from './store.ts'

const oneAtATime = <T>(work: () => Promise<T>): Promise<T> => (navigator.locks ? navigator.locks.request(`${names}foods`, work) : work())

self.onmessage = ({ data: job }: MessageEvent<FillJob>) => oneAtATime(() => fill(job))

async function fill(job: FillJob) {
  try {
    const sqlite3 = loadSqlite() // (meanwhile the download begins)
    await fillFoods(job, {
      store: await openStore(),
      addressOf,
      open: async (id) => openFoodsFile(await sqlite3, id),
      progress: (step) => self.postMessage({ step }),
    })
    self.postMessage({ done: true })
  } catch (error) {
    self.postMessage({ problem: problemOf(error), message: String((error as Error)?.message ?? error) })
  }
}
