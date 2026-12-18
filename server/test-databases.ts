// For tests: new, empty databases at the final schema (made by the migrations, as in production), each an ORM, which
// is what createApp needs.
//
// testDatabase() is the one every test can use: SQLite in memory, or Postgres when TEST_DATABASE_URL says so:
// - TEST_DATABASE_URL=postgres://user:password@host:port/database: a schema of its own in that database per test
//   file (pumpernickel_test_…, dropped after the file), so test files can run in parallel; emptied for each test.
//   Use a throwaway database: the schemas are made there.
// - TEST_DATABASE_URL=pglite: Postgres compiled to WebAssembly, in this process, one per test file (it takes seconds
//   to start, more on a Raspberry Pi).
// The suite on Postgres: TEST_DATABASE_URL=… npx vitest run --project server (the client's tests always use SQLite,
// startTestApi).
//
// testDatabases lists every kind (SQLite in memory and PostgreSQL), for the tests that prove the ORM on each of them
// (describe.each). A SQLite file is the same engine and SQL as SQLite in memory: what a file adds (its pragmas, writes
// at the same time, opening and closing) has tests of its own on sqliteFile (orm.test.ts, legacy-schema, owners-migration).
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MikroORM, type DefaultLogger, type EntityManager } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import { createApp, type AppOptions } from './app.ts'
import { deviceCookie, sessionMaxMs } from './auth/sessions.ts'
import { authSettings } from './auth/settings.ts'
import { Device, Session } from './auth/tables.ts'
import { newToken } from './auth/tokens.ts'
import { localDate } from './dates.ts'
import { openDatabase, startDatabase } from './db.ts'
import type { FoodOptions } from './foods/routes.ts'
import { upgradeLegacySchema } from './legacy-schema.ts'
import { baseOptions, entities, migrate, postgresOptions, sqliteConnection, sqliteOrm, type Orm } from './orm.ts'
import { setInstanceSetting } from './settings.ts'
import { createUser, firstUserId } from './users.ts'
import { userEm } from './owner.ts'

export type TestDatabase = {
  name: string
  kind: 'sqlite' | 'postgres'
  /** A new, empty database; closed when the test is over. */
  open(): Promise<{ orm: Orm }>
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

/** The first person, as the migration that made the users table makes it: an admin without a password. */
export const createFirstUser = (em: EntityManager) => createUser(em, { username: 'admin', displayName: 'Admin', role: 'admin' })

/**
 * For tests that read or write outside a request: an EntityManager of the first person's own, the one the requests
 * are for (as orm.em.fork() was before the data had people).
 */
export const firstUserEm = async (orm: Orm) => userEm(orm, await firstUserId(orm.em.fork()))

/**
 * Postgres: one ORM per test file (made by create, its tables made by the migrations); each test then finds them
 * empty, the ids starting at 1 again. After the file, done(orm) cleans up and the ORM is closed. (Made while the file
 * is collected, so that its afterAll belongs to the file.)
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
      const em = orm.em.fork()
      await em.getConnection().execute(`truncate ${tableNames().map((table) => `"${table}"`).join(', ')} restart identity cascade`)
      await createFirstUser(em) // as the migrations made it
      await startDatabase(orm)
      return { orm }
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
 * The Postgres at url, in a schema of this test file's own: so files running at the same time don't meet. Every
 * connection's search_path is that schema too, so SQL written by hand finds the tables there as well. (pg's startup
 * options: MikroORM keeps only the host, port, user, password, database, schema and TLS settings of a URL, so
 * `?options=…` in it would not reach the server; and a search_path set later would not outlast the migrations, which
 * set it back to the session's default, which this is.)
 */
function postgresAt(url: string) {
  const schema = `pumpernickel_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  return postgres(
    'Postgres (TEST_DATABASE_URL)',
    async () => {
      const options = await postgresOptions(url)
      const orm = (await MikroORM.init({
        ...options,
        schema,
        migrations: { ...options.migrations, schema },
        driverOptions: { options: `-c search_path=${schema}` },
        // MikroORM reads every schema's tables when it compares (orm.test.ts); other files' schemas come and go meanwhile.
        schemaGenerator: { ...options.schemaGenerator, skipTables: [new RegExp(`^(?!${schema}\\.)[^.]+\\.`)] },
      })) as Orm
      await orm.em.getConnection().execute(`create schema "${schema}"`)
      return orm
    },
    async (orm) => {
      await orm.em.getConnection().execute(`drop schema "${schema}" cascade`)
    },
  )
}

/** The bytes of an ORM's SQLite database in memory, and the ORM closed. */
async function bytesOf(orm: Orm) {
  try {
    return (await sqliteConnection(orm)).serialize()
  } finally {
    await orm.close()
  }
}

/**
 * A SQLite database in memory, made by the migrations once per test file and copied for each test (migrating takes
 * tens of milliseconds, a copy well under one): what openDatabase(':memory:') gives, without waiting.
 */
const migratedBytes = await (async () => {
  const orm = sqliteOrm(':memory:')
  await migrate(orm)
  return bytesOf(orm)
})()

/** An ORM on a copy of bytes in memory (default migratedBytes: migrated, not started). first: what to add to it first. */
function sqliteCopy(bytes = migratedBytes, first?: (db: DatabaseSync) => void) {
  return sqliteOrm(':memory:', () => {
    const db = new DatabaseSync(':memory:')
    db.deserialize(bytes)
    first?.(db)
    return db
  })
}

/**
 * migratedBytes with what startDatabase writes to instance_settings in an empty database (setup_checked; nothing in it is
 * in use yet, so no setup_done): for newSqliteDatabase, which can't wait for startDatabase.
 */
const checkedBytes = await (async () => {
  const orm = sqliteCopy()
  await setInstanceSetting(orm.em.fork(), 'setup_checked', true)
  return bytesOf(orm)
})()

/**
 * A new SQLite database in memory at the final schema, as openDatabase(':memory:') makes it; made synchronously (for
 * the client's tests, client/test-api.ts), it opens at its first query. The rest of startDatabase is the first plan:
 * in an empty database ensurePlan (training/plan.ts) only adds one starting today (the first user's, the only one),
 * which this adds as it opens.
 */
export function newSqliteDatabase() {
  return sqliteCopy(checkedBytes, (db) => db.prepare("INSERT INTO plans (starts_on, note, user_id) VALUES (?, '', (SELECT id FROM users))").run(localDate()))
}

const sqliteInMemory: TestDatabase = {
  name: 'SQLite',
  kind: 'sqlite',
  async prepare() {},
  async open() {
    const orm = sqliteCopy()
    closeAfterTest(() => orm.close())
    await startDatabase(orm)
    return { orm }
  },
}

/** A SQLite file, opened as main.ts does: for the tests of what a file adds to SQLite in memory. */
export const sqliteFile: TestDatabase = {
  name: 'SQLite file',
  kind: 'sqlite',
  async prepare() {},
  async open() {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-orm-'))
    const orm = await openDatabase(join(dir, 'training.db'))
    closeAfterTest(async () => {
      await orm.close()
      rmSync(dir, { recursive: true, force: true })
    })
    return { orm }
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

/** Every kind of database, for the tests that prove the ORM on each (describe.each): SQLite (in memory), then Postgres. */
export const testDatabases: TestDatabase[] = [
  sqliteInMemory,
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

/**
 * AUTH=none: every request is the first user's, as before there was a login. The tests of what the routes do run so
 * (testApp, appWithoutLogin); signing in has tests of its own (auth/), and isolation.test.ts runs every route as two
 * people signed in.
 */
export const withoutLogin = authSettings({ AUTH: 'none' })

/** createApp with AUTH=none (withoutLogin) unless options say otherwise. */
export const appWithoutLogin = (orm: Orm, foods: FoodOptions = {}, options: AppOptions = {}) => createApp(orm, foods, { auth: withoutLogin, ...options })

/** appWithoutLogin on a new testDatabase(); also its ORM, for tests that look into the tables. */
export async function testApp(foods: FoodOptions = {}, options: AppOptions = {}) {
  const { orm } = await testDatabase()
  return { app: appWithoutLogin(orm, foods, options), orm }
}

/**
 * The Cookie header of a device on which userId is signed in (its session made as signing in makes one, without the
 * password): for tests that act as several people through a real session (AUTH=accounts).
 */
export async function signedInCookie(orm: Orm, userId: string, now = new Date()) {
  const { token, hash } = newToken()
  const at = now.toISOString()
  const em = orm.em.fork()
  const deviceId = randomUUID()
  await em.insert(Device, { id: deviceId, tokenHash: hash, userAgent: 'test', activePersonId: userId, createdAt: at, lastUsedAt: at })
  await em.insert(Session, { id: randomUUID(), deviceId, personId: userId, method: 'password', createdAt: at, lastUsedAt: at, expiresAt: new Date(now.getTime() + sessionMaxMs).toISOString() })
  return `${deviceCookie}=${token}`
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

/**
 * A long test's timeout: ms, or ten times that when the tests run against a Postgres server (TEST_DATABASE_URL
 * postgres://…), where every query is a round trip over the network (a server on another machine takes minutes for the
 * tests that send hundreds of requests).
 */
export const longTest = (ms: number) => (/^postgres(ql)?:\/\//.test(process.env.TEST_DATABASE_URL ?? '') ? ms * 10 : ms)
