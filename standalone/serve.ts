// The worker's work: opens the database in the browser's files and answers the page's calls (calls.ts). Loaded by
// worker.ts once Node's globals have their stand-ins.
import { standaloneApp } from './app.ts'
import type { Handlers, Progress } from './calls.ts'
import { openDatabase } from './database.ts'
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
  const app = standaloneApp(orm, { version: __APP_VERSION__ })
  // As the server's jobs (server/main.ts): before the first answer, then once a minute.
  const keepHouse = () => app.housekeeping().catch((error: unknown) => console.error('housekeeping failed:', error))
  void keepHouse()
  const minutely = setInterval(keepHouse, 60_000)
  return {
    request: app.answer,
    close: async () => {
      clearInterval(minutely)
      await app.close(async () => {
        await orm.close()
        pool.pauseVfs()
      })
      return null
    },
  }
}
