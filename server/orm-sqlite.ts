// MikroORM on node:sqlite: the ORM's own connection to the SQLite file (opened when the ORM connects, closed when it is
// closed), with the tables exactly as node:sqlite made them before the ORM: so a file from then and one made by the
// baseline migration are the same to it.
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import {
  AbstractSqlDriver,
  BaseSqliteConnection,
  SqlitePlatform,
  SqliteSchemaHelper,
  type AbstractSqlConnection,
  type Column,
  type Configuration,
  type DatabaseSchema,
  type DatabaseTable,
  type ForeignKey,
  type Table,
  type Transaction,
} from '@mikro-orm/sql'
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

type ForeignKeyRow = { id: number; seq: number; table: string; from: string; to: string | null; on_update: string; on_delete: string }

class SchemaHelper extends SqliteSchemaHelper {
  // An id is INTEGER PRIMARY KEY without AUTOINCREMENT, as before: SQLite gives a new row the largest id + 1 itself.
  // (AUTOINCREMENT, MikroORM's default, never hands out an id again and keeps a sqlite_sequence table.)
  override createTableColumn(column: Column, table: DatabaseTable, changedProperties?: Set<string>) {
    return super.createTableColumn({ ...column, autoincrement: false }, table, changedProperties)
  }

  // Reading a file back (the drift check, MikroORM's own comparisons): what SQLite reports differently from how the
  // tables were made.
  override async loadInformationSchema(schema: DatabaseSchema, connection: AbstractSqlConnection, tables: Table[], schemas?: string[], ctx?: Transaction) {
    await super.loadInformationSchema(schema, connection, tables, schemas, ctx)
    for (const { table_name: name } of tables) {
      const table = schema.getTable(name)!
      // A single INTEGER primary key is the id the entity says is generated (it is SQLite's rowid), not a change.
      const keys = table.getColumns().filter((column) => column.primary)
      if (keys.length === 1 && keys[0].type.toLowerCase() === 'integer') keys[0].autoincrement = true
      // A CHECK (kind IN ('own', 'copy', …)) makes MikroORM read the column as an enum; the entities have no enums.
      for (const column of table.getColumns()) delete column.enumItems
      // MikroORM splits the constraints at every ", ", so it loses a CHECK with an IN ('a', 'b') list: read them here.
      const [{ sql }] = await connection.execute<{ sql: string }[]>("select sql from sqlite_master where type = 'table' and name = ?", [name], 'all', ctx)
      table.setChecks(
        checksIn(sql).map((check, i) => ({
          name: check.name ?? `${name}_check_${i + 1}`, // a CHECK on a column (the old tables): unnamed
          expression: check.expression,
          definition: `check (${check.expression})`,
        })),
      )
      // A foreign key of several columns (set_details → set_logs) is one key; MikroORM reads one per column.
      table.setForeignKeys(await this.foreignKeysOf(connection, name, ctx))
    }
  }

  private async foreignKeysOf(connection: AbstractSqlConnection, tableName: string, ctx?: Transaction) {
    const rows = (await connection.execute(`pragma foreign_key_list(${this.platform.quoteValue(tableName)})`, [], 'all', ctx)) as ForeignKeyRow[]
    const keys: Record<string, ForeignKey> = {}
    for (const id of new Set(rows.map((row) => row.id))) {
      const parts = rows.filter((row) => row.id === id).sort((a, b) => a.seq - b.seq)
      const columnNames = parts.map((row) => row.from)
      const constraintName = this.platform.getIndexName(tableName, columnNames, 'foreign')
      keys[constraintName] = {
        constraintName,
        columnNames,
        localTableName: tableName,
        referencedTableName: parts[0].table,
        referencedColumnNames: parts.map((row) => row.to!), // always named in the tables the migrations make
        updateRule: parts[0].on_update.toLowerCase(),
        deleteRule: parts[0].on_delete.toLowerCase(),
      }
    }
    return keys
  }
}

class Platform extends SqlitePlatform {
  override schemaHelper = new SchemaHelper(this)

  // No index of its own for each foreign key: the tables have the ones they name (diary_entries_food, …), no more.
  override indexForeignKeys() {
    return false
  }
}

/** MikroORM's SqliteDriver with the platform above; its connection comes from driverOptions (NodeSqliteDialect). */
export class NodeSqliteDriver extends AbstractSqlDriver<BaseSqliteConnection, SqlitePlatform> {
  constructor(config: Configuration) {
    super(config, new Platform(), BaseSqliteConnection, ['kysely'])
  }
}

/**
 * The CHECKs of a CREATE TABLE statement: each one's condition, and its name when it has one (CONSTRAINT name CHECK
 * (…)). Quoted text and -- comments are skipped, parentheses counted.
 */
export function checksIn(sql: string) {
  const checks: { name?: string; expression: string }[] = []
  const closing: Record<string, string> = { "'": "'", '"': '"', '`': '`', '[': ']' }
  let i = 0
  const skipQuoted = () => {
    const end = sql.indexOf(closing[sql[i]], i + 1)
    const start = i
    i = end === -1 ? sql.length : end + 1
    return sql.slice(start + 1, i - 1)
  }
  const skipSpace = () => {
    while (/\s/.test(sql[i] ?? '')) i++
  }
  let name: string | undefined
  while (i < sql.length) {
    if (sql[i] in closing) {
      skipQuoted()
      continue
    }
    if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i)
      i = end === -1 ? sql.length : end
      continue
    }
    const word = /\w+/y
    word.lastIndex = i
    const match = /\w/.test(sql[i - 1] ?? '') ? null : word.exec(sql)
    if (!match) {
      i++
      continue
    }
    i += match[0].length
    const keyword = match[0].toLowerCase()
    if (keyword === 'constraint') {
      skipSpace()
      if (sql[i] in closing) name = skipQuoted()
      else {
        word.lastIndex = i
        name = word.exec(sql)![0]
        i += name.length
      }
      continue
    }
    if (keyword === 'check') {
      skipSpace()
      if (sql[i] !== '(') continue
      const start = i + 1
      for (let depth = 0; i < sql.length; ) {
        if (sql[i] in closing) {
          skipQuoted()
          continue
        }
        if (sql[i] === '(') depth++
        if (sql[i] === ')' && --depth === 0) break
        i++
      }
      checks.push({ ...(name && { name }), expression: sql.slice(start, i) })
      i++
    }
    name = undefined
  }
  return checks
}
