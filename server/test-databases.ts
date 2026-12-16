// For tests: the databases the ORM's tables (orm.ts) are tested on, each with the node:sqlite database for the rest.
// - SQLite on db's own connection: what createApp does without an ORM (and so every other test);
// - SQLite as a second connection to a file: what main.ts does (and the file's tables adopted, see migrate);
// - Postgres as PGlite (Postgres compiled to WebAssembly, in memory);
// - a real Postgres when TEST_DATABASE_URL=postgres://… is set.
// A new Postgres takes PGlite 1.5 s to start, so each test file keeps one (per database) and each test gets its tables
// dropped and migrated again. On TEST_DATABASE_URL that means: run only these tests on it, one file at a time:
//   TEST_DATABASE_URL=postgres://… npx vitest run --no-file-parallelism server/orm.test.ts server/waist.test.ts server/body.test.ts
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { MikroORM, type DefaultLogger, type Options } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import { openDatabase } from './db.ts'
import { baseOptions, migrate, ormOn, ormOptions, type Orm } from './orm.ts'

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

/** options without the "Applied migration" lines in the test output. */
function quiet(options: Partial<Options>) {
  return { ...options, migrations: { ...options.migrations, silent: true } }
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

/**
 * Postgres: one ORM per test file (made by create), on tables made from scratch by the migrations (what an earlier
 * run left is dropped first); each test then finds them empty.
 */
function postgres(name: string, create: () => Promise<Orm>): TestDatabase {
  let shared: Promise<Orm> | undefined
  async function migrated() {
    const orm = await create()
    await orm.em.fork().getConnection().execute('drop table if exists "weights", "waist", "mikro_orm_migrations"')
    await migrate(orm)
    return orm
  }
  return {
    name,
    kind: 'postgres',
    async prepare() {
      await (shared ??= migrated())
    },
    async open() {
      const orm = await (shared ??= migrated())
      await orm.em.fork().getConnection().execute('truncate "weights", "waist"')
      const db = openDatabase(':memory:')
      closeAfterTest(() => db.close())
      return { db, orm }
    },
  }
}

export const testDatabases: TestDatabase[] = [
  {
    name: 'SQLite, one connection',
    kind: 'sqlite',
    async prepare() {},
    async open() {
      const db = openDatabase(':memory:')
      return { db, orm: ormOn(db) }
    },
  },
  {
    name: 'SQLite file, two connections',
    kind: 'sqlite',
    async prepare() {},
    async open() {
      const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-orm-'))
      const path = join(dir, 'training.db')
      const db = openDatabase(path)
      const orm = (await MikroORM.init(quiet(await ormOptions({ kind: 'sqlite', path })))) as Orm
      closeAfterTest(async () => {
        await orm.close()
        db.close()
        rmSync(dir, { recursive: true, force: true })
      })
      await migrate(orm)
      return { db, orm }
    },
  },
  postgres('Postgres (PGlite)', async () => {
    const options = { ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://' }
    return (await MikroORM.init(quiet(options))) as Orm
  }),
  ...(process.env.TEST_DATABASE_URL
    ? [
        postgres('Postgres (TEST_DATABASE_URL)', async () => {
          const options = await ormOptions({ kind: 'postgres', url: process.env.TEST_DATABASE_URL! })
          return (await MikroORM.init(quiet(options))) as Orm
        }),
      ]
    : []),
]
