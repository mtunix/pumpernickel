import { statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** FOODS_DB_PATH, else foods.db next to the training database (main.ts: also when DATABASE_URL names it). Empty counts as unset. */
export function defaultFoodsDbPath(trainingDbPath = process.env.DB_PATH || 'data/training.db') {
  return process.env.FOODS_DB_PATH || join(dirname(trainingDbPath), 'foods.db')
}

/**
 * Opens foods.db read-only and keeps it open. Every get() checks the file with one stat() (microseconds):
 * when the import job has renamed a new file into place (other inode, size or mtime) the connection is
 * reopened, so a new import is used without restarting the server. No file (or a broken one) → null.
 */
export function openFoodsStore(path?: string) {
  let open: { db: DatabaseSync; signature: string } | null = null
  let broken = ''

  function close() {
    open?.db.close()
    open = null
  }

  function get() {
    if (!path) return null
    let signature: string
    try {
      const stats = statSync(path)
      signature = `${stats.ino}:${stats.size}:${stats.mtimeMs}`
    } catch {
      close()
      return null
    }
    if (open?.signature === signature) return open.db
    if (broken === signature) return null
    close()
    let db: DatabaseSync | null = null
    try {
      db = new DatabaseSync(path, { readOnly: true })
      db.prepare('SELECT 1 FROM meta LIMIT 1').get() // fails on a file that is not a foods.db
      open = { db, signature }
      return db
    } catch (error) {
      db?.close()
      broken = signature // tried once per version of the file
      console.error(`foods.db at ${path} cannot be used: ${(error as Error).message}`)
      return null
    }
  }

  return { get, close }
}

export type FoodsStore = ReturnType<typeof openFoodsStore>
