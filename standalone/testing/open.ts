// The app without a server for a test: a new database in memory (SQLite as WebAssembly), the stand-ins as in the
// worker. Loaded by import() after nothing of the ORM: node-globals.ts has to be first.
import '../node-globals.ts'
import type { StandaloneOptions } from '../app.ts'

export async function openStandalone(options: Partial<StandaloneOptions> = {}) {
  const { openDatabase } = await import('../database.ts')
  const { loadSqlite, wasmDialect } = await import('../wasm-sqlite.ts')
  const { standaloneApp } = await import('../app.ts')
  const sqlite3 = await loadSqlite()
  const db = new sqlite3.oo1.DB(':memory:')
  const orm = await openDatabase(wasmDialect(sqlite3, db))
  return { sqlite3, db, orm, app: standaloneApp(orm, { version: 'test', log: () => {}, ...options }) }
}
