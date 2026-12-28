// The worker's work: opens the database in the browser's files and answers the page's calls (calls.ts). Loaded by
// worker.ts once Node's globals have their stand-ins.
import { standaloneApp } from './app.ts'
import type { Handlers, Progress } from './calls.ts'
import { openDatabase } from './database.ts'
import { browserTools, suggestedCountry } from './foods/browser.ts'
import { FoodPacks } from './foods/packs.ts'
import { patiently, storageHere } from './open.ts'
import { loadSqlite, openInBrowser, wasmDialect } from './wasm-sqlite.ts'

export async function serve(progress: (step: Progress) => void): Promise<Handlers> {
  await storageHere()
  progress('loading')
  const sqlite3 = await loadSqlite()
  progress('opening')
  const { pool, db } = await patiently(() => openInBrowser(sqlite3))
  progress('updating')
  const orm = await openDatabase(wasmDialect(sqlite3, db))
  // The foods are in files of their own: whatever is wrong with them, the rest of the app starts.
  const foodPacks = await browserTools(sqlite3).then(
    (tools) => new FoodPacks({ ...tools, between: (work) => app.between(work) }),
    (error) => void console.error('The foods are not to be had:', error),
  )
  const app = standaloneApp(orm, { version: __APP_VERSION__, foodPacks, suggestedCountry: suggestedCountry() })
  await foodPacks?.start().catch((error) => console.error('The foods could not be taken up:', error))
  // As the server's jobs (server/main.ts): before the first answer, then once a minute.
  const keepHouse = () => app.housekeeping().catch((error: unknown) => console.error('housekeeping failed:', error))
  void keepHouse()
  const minutely = setInterval(keepHouse, 60_000)
  return {
    request: app.answer,
    close: async () => {
      clearInterval(minutely)
      await app.close(async () => {
        await foodPacks?.close()
        await orm.close()
        pool.pauseVfs()
      })
      return null
    },
  }
}
