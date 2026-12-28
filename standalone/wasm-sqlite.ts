// SQLite compiled to WebAssembly (its own official build), for the ORM: a Kysely dialect over a connection of it, and
// the file it keeps in the browser. The counterpart of server/platform/orm-sqlite.ts.
import start, { type Database, type Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { SqliteDialect, type SqliteDatabase } from 'kysely'
import { notLoaded } from './open.ts'

/** SQLite, loaded. A statement it refuses is an error for the caller: only that is not printed as well, with its values. */
export async function loadSqlite(load: () => Promise<Sqlite3Static> = start) {
  const sqlite3 = await notLoaded(load())
  Object.assign((sqlite3 as unknown as { config: object }).config, {
    warn: (...said: unknown[]) => {
      if (!String(said[0]).startsWith('sqlite3_step()')) console.warn(...said)
    },
  })
  return sqlite3
}

/** The dialect over an open connection; foreign keys are switched on for it, and closing the ORM closes it. */
export function wasmDialect({ capi }: Pick<Sqlite3Static, 'capi'>, db: Database) {
  db.exec('PRAGMA foreign_keys = ON')
  return new SqliteDialect({
    database: async (): Promise<SqliteDatabase> => ({
      // Kysely runs a statement it prepared once, by all, run or iterate.
      prepare(sql) {
        const statement = db.prepare(sql)
        const rows = (parameters: readonly unknown[]) => {
          try {
            if (parameters.length) statement.bind(parameters as never)
            const found: unknown[] = []
            while (statement.step()) found.push(statement.get({}))
            return found
          } finally {
            statement.finalize()
          }
        }
        return {
          reader: statement.columnCount > 0, // rows come back (a SELECT, or RETURNING)
          all: rows,
          iterate: (parameters) => rows(parameters)[Symbol.iterator](),
          run: (parameters) => {
            rows(parameters)
            return { changes: Number(db.changes()), lastInsertRowid: capi.sqlite3_last_insert_rowid(db.pointer!) }
          },
        }
      },
      close: () => db.close(),
    }),
  })
}

/** The folder of the browser's own file system for the app (OPFS), and the database in it. */
const folder = 'pumpernickel'
export const poolFolder = `.${folder}`
export const databaseFile = '/training.db'
/** The files the pool has, SQLite's own number: the database, its journal, and some to spare. */
const poolFiles = 6

/**
 * Opens training.db in the browser's private files (the pool of SQLite's "opfs-sahpool"), made when it isn't there. Only
 * in a worker, and only one at a time: the files are held open for it alone, so it fails while another has them
 * (open.ts tries again). pool reads and replaces whole files (exportFile, importDb) and lets go of them (pauseVfs).
 */
export async function openInBrowser(sqlite3: Sqlite3Static) {
  const options = {
    name: folder,
    // Must stay: without it one failure to open a file, which may pass in a moment, makes SQLite DELETE the pool's
    // folder with everything in it (3.55.0: installOpfsSAHPoolVfs calls removeVfs; it happened in Chromium).
    preserveOnInitFailure: true,
    // Else asking again only gets the first failure again. (Its types leave it out.)
    forceReinitIfPreviouslyFailed: true,
  }
  const pool = await sqlite3.installOpfsSAHPoolVfs(options)
  // A pool has its files made at the first start only. When that was cut short there are too few, for good: none for
  // the journal, and then nothing can be written.
  await pool.reserveMinimumCapacity(poolFiles)
  return { pool, db: new pool.OpfsSAHPoolDb(databaseFile) }
}
