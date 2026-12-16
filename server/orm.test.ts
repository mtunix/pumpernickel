// What the move to the ORM (orm.ts) relies on, proven on every database it is tested on (test-databases.ts).
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as sleep } from 'node:timers/promises'
import { defineEntity, MikroORM, p, RequestContext, type EntityManager, type Options } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import type { SqlEntityManager } from '@mikro-orm/sql'
import request from 'supertest'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'
import { databaseConfig, openOrm, ormOptions, type Orm } from './orm.ts'
import { requestEm } from './request-em.ts'
import { captureQueries, testDatabases } from './test-databases.ts'
import { Weight } from './weight.ts'

test('DATABASE_URL picks the database; without it DB_PATH, as before', () => {
  expect(databaseConfig({})).toEqual({ kind: 'sqlite', path: 'data/training.db' })
  expect(databaseConfig({ DB_PATH: '/data/training.db' })).toEqual({ kind: 'sqlite', path: '/data/training.db' })
  expect(databaseConfig({ DATABASE_URL: 'sqlite:///data/my%20training.db', DB_PATH: '/x.db' })).toEqual({
    kind: 'sqlite',
    path: '/data/my training.db',
  })
  const url = 'postgres://app:secret@db:5432/pumpernickel'
  expect(databaseConfig({ DATABASE_URL: url })).toEqual({ kind: 'postgres', url })
  expect(databaseConfig({ DATABASE_URL: 'postgresql://db/x' })).toEqual({ kind: 'postgres', url: 'postgresql://db/x' })
  expect(() => databaseConfig({ DATABASE_URL: 'sqlite://data/training.db' })).toThrow('DATABASE_URL must be')
  expect(() => databaseConfig({ DATABASE_URL: 'mysql://db/x' })).toThrow('DATABASE_URL must be')
})

const dates = async (em: EntityManager) => (await em.fork().find(Weight, {}, { orderBy: { date: 'asc' } })).map((w) => w.date)

describe.each(testDatabases)('$name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  /** The SQL orm sends for transactions from now on: begin, savepoint, release, rollback, commit. */
  function transactionSql(orm: Orm) {
    const queries = captureQueries(orm)
    const keyword = /^\[query\] (begin|savepoint|release savepoint|rollback to savepoint|rollback|commit)\b/i
    const plain = (query: string) => query.replace(/\x1b\[\d+m/g, '') // without the logger's colours
    return () => queries.map((query) => keyword.exec(plain(query))?.[1]?.toLowerCase()).filter(Boolean)
  }

  test('a transaction inside a transaction is a savepoint: its rollback keeps the outer work', async () => {
    const { orm } = await database.open()
    const sql = transactionSql(orm)
    await orm.em.fork().transactional(async (outer) => {
      await outer.upsert(Weight, { date: '2026-11-01', kg: 80 })
      await expect(
        outer.transactional(async (inner) => {
          inner.create(Weight, { date: '2026-11-02', kg: 81 })
          await inner.flush() // written, inside the savepoint
          throw new Error('inner failed')
        }),
      ).rejects.toThrow('inner failed')
      await outer.upsert(Weight, { date: '2026-11-03', kg: 82 })
    })
    expect(await dates(orm.em)).toEqual(['2026-11-01', '2026-11-03'])
    expect(sql()).toEqual(['begin', 'savepoint', 'rollback to savepoint', 'commit'])
  })

  test('an inner failure that is not caught rolls back the outer work too', async () => {
    const { orm } = await database.open()
    await expect(
      orm.em.fork().transactional(async (outer) => {
        await outer.upsert(Weight, { date: '2026-11-01', kg: 80 })
        await outer.transactional(async (inner) => {
          await inner.upsert(Weight, { date: '2026-11-02', kg: 81 })
          throw new Error('inner failed')
        })
      }),
    ).rejects.toThrow('inner failed')
    expect(await dates(orm.em)).toEqual([])
  })

  test('an outer failure rolls back inner work that succeeded, and the next one starts cleanly', async () => {
    const { orm } = await database.open()
    const sql = transactionSql(orm)
    await expect(
      orm.em.fork().transactional(async (outer) => {
        await outer.transactional((inner) => inner.upsert(Weight, { date: '2026-11-02', kg: 81 }))
        throw new Error('outer failed')
      }),
    ).rejects.toThrow('outer failed')
    expect(await dates(orm.em)).toEqual([])
    await orm.em.fork().transactional((em) => em.upsert(Weight, { date: '2026-11-04', kg: 79 }))
    expect(await dates(orm.em)).toEqual(['2026-11-04'])
    expect(sql()).toEqual(['begin', 'savepoint', 'release savepoint', 'rollback', 'begin', 'commit'])
  })

  test('dates go in and come out as the same YYYY-MM-DD strings, in any time zone of the server', async () => {
    const { orm } = await database.open()
    // Changes of summer time (Berlin, Los Angeles), a leap day, year ends, and far from 1970.
    const days = ['1900-01-01', '1970-01-01', '2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01', '2026-12-31', '2027-01-01', '2028-02-29', '2099-12-31']
    const zone = process.env.TZ
    try {
      for (const timeZone of ['Europe/Berlin', 'Pacific/Kiritimati', 'America/Los_Angeles', 'Pacific/Pago_Pago', 'UTC']) {
        process.env.TZ = timeZone
        const em = orm.em.fork() as SqlEntityManager
        await em.nativeDelete(Weight, {})
        for (const [i, date] of days.entries()) await em.upsert(Weight, { date, kg: 70 + i })
        expect(await dates(em), timeZone).toEqual(days)
        expect((await em.findOne(Weight, { date: '2028-02-29' }))?.kg, timeZone).toBe(78)
        expect(await em.count(Weight, { date: { $gte: '2026-03-29', $lte: '2026-12-31' } }), timeZone).toBe(4)
        // Below the entities too: the query builder's rows and plain SQL give the strings as stored.
        const rows = await em.createQueryBuilder(Weight).select('date').orderBy({ date: 'asc' }).execute('all', false)
        expect(rows.map((row) => row.date), timeZone).toEqual(days)
        const raw = await em.execute('select date from weights order by date')
        expect(raw.map((row) => row.date), timeZone).toEqual(days)
      }
      // The zones really changed (else this proved nothing).
      process.env.TZ = 'Pacific/Kiritimati'
      const kiritimati = new Date(2026, 0, 1).getTimezoneOffset()
      process.env.TZ = 'Pacific/Pago_Pago'
      expect(new Date(2026, 0, 1).getTimezoneOffset() - kiritimati).toBe(25 * 60)
    } finally {
      process.env.TZ = zone
    }
  })

  test('the answers of the weight and waist routes are the same, byte for byte, as on SQLite with one connection', async () => {
    async function answers(opened: { db: DatabaseSync; orm: Orm }) {
      const app = createApp(opened.db, {}, { orm: opened.orm })
      await request(app).put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
      // Numbers whose sums need the compensated mean (weight.ts) to come out as SQLite's avg() did.
      const kgs = [80.3, 80.2, 80.35, 80.1, 79.95, 80.05, 79.9, 80.15, 79.85, 79.8, 80.25, 79.7, 79.75, 79.65]
      for (const [i, kg] of kgs.entries()) await request(app).put(`/api/weights/2026-11-${String(i + 1).padStart(2, '0')}`).send({ kg })
      for (const [date, waist] of [['2026-11-02', { cm: 90.4, neckCm: 39.1 }], ['2026-11-09', { cm: 89.9 }], ['2026-11-16', { cm: 89.3, neckCm: 38.9 }]] as const)
        await request(app).put(`/api/waist/${date}`).send(waist)
      await request(app).delete('/api/weights/2026-11-05')
      const texts = []
      for (const path of [
        '/api/weights?from=2026-10-25&to=2026-11-20',
        '/api/weight/2026-11-14',
        '/api/weight/2026-11-30',
        '/api/weight/2026-10-01',
        '/api/waist',
        '/api/waist?from=2026-11-03&to=2026-11-16',
        '/api/waist/2026-11-12',
        '/api/waist/2026-11-16',
        '/api/waist/2026-10-01',
      ])
        texts.push(`${path} ${(await request(app).get(path)).text}`)
      return texts
    }
    const reference = await answers(await testDatabases[0].open())
    expect(await answers(await database.open())).toEqual(reference)
  })
})

describe('an existing SQLite file', () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pumpernickel-adopt-'))
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  async function migrationsOf(path: string) {
    const db = new DatabaseSync(path)
    try {
      return db.prepare('SELECT name FROM mikro_orm_migrations').all().map((row) => String(row.name))
    } finally {
      db.close()
    }
  }

  test('made before the ORM: its tables are adopted (baseline marked as run), its rows stay', async () => {
    const path = join(dir, 'training.db')
    const db = openDatabase(path) // the tables as db.ts makes them, and no migrations table
    db.prepare("INSERT INTO weights (date, kg) VALUES ('2026-11-01', 80.3)").run()
    const orm = await openOrm({ kind: 'sqlite', path })
    expect(await migrationsOf(path)).toEqual([expect.stringMatching(/^Migration\d+_baseline$/)])
    expect((await orm.em.fork().find(Weight, {})).map(({ date, kg }) => ({ date, kg }))).toEqual([{ date: '2026-11-01', kg: 80.3 }])
    await orm.close()
    await (await openOrm({ kind: 'sqlite', path })).close() // and again: nothing left to do
    expect(await migrationsOf(path)).toHaveLength(1)
    db.close()
  })

  test('new: the baseline makes the tables (NOT NULL keys, which db.ts never said), then db.ts finds them', async () => {
    const path = join(dir, 'training.db')
    const orm = await openOrm({ kind: 'sqlite', path, ...{} })
    await orm.close()
    const db = openDatabase(path)
    expect(db.prepare("SELECT \"notnull\" FROM pragma_table_info('weights') WHERE name = 'date'").get()).toEqual({ notnull: 1 })
    expect(db.prepare("SELECT sql FROM sqlite_master WHERE name = 'waist'").get()!.sql).toContain('`neck_cm` real null')
    db.close()
  })

  test('with other columns, or only some of the tables: refused, nothing marked as run', async () => {
    const other = join(dir, 'other.db')
    const db = new DatabaseSync(other)
    db.exec('CREATE TABLE weights (date TEXT PRIMARY KEY, kg TEXT NOT NULL); CREATE TABLE waist (date TEXT PRIMARY KEY, cm REAL NOT NULL)')
    await expect(openOrm({ kind: 'sqlite', path: other })).rejects.toThrow(
      "The database's tables don't match the ORM's: waist.neck_cm: missing, expected real null; weights.kg: text not null, expected real not null",
    )
    db.exec('DROP TABLE waist')
    db.exec('DROP TABLE weights')
    db.exec('CREATE TABLE weights (date TEXT PRIMARY KEY, kg REAL NOT NULL)')
    await expect(openOrm({ kind: 'sqlite', path: other })).rejects.toThrow("The database's tables don't match the ORM's: waist: missing")
    expect(await migrationsOf(other)).toEqual([])
    db.close()
    expect(existsSync(other)).toBe(true)
  })
})

describe('SQLite opened twice (node:sqlite and the ORM), in one process', () => {
  const twice = testDatabases.find((database) => database.name === 'SQLite file, two connections')!

  test('requests that write through both at the same time all succeed', async () => {
    const { db, orm } = await twice.open()
    const app = createApp(db, {}, { orm })
    const day = (i: number) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`
    const responses = await Promise.all(
      Array.from({ length: 120 }, (_, i) =>
        i % 3 === 0
          ? request(app).put(`/api/weights/${day(i)}`).send({ kg: 80 + i / 100 }) // the ORM
          : i % 3 === 1
            ? request(app).put(`/api/waist/${day(i)}`).send({ cm: 90 }) // the ORM
            : request(app).put('/api/profile').send({ validFrom: day(i), sex: 'male', birthDate: '1990-01-01', heightCm: 180 }), // node:sqlite
      ),
    )
    expect(responses.map((response) => response.status)).toEqual(responses.map(() => 200))
    expect(db.prepare('SELECT count(*) AS n FROM weights').get()).toEqual({ n: 40 })
    expect(db.prepare('SELECT count(*) AS n FROM profile').get()).toEqual({ n: 40 })
  })

  test('but an ORM transaction that awaits something else locks node:sqlite out meanwhile (why orm.ts avoids them)', async () => {
    const { db, orm } = await twice.open()
    const transaction = orm.em.fork().transactional(async (em) => {
      await em.upsert(Weight, { date: '2026-11-01', kg: 80 })
      await sleep(50)
    })
    await sleep(10)
    expect(() => db.exec("INSERT INTO app_settings (key, value) VALUES ('x', '1')")).toThrow('database is locked')
    await transaction
    db.exec("INSERT INTO app_settings (key, value) VALUES ('x', '1')") // fine again after the commit
  })
})

// A toy of the owner filter the later phases add (every table a user_id, each request only its user's rows): which
// ways of reading and writing it applies to, and which go around it. Its own tables; nothing of it is in the app.
describe.each([
  ['SQLite', async () => ormOptions({ kind: 'sqlite', path: ':memory:' })],
  ['Postgres (PGlite)', async (): Promise<Partial<Options>> => ({ driver: PgliteDriver, dbName: 'memory://' })],
] as const)('the owner filter on %s', (_name, options) => {
  const Box = defineEntity({
    name: 'Box',
    tableName: 'boxes',
    properties: {
      id: p.integer().primary().autoincrement(),
      owner: p.string(),
      name: p.string(),
      items: () => p.oneToMany(Item).mappedBy('box'),
    },
  })
  const Item = defineEntity({
    name: 'Item',
    tableName: 'items',
    properties: {
      id: p.integer().primary().autoincrement(),
      owner: p.string(),
      name: p.string(),
      box: () => p.manyToOne(Box).nullable(),
    },
  })
  // On by default for both; its parameter is set per request (asOwner, as a middleware after ormContext would).
  const owner = { name: 'owner', default: true, entity: [Box, Item], cond: (args: { id: string }) => ({ owner: args.id }) }

  let orm: Orm
  beforeAll(async () => {
    orm = (await MikroORM.init({ ...(await options()), entities: [Box, Item], filters: { owner } })) as Orm
    await orm.schema.create() // PGlite starts here: seconds
  }, 120_000)
  afterAll(() => orm.close())

  /** The tables emptied and filled again: a's box with a's item and one of b's, b's box with b's item (b1). */
  async function setup() {
    await orm.schema.clear()
    const em = orm.em.fork()
    const aBox = em.create(Box, { owner: 'a', name: 'a-box' })
    const bBox = em.create(Box, { owner: 'b', name: 'b-box' })
    em.create(Item, { owner: 'a', name: 'a1', box: aBox })
    em.create(Item, { owner: 'b', name: 'b-in-a-box', box: aBox })
    const b1 = em.create(Item, { owner: 'b', name: 'b1', box: bBox })
    await em.flush()
    return { orm, b1: b1.id }
  }

  /** Runs work as one request of user id. */
  function asOwner<T>(orm: Orm, id: string, work: (em: SqlEntityManager) => Promise<T>): Promise<T> {
    return RequestContext.create(orm.em, () => {
      requestEm().setFilterParams('owner', { id })
      return work(requestEm() as SqlEntityManager)
    })
  }

  const names = (items: { name: string }[]) => items.map((item) => item.name).sort()

  test('applies to find, findOne, count, findAndCount, findByCursor, populate, collections, nativeUpdate and nativeDelete', async () => {
    const { orm, b1 } = await setup()
    await asOwner(orm, 'a', async (em) => {
      expect(names(await em.find(Item, {}))).toEqual(['a1'])
      expect(await em.findOne(Item, { name: 'b1' })).toBeNull()
      expect(await em.fork().findOne(Item, b1)).toBeNull() // by its primary key
      expect(await em.count(Item, {})).toBe(1)
      expect((await em.findAndCount(Item, {}))[1]).toBe(1)
      expect(names((await em.findByCursor(Item, { first: 10, orderBy: { id: 'asc' } })).items)).toEqual(['a1'])
      for (const strategy of ['select-in', 'joined'] as const) {
        const box = await em.fork().findOneOrFail(Box, { name: 'a-box' }, { populate: ['items'], strategy })
        expect(names(box.items.getItems()), strategy).toEqual(['a1']) // not b's item in a's box
      }
      const box = await em.fork().findOneOrFail(Box, { name: 'a-box' })
      expect(await box.items.loadCount()).toBe(1)
      expect(names(await box.items.matching({}))).toEqual(['a1'])
      expect(await em.fork().refresh(em.getReference(Item, b1))).toBeNull()
      // Writes by condition: only a's rows (rolled back afterwards).
      await expect(
        em.fork().transactional(async (tx) => {
          expect(await tx.nativeUpdate(Item, {}, { name: 'x' })).toBe(1)
          expect(await tx.nativeDelete(Item, {})).toBe(1)
          throw new Error('undo')
        }),
      ).rejects.toThrow('undo')
    })
  })

  test('without its parameter (outside a request, or a middleware that forgot it) it refuses rather than show all', async () => {
    const { orm } = await setup()
    await expect(orm.em.fork().find(Item, {})).rejects.toThrow("No arguments provided for filter 'owner'")
    await expect(RequestContext.create(orm.em, () => requestEm().count(Item, {}))).rejects.toThrow("No arguments provided for filter 'owner'")
  })

  test('goes around it: the query builder (unless applyFilters), raw SQL, Kysely, upsert, the identity map, filters: false', async () => {
    const { orm, b1 } = await setup()
    await asOwner(orm, 'a', async (em) => {
      // The query builder doesn't apply filters by itself: select, count, update and delete all see b's rows.
      expect(names(await em.createQueryBuilder(Item).select('*').getResultList())).toHaveLength(3)
      expect(await em.createQueryBuilder(Item).getCount()).toBe(3)
      const qb = em.createQueryBuilder(Item).select('*')
      await qb.applyFilters() // unless asked to
      expect(names(await qb.getResultList())).toEqual(['a1'])
      await expect(
        em.fork().transactional(async (tx) => {
          expect((await tx.createQueryBuilder(Item).update({ name: 'x' }).execute()).affectedRows).toBe(3)
          expect((await tx.createQueryBuilder(Item).delete().execute()).affectedRows).toBe(3)
          throw new Error('undo')
        }),
      ).rejects.toThrow('undo')
      // SQL by hand and Kysely: no entities, no filters.
      expect(await em.execute('select * from items')).toHaveLength(3)
      expect(await em.getKysely<{ items: { name: string } }>().selectFrom('items').selectAll().execute()).toHaveLength(3)
      // Upsert updates a row of b's when the key is taken (the key, not the filter, decides).
      await em.fork().upsert(Item, { id: b1, owner: 'b', name: 'b1 changed by a' })
      // An entity already in the identity map is returned without asking the database (and so without the filter).
      const fork = em.fork()
      await fork.find(Item, {}, { filters: false })
      expect((await fork.findOne(Item, b1))?.name).toBe('b1 changed by a')
      // And the explicit way out.
      expect(await em.find(Item, {}, { filters: false })).toHaveLength(3)
      expect(await em.count(Item, {}, { filters: { owner: false } })).toBe(3)
    })
  })
})
