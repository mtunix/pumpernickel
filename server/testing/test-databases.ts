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
// (describeDatabases). A SQLite file is the same engine and SQL as SQLite in memory: what a file adds (its pragmas,
// writes at the same time, opening and closing) has tests of its own on sqliteFile (orm.test.ts, legacy-schema,
// owners-migration).
//
// A server test has 15 seconds (vite.config.ts), but 4 times that on PGlite (testTimeout): with
// TEST_DATABASE_URL=pglite every test of a file that uses this module, else the tests describeDatabases makes on it. A
// long test asks for its time on SQLite with longTest. Each test has an ORM of its own, which refuses every query once
// the test is over (closeAfterTest): what a test that ran out of time still sends reaches no other test.
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { MikroORM, type DefaultLogger, type EntityManager } from '@mikro-orm/core'
import { createApp, type AppOptions } from '../app.ts'
import { deviceCookie, sessionMaxMs } from '../auth/sessions.ts'
import { authSettings } from '../auth/settings.ts'
import { Device, Session } from '../auth/entities.ts'
import { newToken } from '../auth/tokens.ts'
import { localDate } from '../../shared/dates.ts'
import { startDatabase } from '../start.ts'
import { openDatabase } from '../db.ts'
import type { FoodOptions } from '../food-data/foods.routes.ts'
import { upgradeLegacySchema } from '../platform/legacy-schema.ts'
import { entities } from '../entities.ts'
import { migrate, postgresOptions, sqliteConnection, sqliteOrm, type Orm } from '../platform/orm.ts'
import { setInstanceSetting } from '../settings/settings.ts'
import { migratedPglite, pgliteOrmOn } from './test-pglite.ts'
import { createUser, firstUserId } from '../platform/users.ts'
import { userEm } from '../platform/owner.ts'

export type TestDatabase = {
  name: string
  kind: 'sqlite' | 'postgres'
  /** A new, empty database, an ORM of this test's own; closed for good when the test is over (closeAfterTest). */
  open(): Promise<{ orm: Orm }>
  /** What is slow to start (PGlite takes seconds, more on a Raspberry Pi), for a beforeAll with time for it. */
  prepare(): Promise<void>
  /** A test's time on it, in ms (describeDatabases; with TEST_DATABASE_URL, a test of a file that uses this module). */
  testTimeout: number
  /** How many times its time on SQLite a long test has on it (longTest). */
  longTestFactor: number
}

/** The server project's time for a test (vite.config.ts, where the measurements behind it are): a test's on SQLite. */
const serverTimeout = 15_000

/**
 * The times on PGlite, 4 times SQLite's, a test's and a long test's alike. On the same tests it is 2.8 times as slow
 * as SQLite in the median and 5.4 at the 90th percentile (a query takes 0.6 to 1 ms more, and each test starts by
 * emptying ~45 tables, 130 ms), and a busy machine slows it further. With 1/6 of a core, as at a load of 48 on 8
 * cores, the longest (a longTest(30_000)) took 52 s, its slowest others 15 s (2026-12-23); at a load of 60 that is 65
 * and 19 s. 4 times leaves the long one half again of that (120 s), the others 3 times (60 s).
 */
const onPglite = { testTimeout: 4 * serverTimeout, longTestFactor: 4 }

/** What a test's ORM answers once the test is over (closeAfterTest). */
const testIsOver = 'The test this database was opened for is over: nothing more reaches it (test-databases.ts).'

/**
 * What makes a MikroORM connection refuse every query from then on: every query asks its ensureConnection first,
 * connect opens again what close closed, and getClient is Kysely's way in. Checked now, so that a MikroORM that names
 * them otherwise fails every test at its start, not lets their work through.
 */
export function refusal(connection: object) {
  const ways = ['ensureConnection', 'connect', 'getClient'] as const
  const missing = ways.filter((way) => typeof (connection as Record<string, unknown>)[way] !== 'function')
  if (missing.length > 0) {
    throw new Error(`MikroORM's connection has no ${missing.join(', ')}: closeAfterTest (test-databases.ts) can't close it for good.`)
  }
  const over = () => {
    throw new Error(testIsOver)
  }
  return () => Object.assign(connection, { ensureConnection: async () => over(), connect: async () => over(), getClient: over })
}

/**
 * Closes orm once the test is over, for good, and then does what else there is to clean up. A test that runs out of
 * time is failed and the next one starts, but its code goes on (vitest can't stop it), and a closed ORM opens again at
 * its next query: on Postgres, where the next test empties and uses the same tables, what the test still sent would
 * be written into the next test's. So from the test's end on, orm refuses every query. A transaction it has open then
 * rolls back, unless the test's own code catches the refusal and goes on; either way it ends before the next test
 * empties the tables (closing waits for a pool's connections lent out; PGlite runs one transaction after another). So
 * cleanup that touches the database is registered after open() (onTestFinished runs the last registered first), in an
 * afterEach or in a fixture: one in an onTestFinished registered before open(), an onTestFailed or an afterAll is
 * refused.
 */
function closeAfterTest(orm: Orm, then?: () => void) {
  const refuse = refusal(orm.em.getConnection())
  onTestFinished(async () => {
    refuse()
    await orm.close()
    then?.()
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
 * Postgres: one database per test file (the ORM migrated makes, its tables made by the migrations); each test then has
 * an ORM of its own on it (another), which finds the tables empty, the ids starting at 1 again, and is closed when the
 * test is over. After the file, done(orm) cleans up and the file's ORM is closed. (Made while the file is collected,
 * so that its afterAll belongs to the file.)
 */
function postgres(
  name: string,
  times: Pick<TestDatabase, 'testTimeout' | 'longTestFactor'>,
  migrated: () => Promise<Orm>,
  another: (orm: Orm) => Promise<Orm>,
  done?: (orm: Orm) => Promise<void>,
): TestDatabase {
  let shared: Promise<Orm> | undefined
  afterAll(async () => {
    if (!shared) return
    const orm = await shared
    await done?.(orm)
    await orm.close()
  })
  return {
    name,
    kind: 'postgres',
    ...times,
    async prepare() {
      await (shared ??= migrated())
    },
    async open() {
      const orm = await another(await (shared ??= migrated()))
      closeAfterTest(orm)
      const em = orm.em.fork()
      await em.getConnection().execute(
        `truncate ${tableNames()
          .map((table) => `"${table}"`)
          .join(', ')} restart identity cascade`,
      )
      await createFirstUser(em) // as the migrations made it
      await startDatabase(orm)
      return { orm }
    },
  }
}

/** PGlite in this process, its tables in the default schema (it is this file's alone); test-pglite.ts. */
const pglite = () => postgres('Postgres (PGlite)', onPglite, () => migratedPglite(), pgliteOrmOn)

/**
 * The Postgres at url, in a schema of this test file's own: so files running at the same time don't meet. A long test
 * has 10 times its time there: every query is a round trip over the network (a server on another machine takes minutes
 * for the tests that send hundreds of requests). Every connection's search_path is that schema too, so SQL written by
 * hand finds the tables there as well. (pg's startup options: MikroORM keeps only the host, port, user, password,
 * database, schema and TLS settings of a URL, so `?options=…` in it would not reach the server; and a search_path set
 * later would not outlast the migrations, which set it back to the session's default, which this is.)
 */
function postgresAt(url: string) {
  const schema = `pumpernickel_test_${process.pid}_${Math.random().toString(36).slice(2, 8)}`
  // An ORM on the schema: the file's, which makes it, and each test's (a pool of its own).
  const inSchema = async () => {
    const options = await postgresOptions(url)
    return (await MikroORM.init({
      ...options,
      schema,
      migrations: { ...options.migrations, schema },
      driverOptions: { options: `-c search_path=${schema}` },
      // MikroORM reads every schema's tables when it compares (orm.test.ts); other files' schemas come and go meanwhile.
      schemaGenerator: { ...options.schemaGenerator, skipTables: [new RegExp(`^(?!${schema}\\.)[^.]+\\.`)] },
    })) as Orm
  }
  return postgres(
    'Postgres (TEST_DATABASE_URL)',
    { testTimeout: serverTimeout, longTestFactor: 10 },
    async () => {
      const orm = await inSchema()
      await orm.em.getConnection().execute(`create schema "${schema}"`)
      await migrate(orm)
      return orm
    },
    inSchema,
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
 * the client's tests, client/testing/test-api.ts), it opens at its first query. The rest of startDatabase is the first
 * plan: in an empty database ensurePlan (training/plan.ts) only adds one starting today (the first user's, the only
 * one), which this adds as it opens.
 */
export function newSqliteDatabase() {
  return sqliteCopy(checkedBytes, (db) => db.prepare("INSERT INTO plans (starts_on, note, user_id) VALUES (?, '', (SELECT id FROM users))").run(localDate()))
}

const sqliteInMemory: TestDatabase = {
  name: 'SQLite',
  kind: 'sqlite',
  testTimeout: serverTimeout,
  longTestFactor: 1,
  async prepare() {},
  async open() {
    const orm = sqliteCopy()
    closeAfterTest(orm)
    await startDatabase(orm)
    return { orm }
  },
}

/** A SQLite file, opened as main.ts does: for the tests of what a file adds to SQLite in memory. */
export const sqliteFile: TestDatabase = {
  name: 'SQLite file',
  kind: 'sqlite',
  testTimeout: serverTimeout,
  longTestFactor: 1,
  async prepare() {},
  async open() {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-orm-'))
    const orm = await openDatabase(join(dir, 'training.db'))
    closeAfterTest(orm, () => rmSync(dir, { recursive: true, force: true }))
    return { orm }
  },
}

const fromEnvironment = (() => {
  const url = process.env.TEST_DATABASE_URL
  if (!url) return undefined
  const database = url === 'pglite' ? pglite() : /^postgres(ql)?:\/\//.test(url) ? postgresAt(url) : undefined
  if (!database) throw new Error('TEST_DATABASE_URL must be postgres://user:password@host:port/database or pglite.')
  // Started before the file's first test, with time for it (not within that test's).
  beforeAll(() => database.prepare(), 120_000)
  // Every test of the file that imports this module runs on it (testDatabase), the tests collected after this.
  if (database.testTimeout !== serverTimeout) vi.setConfig({ testTimeout: database.testTimeout })
  return database
})()

/**
 * Every kind of database, for the tests that prove the ORM on each (describeDatabases): SQLite (in memory), then
 * Postgres.
 */
export const testDatabases: TestDatabase[] = [
  sqliteInMemory,
  ...(fromEnvironment?.name === 'Postgres (PGlite)' ? [fromEnvironment] : [pglite()]),
  ...(fromEnvironment && fromEnvironment.name !== 'Postgres (PGlite)' ? [fromEnvironment] : []),
]

/**
 * describe.each(databases)(title, body), $name in the title the database's: the tests of body on each of them, with
 * the database's time (testTimeout; a long test asks for it with longTest(ms, database)), the database started first
 * (prepare, in a beforeAll with time for it, not within the first test's). A test of its own kind of database (a toy
 * ORM) gives the time of the kind it is on (timeOn).
 */
export function describeDatabases<Database extends Pick<TestDatabase, 'name' | 'testTimeout'> & { prepare?(): Promise<void> }>(databases: Database[]) {
  return (title: string, body: (database: Database) => void) => {
    for (const database of databases)
      describe(title.replaceAll('$name', database.name), { timeout: database.testTimeout }, () => {
        if (database.prepare) beforeAll(() => database.prepare?.(), 120_000)
        body(database)
      })
  }
}

/** A test's time on each kind of database, for a test that makes its own (describeDatabases). */
export const timeOn = { sqlite: serverTimeout, pglite: onPglite.testTimeout }

/**
 * A new, empty database at the final schema for this test: SQLite in memory, or Postgres with TEST_DATABASE_URL (see
 * the top). Closed for good when the test is over.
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
  await em.insert(Session, {
    id: randomUUID(),
    deviceId,
    personId: userId,
    method: 'password',
    createdAt: at,
    lastUsedAt: at,
    expiresAt: new Date(now.getTime() + sessionMaxMs).toISOString(),
  })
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
 * A long test's timeout on database (by default testDatabase()'s: SQLite in memory, or TEST_DATABASE_URL's), for ms on
 * SQLite (more than a test's 15 s): 4 times that on PGlite, 10 times on a Postgres server (longTestFactor).
 */
export const longTest = (ms: number, database: TestDatabase = fromEnvironment ?? sqliteInMemory) => ms * database.longTestFactor
