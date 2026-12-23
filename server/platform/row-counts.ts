// The rows of a SQLite file, table by table, and SQLite's own checks of it: node server/cli.ts row-counts and
// migrate-dry-run (dry-run.ts), which a deploy compares before and after (scripts/deploy.ts;
// docs/reference/database.md, "Database"). Counting, not reading: no row's content leaves here, and the file is never
// written.
import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { RowCounts } from './row-changes.ts'

/** A row of foreign_key_check: the row (rowid) of table whose parent row (in parent) is not there. */
export type ForeignKeyProblem = { table: string; rowid: number; parent: string }

/** Why a file was not read: said to whoever ran the command (exit code 1). */
export class DatabaseFileRefused extends Error {}

/** SQLITE_NOTADB: the file is not a database (thrown at the first statement, not when it is opened). */
const notADatabase = 26

/**
 * Runs read on a connection to the SQLite file at path that can't change it, in one read transaction, so what it sees
 * is the file as of one commit (with what is still only in its write-ahead log). With a write-ahead log next to it
 * (training.db-wal: a server has it open, or stopped without closing it) the connection is read-only: one that may
 * write would, closing as the last one, write the log into the file. Without one, a connection that may not write
 * (PRAGMA query_only refuses every change): a read-only one would leave the -wal and -shm files it makes next to the
 * file, where this one removes them when it closes. The file must be there (opening it would make an empty one), and a
 * SQLite database.
 */
function readFile<T>(path: string, read: (db: DatabaseSync) => T): T {
  if (!existsSync(path)) throw new DatabaseFileRefused(`There is no database at ${path}.`)
  // The timeout waits for the server's lock if the file is still in rollback mode, as the backup does (backup.ts).
  const db = new DatabaseSync(path, { timeout: 5000, readOnly: existsSync(`${path}-wal`) })
  try {
    db.exec('PRAGMA query_only = 1')
    db.exec('BEGIN') // (closing ends it, also after a failure)
    const result = read(db)
    db.exec('COMMIT')
    return result
  } catch (error) {
    if ((error as { errcode?: number }).errcode === notADatabase) throw new DatabaseFileRefused(`${path} is not a SQLite database.`)
    throw error
  } finally {
    db.close()
  }
}

/** The quoted name of a table, for SQL: in double quotes, a double quote in it doubled. */
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`

/** The rows of every table of the SQLite file at path but SQLite's own (sqlite_…), by name; the file isn't written. */
export function countRows(path: string): RowCounts {
  return readFile(path, (db) => {
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name").all()
    const counts: RowCounts = {}
    for (const { name } of tables as { name: string }[])
      counts[name] = Number((db.prepare(`SELECT count(*) AS n FROM ${quoted(name)}`).get() as { n: number | bigint }).n)
    return counts
  })
}

/**
 * SQLite's checks of the file at path: integrity_check (['ok'] when the file is sound, else what is wrong) and
 * foreign_key_check (a row whose parent row is not there; none when all are). The file isn't written.
 */
export function checkFile(path: string): { integrity: string[]; foreignKeys: ForeignKeyProblem[] } {
  return readFile(path, (db) => ({
    integrity: (db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[]).map((row) => row.integrity_check),
    foreignKeys: (db.prepare('PRAGMA foreign_key_check').all() as { table: string; rowid: number | bigint; parent: string }[]).map((row) => ({
      table: row.table,
      rowid: Number(row.rowid),
      parent: row.parent,
    })),
  }))
}
