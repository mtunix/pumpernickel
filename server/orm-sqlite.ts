// MikroORM on node:sqlite, on the connection the rest of the app uses (db.ts), and with the tables exactly as node:sqlite
// made them before the ORM: so a file from then and one made by the baseline migration are the same to both.
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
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

/**
 * A Kysely dialect over an open node:sqlite connection (MikroORM's own NodeSqliteDialect only takes a path, so it
 * would open a second one). Closing the ORM leaves db open: whoever opened it closes it.
 */
export function nodeSqliteDialect(db: DatabaseSync) {
  return new SqliteDialect({
    database: async () => ({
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
      close: () => {},
    }),
  })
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

/** MikroORM's SqliteDriver with the platform above; its connection comes from driverOptions (nodeSqliteDialect). */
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
