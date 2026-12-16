// The ORM (MikroORM) and the tables that have moved to it: for now (phase 0 of the move) the weigh-ins and the waist.
// Which database (DATABASE_URL, else DB_PATH as before), opening and closing it, its migrations, and the
// EntityManager of each request (request-em.ts). Every other table is still node:sqlite's (db.ts), in the SQLite file;
// so with a Postgres DATABASE_URL only these two tables live in Postgres, and the code that still reads them through
// node:sqlite (weight.ts) sees SQLite's copies there. Good enough to measure the ORM; not to run on Postgres yet.
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { fileURLToPath } from 'node:url'
import { MikroORM, type Options } from '@mikro-orm/core'
import { Migrator } from '@mikro-orm/migrations'
import { DatabaseSchema, SqliteDriver, SqlitePlatform, type AbstractSqlDriver } from '@mikro-orm/sql'
import { SqliteDialect } from 'kysely'
import { Waist } from './waist.ts'
import { Weight } from './weight.ts'

export type DatabaseConfig = { kind: 'sqlite'; path: string } | { kind: 'postgres'; url: string }

/**
 * DATABASE_URL: sqlite:///absolute/path.db or postgres://user:password@host:port/database. Without it, the SQLite
 * file at DB_PATH (default data/training.db), as before DATABASE_URL existed. Throws on anything else.
 */
export function databaseConfig(env: Record<string, string | undefined> = process.env): DatabaseConfig {
  const url = env.DATABASE_URL
  if (!url) return { kind: 'sqlite', path: env.DB_PATH ?? 'data/training.db' }
  if (/^postgres(ql)?:\/\//.test(url)) return { kind: 'postgres', url }
  // sqlite:///data/training.db: three slashes, the path is absolute. sqlite://data/... would make "data" a host.
  if (url.startsWith('sqlite:///')) return { kind: 'sqlite', path: decodeURIComponent(new URL(url).pathname) }
  throw new Error('DATABASE_URL must be sqlite:///absolute/path.db or postgres://user:password@host:port/database.')
}

/** The ORM's tables: one entity each, defined next to the code that uses them. */
export const entities = [Weight, Waist]

export type Orm = MikroORM<AbstractSqlDriver>

const migrationsPath = (kind: DatabaseConfig['kind']) =>
  fileURLToPath(new URL(`./migrations/${kind === 'sqlite' ? 'sqlite' : 'postgres'}`, import.meta.url))

/**
 * What both databases share: the entities, the migrations (one folder per database, made from the same entities).
 * Tests and scripts/migrations.ts add other drivers (PGlite) to it.
 */
export function baseOptions(kind: DatabaseConfig['kind']) {
  const path = migrationsPath(kind)
  return {
    entities,
    extensions: [Migrator],
    migrations: {
      path,
      pathTs: path,
      // One snapshot per folder, named the same whatever the database is called: npm run migrations -- check compares
      // the entities with it, without a database.
      snapshotName: 'schema',
      // Not rewritten when migrations run: in the image the folder is read-only, and in a checkout it is tracked.
      snapshotOnMigrate: false,
    },
  } satisfies Partial<Options>
}

/**
 * A Kysely dialect over node:sqlite (as MikroORM's NodeSqliteDialect, which only takes a path): open() gives the
 * connection, close() is what the ORM's close does with it.
 */
function nodeSqliteDialect(open: () => DatabaseSync, close: (db: DatabaseSync) => void) {
  return new SqliteDialect({
    database: async () => {
      const db = open()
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
        close: () => close(db),
      }
    },
  })
}

/** The options for config; Postgres's driver (and pg) is loaded only when it is used. */
export async function ormOptions(config: DatabaseConfig): Promise<Partial<Options>> {
  if (config.kind === 'postgres') {
    const { PostgreSqlDriver } = await import('@mikro-orm/postgresql')
    return { ...baseOptions('postgres'), driver: PostgreSqlDriver, clientUrl: config.url }
  }
  const { DatabaseSync } = await import('node:sqlite')
  const dialect = nodeSqliteDialect(
    () => new DatabaseSync(config.path),
    (db) => db.close(),
  )
  return { ...baseOptions('sqlite'), driver: SqliteDriver, dbName: config.path, driverOptions: dialect }
}

/**
 * Opens the database of config and brings its tables up to date (migrate). For SQLite this is a second connection to
 * the file db.ts has open. Both run in this one thread, so neither may wait for the other (a busy timeout would only
 * block the event loop): node:sqlite's work is synchronous, so it never holds a lock while the ORM runs; the ORM's
 * transactions here are one statement each (upsert, delete), so it never holds one while node:sqlite runs either. A
 * transaction of the ORM that awaits something else in between would make node:sqlite's writes fail meanwhile with
 * "database is locked" (also its reads would, in a transaction that has read: the rollback journal, not WAL).
 */
export async function openOrm(config: DatabaseConfig) {
  const orm = (await MikroORM.init(await ormOptions(config))) as Orm
  try {
    await migrate(orm)
  } catch (error) {
    await orm.close()
    throw error
  }
  return orm
}

/**
 * An ORM on db's own connection, made synchronously: for createApp without an ORM (the tests, whose databases are
 * :memory: and so can't be opened twice). The tables are db.ts's; nothing is migrated, and closing it leaves db open.
 */
export function ormOn(db: DatabaseSync) {
  const options: Partial<Options> = {
    ...baseOptions('sqlite'),
    driver: SqliteDriver,
    dbName: db.location() ?? ':memory:',
    driverOptions: nodeSqliteDialect(
      () => db,
      () => {},
    ),
  }
  return new MikroORM(options) as Orm
}

const isSqlite = (orm: Orm) => orm.em.getPlatform() instanceof SqlitePlatform

/**
 * Runs the migrations that haven't run. A SQLite file from before the ORM already has the tables (db.ts made them)
 * but no migrations table: once its columns are checked against the entities, the first migration (the baseline,
 * which would make them) is marked as run instead.
 */
export async function migrate(orm: Orm) {
  const migrator = orm.migrator as Migrator
  if (isSqlite(orm) && (await migrator.getExecuted()).length === 0) {
    const tables = await tablesToAdopt(orm)
    if (tables.length) {
      const [baseline] = await migrator.getPending()
      if (!baseline?.name.endsWith('_baseline')) throw new Error(`The first migration must be the baseline, not ${baseline?.name}.`)
      await migrator.getStorage().logMigration({ name: baseline.name })
    }
  }
  await migrator.up()
}

/**
 * The entities' tables that exist already, when all of them do with the columns the entities expect (name, type, null
 * or not, primary key); none when none exist. Throws when only some exist, or with other columns: that is no
 * database this app made, and the baseline must not be marked as run on it. (Not compared: the CHECKs. db.ts wrote
 * them on the columns, the entities name them on the table; the same conditions.)
 */
async function tablesToAdopt(orm: Orm) {
  const em = orm.em.fork()
  const existing = await DatabaseSchema.create(em.getConnection(), em.getPlatform(), orm.config)
  const wanted = orm.schema.getTargetSchema().getTables()
  const found = wanted.filter((table) => existing.hasTable(table.name))
  if (found.length === 0) return []
  const problems = wanted.filter((table) => !existing.hasTable(table.name)).map((table) => `${table.name}: missing`)
  for (const table of found) {
    const have = existing.getTable(table.name)!
    // A primary key that isn't INTEGER may hold NULL in SQLite unless it says NOT NULL, and db.ts's tables don't say it
    // (the baseline does). Never used: every date is checked before it is stored. So a primary key counts as not null.
    const describe = (column: { type: string; nullable?: boolean; primary?: boolean }) =>
      `${column.type.toLowerCase()}${column.nullable && !column.primary ? ' null' : ' not null'}${column.primary ? ' primary key' : ''}`
    const names = new Set([...have.getColumns(), ...table.getColumns()].map((column) => column.name))
    for (const name of names) {
      const is = have.getColumn(name)
      const should = table.getColumn(name)
      const isText = is ? describe({ ...is, primary: have.getPrimaryKey()?.columnNames.includes(name) }) : 'missing'
      const shouldText = should ? describe({ ...should, primary: table.getPrimaryKey()?.columnNames.includes(name) }) : 'missing'
      if (isText !== shouldText) problems.push(`${table.name}.${name}: ${isText}, expected ${shouldText}`)
    }
  }
  if (problems.length) throw new Error(`The database's tables don't match the ORM's: ${problems.join('; ')}`)
  return found.map((table) => table.name)
}
