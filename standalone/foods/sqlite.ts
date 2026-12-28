// The reference foods' database (foods.db) in the browser, on SQLite as WebAssembly: what reading and filling it need
// of a connection (FoodsDatabase, server/food-data/database.ts), and its files. Each filled database has a folder of
// its own in the browser's files, held by a pool of its own: the worker that fills it (fill-worker.ts) lets go of it,
// and the one that answers takes it, while training.db's pool (../wasm-sqlite.ts) knows nothing of either.
import type { Database, SAHPoolUtil, Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import type { FoodsDatabase } from '../../server/food-data/database.ts'
import { names } from '../names.ts'

type Value = string | number | null

/** Room for one food's texts, as UTF-8, on their way into SQLite; a longer one goes SQLite's own way. */
const roomForTexts = 64 * 1024

/** db as the food data's code uses it. */
export function foodsDatabase({ capi, wasm }: Pick<Sqlite3Static, 'capi' | 'wasm'>, db: Database): FoodsDatabase {
  const encoder = new TextEncoder()
  let texts = 0 // where they are written, one food after the other

  /**
   * Binds a food's values, the texts written straight into SQLite's memory: the statement's own bind takes twice as
   * long as all the rest of a fill's inserts (it looks at each value anew, and has memory for each made and freed).
   */
  function bindAll(statement: ReturnType<Database['prepare']>, values: Value[]) {
    texts ||= wasm.alloc(roomForTexts)
    const memory = wasm.heap8u() // (asked for each time: it moves when it grows)
    const pointer = statement.pointer!
    let at = texts
    for (const [i, value] of values.entries()) {
      if (value === null) capi.sqlite3_bind_null(pointer, i + 1)
      if (typeof value === 'number') capi.sqlite3_bind_double(pointer, i + 1, value)
      if (typeof value !== 'string') continue
      const { read, written } = encoder.encodeInto(value, memory.subarray(at, texts + roomForTexts))
      if (read < value.length) return void statement.bind(values)
      capi.sqlite3_bind_text(pointer, i + 1, at, written, capi.SQLITE_STATIC)
      at += written
    }
  }

  return {
    exec: (sql) => void db.exec(sql),
    prepare(sql) {
      const read = (parameters?: Value[] | Record<string, Value>) => {
        const statement = db.prepare(sql)
        try {
          if (parameters) statement.bind(parameters)
          const rows: Record<string, unknown>[] = []
          while (statement.step()) rows.push(statement.get({}) as Record<string, unknown>)
          return rows
        } finally {
          statement.finalize()
        }
      }
      let write: ReturnType<Database['prepare']> | undefined // kept for the next: closing the database lets go of it
      return {
        get: (...parameters) => read(parameters.length ? parameters : undefined)[0],
        all: (named?: Record<string, Value>) => read(named && Object.fromEntries(Object.entries(named).map(([name, value]) => [`$${name}`, value]))),
        run(...parameters) {
          write ??= db.prepare(sql)
          if (parameters.length) bindAll(write, parameters)
          try {
            write.step()
          } finally {
            write.reset()
          }
          return { changes: db.changes() }
        },
      }
    },
  }
}

/** Where the filled databases are in the browser's files, a folder each. */
const folder = `${names}foods`

/** The files of the database called id, opened (made when they aren't there): for one worker at a time. */
export async function openFoodsFile(sqlite3: Sqlite3Static, id: string) {
  const pool: SAHPoolUtil = await sqlite3.installOpfsSAHPoolVfs({
    name: `${names}foods-${id}`,
    directory: `${folder}/${id}`,
    initialCapacity: 1, // (the database alone: it has no journal)
    ...{ preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true }, // (as in ../wasm-sqlite.ts; their types leave them out)
  })
  if (pool.isPaused()) await pool.unpauseVfs() // (opened here before, and let go of: SQLite answers with the same pool)
  let db: Database
  try {
    db = new pool.OpfsSAHPoolDb('/foods.db')
  } catch (error) {
    pool.pauseVfs()
    throw error
  }
  return {
    db: foodsDatabase(sqlite3, db),
    /** Closes it and lets go of its files, for another worker to open. */
    close() {
      db.close()
      pool.pauseVfs()
    },
  }
}

const folderOf = async (create: boolean) => (await navigator.storage.getDirectory()).getDirectoryHandle(folder, { create })

/** The ids of the databases there are, finished or not. */
export async function foodsFiles(): Promise<string[]> {
  const ids: string[] = []
  for await (const id of (await folderOf(true)).keys()) ids.push(id)
  return ids
}

/** Deletes a database; fails while a worker still holds it. */
export const removeFoodsFile = async (id: string) => (await folderOf(true)).removeEntry(id, { recursive: true })
