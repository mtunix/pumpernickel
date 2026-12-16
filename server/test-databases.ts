// For tests: new, empty databases at the final schema (made by the migrations, as in production), each with what
// createApp needs: the SQLite connection (db, for the modules still on node:sqlite) and the ORM.
//
// testDatabase() is the one every test can use: SQLite in memory, or Postgres when TEST_DATABASE_URL says so:
// - TEST_DATABASE_URL=postgres://user:password@host:port/database: a schema of its own in that database per test
//   file (pumpernickel_test_…, dropped after the file), so test files can run in parallel; emptied for each test.
//   Use a throwaway database: the schemas are made there.
// - TEST_DATABASE_URL=pglite: Postgres compiled to WebAssembly, in this process, one per test file (it takes seconds
//   to start, more on a Raspberry Pi).
// The suite on Postgres: TEST_DATABASE_URL=… npx vitest run --project server (the client's tests always use SQLite,
// startTestApi). Until every module has moved to the ORM, the others still use a SQLite database in memory (db) next
// to it, so tests that write through one and read through the other fail there; the whole suite passes on Postgres
// only once the last module has moved.
//
// testDatabases lists every kind, for the tests that prove the ORM on each of them (describe.each).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MikroORM, type DefaultLogger } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import { createApp, type AppOptions } from './app.ts'
import { localDate } from './dates.ts'
import { openDatabase, startDatabase } from './db.ts'
import type { FoodOptions } from './foods/routes.ts'
import { upgradeLegacySchema } from './legacy-schema.ts'
import { baseOptions, entities, migrate, ormOn, postgresOptions, type Orm } from './orm.ts'
import { setSetting } from './settings.ts'

export type TestDatabase = {
  name: string
  kind: 'sqlite' | 'postgres'
  /** A new, empty database; closed when the test is over. */
  open(): Promise<{ db: DatabaseSync; orm: Orm }>
  /** What is slow to start (PGlite takes seconds, more on a Raspberry Pi), for a beforeAll with time for it. */
  prepare(): Promise<void>
}

/** Closes what open made once the test is over. */
function closeAfterTest(close: () => Promise<void> | void) {
  onTestFinished(async () => {
    await close()
  })
}

/** The SQL orm sends from now until the test is over. */
export function captureQueries(orm: Orm) {
  const logger = orm.config.getLogger() as DefaultLogger
  const { writer, debugMode } = logger
  const debug = orm.config.get('debug')
  const queries: string[] = []
  Object.assign(logger, { writer: (message: string) => queries.push(message) }) // writer is read-only by its type only
  logger.setDebugMode(['query'])
  orm.config.set('debug', ['query']) // EntityManagers pass it on with their queries
  onTestFinished(() => {
    Object.assign(logger, { writer })
    logger.setDebugMode(debugMode)
    orm.config.set('debug', debug)
  })
  return queries
}

const tableNames = () => entities.map((entity) => entity.meta.tableName)

/**
 * Postgres: one ORM per test file (made by create, its tables made by the migrations); each test then finds them
 * empty, the ids starting at 1 again. The tables of the modules not yet moved are in a SQLite database in memory.
 * After the file, done(orm) cleans up and the ORM is closed. (Made while the file is collected, so that its afterAll
 * belongs to the file.)
 */
function postgres(name: string, create: () => Promise<Orm>, done?: (orm: Orm) => Promise<void>): TestDatabase {
  let shared: Promise<Orm> | undefined
  async function migrated() {
    const orm = await create()
    await migrate(orm)
    return orm
  }
  afterAll(async () => {
    if (!shared) return
    const orm = await shared
    await done?.(orm)
    await orm.close()
  })
  return {
    name,
    kind: 'postgres',
    async prepare() {
      await (shared ??= migrated())
    },
    async open() {
      const orm = await (shared ??= migrated())
      await orm.em
        .fork()
        .getConnection()
        .execute(`truncate ${tableNames().map((table) => `"${table}"`).join(', ')} restart identity cascade`)
      const db = sqliteCopy()
      closeAfterTest(() => db.close())
      await startDatabase(orm)
      return { db, orm }
    },
  }
}

/** PGlite in this process, its tables in the default schema (it is this file's alone). */
const pglite = () =>
  postgres('Postgres (PGlite)', async () => {
    const options = { ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://' }
    return (await MikroORM.init(options)) as Orm
  })

/**
 * The Postgres at url, in a schema of this test file's own: so files running at the same time don't meet. The
 * connections' search_path is that schema too, so SQL written by hand finds the tables there as well.
 */
function postgresAt(url: string) {
  const schema = `pumpernickel_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  return postgres(
    'Postgres (TEST_DATABASE_URL)',
    async () => {
      const withPath = new URL(url)
      withPath.searchParams.set('options', `-c search_path=${schema}`)
      const options = await postgresOptions(withPath.toString())
      const orm = (await MikroORM.init({ ...options, schema, migrations: { ...options.migrations, schema } })) as Orm
      await orm.em.getConnection().execute(`create schema "${schema}"`)
      return orm
    },
    async (orm) => {
      await orm.em.getConnection().execute(`drop schema "${schema}" cascade`)
    },
  )
}

/**
 * A SQLite database in memory, made by the migrations once per test file and copied for each test (migrating takes
 * tens of milliseconds, a copy well under one): what openDatabase(':memory:') gives, without waiting.
 */
const migratedBytes = await (async () => {
  const db = new DatabaseSync(':memory:')
  try {
    await migrate(ormOn(db), db)
    return db.serialize()
  } finally {
    db.close()
  }
})()

/** A copy of migratedBytes: migrated, not started (startDatabase). */
function sqliteCopy(bytes = migratedBytes) {
  const db = new DatabaseSync(':memory:')
  db.deserialize(bytes)
  db.exec('PRAGMA foreign_keys = ON')
  return db
}

/**
 * migratedBytes with what startDatabase writes to app_settings in an empty database (setup_checked; nothing in it is
 * in use yet, so no setup_done): for newSqliteDatabase, which can't wait for startDatabase.
 */
const checkedBytes = await (async () => {
  const db = sqliteCopy()
  try {
    await setSetting(ormOn(db).em.fork(), 'setup_checked', true)
    return db.serialize()
  } finally {
    db.close()
  }
})()

/**
 * A new SQLite database in memory at the final schema, as openDatabase(':memory:') makes it; synchronous (for the
 * client's tests, client/test-api.ts). The rest of startDatabase is the first plan: in an empty database ensurePlan
 * (training/plan.ts) only adds one starting today, which this does synchronously.
 */
export function newSqliteDatabase() {
  const db = sqliteCopy(checkedBytes)
  db.prepare("INSERT INTO plans (starts_on, note) VALUES (?, '')").run(localDate())
  return db
}

const sqliteInMemory: TestDatabase = {
  name: 'SQLite',
  kind: 'sqlite',
  async prepare() {},
  async open() {
    const db = sqliteCopy()
    closeAfterTest(() => db.close())
    await startDatabase(ormOn(db))
    return { db, orm: ormOn(db) }
  },
}

/** A SQLite file, opened as main.ts does (one connection for node:sqlite and the ORM). */
const sqliteFile: TestDatabase = {
  name: 'SQLite file',
  kind: 'sqlite',
  async prepare() {},
  async open() {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-orm-'))
    const db = await openDatabase(join(dir, 'training.db'))
    closeAfterTest(() => {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    })
    return { db, orm: ormOn(db) }
  },
}

const fromEnvironment = (() => {
  const url = process.env.TEST_DATABASE_URL
  if (!url) return undefined
  const database = url === 'pglite' ? pglite() : /^postgres(ql)?:\/\//.test(url) ? postgresAt(url) : undefined
  if (!database) throw new Error('TEST_DATABASE_URL must be postgres://user:password@host:port/database or pglite.')
  // Started before the file's first test, with time for it (not within that test's 5 seconds).
  beforeAll(() => database.prepare(), 120_000)
  return database
})()

/** Every kind of database, for the tests that prove the ORM on each (describe.each). */
export const testDatabases: TestDatabase[] = [
  sqliteInMemory,
  sqliteFile,
  ...(fromEnvironment?.name === 'Postgres (PGlite)' ? [fromEnvironment] : [pglite()]),
  ...(fromEnvironment && fromEnvironment.name !== 'Postgres (PGlite)' ? [fromEnvironment] : []),
]

/**
 * A new, empty database at the final schema for this test: SQLite in memory, or Postgres with TEST_DATABASE_URL (see
 * the top). Closed when the test is over.
 */
export function testDatabase() {
  return (fromEnvironment ?? sqliteInMemory).open()
}

/** createApp on a new testDatabase(); also its db and ORM, for tests that look into the tables. */
export async function testApp(foods: FoodOptions = {}, options: AppOptions = {}) {
  const { db, orm } = await testDatabase()
  return { app: createApp(db, foods, { ...options, orm }), db, orm }
}

/**
 * A SQLite file at path as the app made it before the ORM: every table in its last shape then, and no migrations table.
 * For the tests of what happens to such a file (legacy-schema.ts); close it before openDatabase(path).
 */
export function legacyDatabase(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  upgradeLegacySchema(db)
  return db
}
