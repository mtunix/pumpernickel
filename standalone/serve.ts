// The worker's work: opens the database in the browser's files and answers the page's calls (calls.ts). Loaded by
// worker.ts once Node's globals have their stand-ins.
import { accountChannel, personChanged } from '../client/accounts/tell-tabs.ts'
import { standaloneApp } from './app.ts'
import { backupCalls } from './backup.ts'
import type { Handlers, Progress } from './calls.ts'
import { openDatabase } from './database.ts'
import { browserTools } from './foods/browser.ts'
import { suggestedCountry } from './foods/suggested-country.ts'
import { FoodPacks } from './foods/packs.ts'
import { CannotStart, patiently, roomLeft, storageHere } from './open.ts'
import { Turns } from './turns.ts'
import { loadSqlite, openInBrowser, wasmDialect } from './wasm-sqlite.ts'

/**
 * After a restore: every tab asks who is there now and shows them (client/accounts/account.ts). Said here, as the tab
 * that asked for the restore may be gone by now.
 */
function onReplaced() {
  const channel = new BroadcastChannel(accountChannel)
  channel.postMessage(personChanged)
  channel.close()
}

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
    forgetKeys: async ({ except }) => {
      await app.forgetKeys(except)
      return null
    },
    ...backupCalls(sqlite3, db, app.between, { onReplaced, room: roomLeft }),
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

/**
 * For an app whose database doesn't open: the files alone, so that a backup can take its place (rescue.ts). Everything
 * else is refused.
 */
export async function serveRescue(): Promise<Handlers> {
  await storageHere()
  const sqlite3 = await loadSqlite()
  const { pool, db } = await patiently(() => openInBrowser(sqlite3))
  const turns = new Turns()
  const refused = async () => {
    throw new CannotStart('other')
  }
  return {
    ...backupCalls(sqlite3, db, (work) => turns.run(work), { damaged: true, onReplaced, room: roomLeft }),
    request: refused,
    forgetKeys: refused,
    close: async () => {
      db.close()
      pool.pauseVfs()
      return null
    },
  }
}
