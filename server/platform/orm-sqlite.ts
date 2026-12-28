// MikroORM on node:sqlite: the ORM's own connection to the SQLite file (opened when the ORM connects, closed when it is
// closed). The driver that uses it, with the tables as they are in the file, is sqlite-driver.ts.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { SqliteDialect } from 'kysely'

/** How the ORM opens its SQLite connection: the file's path (':memory:' for a database in memory), or a function. */
export type SqliteOpen = string | (() => DatabaseSync)

/**
 * A Kysely dialect over node:sqlite (MikroORM's own NodeSqliteDialect takes only a path, and gives no way to the
 * connection, which adopting a file from before the ORM needs: legacy-schema.ts). The connection is made when the ORM
 * connects (open: the file's path; tests start from a copy in memory); foreign keys are switched on for it, as they
 * must be outside a transaction. Closing the ORM closes it.
 */
export class NodeSqliteDialect extends SqliteDialect {
  /** The open connection, while there is one. */
  connection: DatabaseSync | undefined

  constructor(open: SqliteOpen) {
    super({
      database: async () => {
        // A file another process writes at the same time (the command line next to the server, cli.ts): wait up to 5
        // seconds for its lock rather than failing at once with "database is locked".
        const db = typeof open === 'string' ? new DatabaseSync(open, { timeout: 5000 }) : open()
        db.exec('PRAGMA foreign_keys = ON')
        this.connection = db
        return {
          prepare(sql: string) {
            const statement = db.prepare(sql)
            const values = (parameters: readonly unknown[]) => parameters as SQLInputValue[]
            return {
              reader: statement.columns().length > 0, // rows come back (a SELECT, or RETURNING)
              all: (parameters: readonly unknown[]) => statement.all(...values(parameters)),
              run: (parameters: readonly unknown[]) => statement.run(...values(parameters)),
              iterate: (parameters: readonly unknown[]) => statement.iterate(...values(parameters)),
            }
          },
          close: () => {
            db.close()
            this.connection = undefined
          },
        }
      },
    })
  }
}

/**
 * Write-ahead logging for a file the app has opened and brought up to date (openSqlite, orm.ts; not before: a file
 * that is refused stays exactly as it was, and switching to WAL writes the file's header). The server and the command
 * line (cli.ts) share the file: with WAL a reader isn't held up by a write, nor a write by readers, and a commit
 * appends to training.db-wal instead of writing pages twice. synchronous NORMAL is safe with WAL (a power cut may lose
 * the last commits, never the file) and is set for each connection; WAL stays in the file. Closing the last
 * connection writes the log into the file and removes it, so after a clean stop training.db alone is complete. A
 * database in memory has no WAL (it stays 'memory').
 */
export function writeAhead(db: DatabaseSync) {
  db.exec('PRAGMA journal_mode = WAL')
  db.exec('PRAGMA synchronous = NORMAL')
}
