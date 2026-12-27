// A copy of training.db while the server may be running: node server/cli.ts backup <file> (README.md, "Data and
// backups"). The Docker image has no shell and no sqlite3, so SQLite's own .backup works only from the host; this
// works in the container too.
import { closeSync, existsSync, openSync, rmSync } from 'node:fs'
import { backup, DatabaseSync } from 'node:sqlite'

/** Why a backup was not made: said to whoever ran it (exit code 1). */
export class BackupRefused extends Error {}

/** More pages than any training.db has, and the largest rate node:sqlite takes (a positive 32-bit integer). */
const allPages = 2 ** 31 - 1

/**
 * Copies the SQLite database at source to target with SQLite's online backup API (node:sqlite's backup()), page by
 * page, in one step (allPages; Node 26 refuses SQLite's -1 for "all"): one read transaction, so the copy is the
 * database as of one commit, with what is still only in its write-ahead log; the server's writes go on meanwhile
 * (WAL). In smaller steps a write by the server between two would start the copy over. target must not exist yet: it
 * is made empty first, exclusively, so a file there is never overwritten; a copy that fails is removed. source must
 * exist (opening it would make an empty one).
 * Returns the number of pages copied.
 */
export async function backupSqlite(source: string, target: string) {
  if (!existsSync(source)) throw new BackupRefused(`There is no database at ${source}.`)
  try {
    closeSync(openSync(target, 'wx'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST')
      throw new BackupRefused(`${target} is there already: a backup never overwrites a file. Choose a new name.`)
    throw error
  }
  let db: DatabaseSync | undefined
  try {
    // Not read-only: a read-only connection can't remove the -wal and -shm files it makes when the server isn't
    // running. It writes nothing; the timeout waits for the server's lock if the file is still in rollback mode.
    db = new DatabaseSync(source, { timeout: 5000 })
    return await backup(db, target, { rate: allPages })
  } catch (error) {
    rmSync(target, { force: true })
    throw error
  } finally {
    db?.close()
  }
}
