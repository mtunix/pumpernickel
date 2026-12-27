// What the move to the ORM (orm.ts) relies on, proven on every database it is tested on (test-databases.ts).
import { copyFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { defineEntity, MikroORM, p, RequestContext, type EntityManager, type Options } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import type { SqlEntityManager } from '@mikro-orm/sql'
import request from 'supertest'
import { Profile } from '../body/entities.ts'
import { openDatabase } from '../db.ts'
import { Combo, ComboItem, DiaryEntry, Food, RecipeIngredient } from '../diary/entities.ts'
import { databaseConfig, makeDefaultFolder, migrate, openSqlite, sqliteConnection, sqliteOptions, sqliteOrm, type Orm } from './orm.ts'
import { requestEm } from './request-em.ts'
import {
  appWithoutLogin,
  captureQueries,
  describeDatabases,
  firstUserEm,
  sqliteFile,
  type TestDatabase,
  testDatabases,
  timeOn,
} from '../testing/test-databases.ts'
import { userOf } from './owner.ts'
import { Exercise, SetDetail, SetLog } from '../training/entities.ts'
import { Weight } from '../body/entities.ts'

test('DATABASE_URL picks the database; without it DB_PATH, as before', () => {
  expect(databaseConfig({})).toEqual({ kind: 'sqlite', path: 'data/training.db' })
  expect(databaseConfig({ DB_PATH: '' })).toEqual({ kind: 'sqlite', path: 'data/training.db' })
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

/** database.open(), and an EntityManager of the first user's (base): the rows these tests write and read are theirs. */
async function opened(database: TestDatabase) {
  const { orm } = await database.open()
  return { orm, base: await firstUserEm(orm) }
}

const dates = async (em: EntityManager) => (await em.fork().find(Weight, {}, { orderBy: { date: 'asc' } })).map((w) => w.date)

test('the folder of the SQLite file: made for the default path, as a fresh clone has none; another must be there, and the refusal names it; none for Postgres', async () => {
  const [dir, before] = [mkdtempSync(join(tmpdir(), 'pumpernickel-folder-')), process.cwd()]
  onTestFinished(() => (process.chdir(before), rmSync(dir, { recursive: true, force: true })))
  process.chdir(dir)
  // (With Postgres the working folder may be one the server can't write in: a start must not need it.)
  makeDefaultFolder(databaseConfig({ DATABASE_URL: 'postgres://user@localhost/db' }))
  expect(existsSync(join(dir, 'data'))).toBe(false)
  makeDefaultFolder(databaseConfig({}))
  expect(existsSync(join(dir, 'data'))).toBe(true)
  const typo = join(dir, 'dta', 'training.db')
  makeDefaultFolder(databaseConfig({ DB_PATH: typo }))
  expect(existsSync(join(dir, 'dta'))).toBe(false)
  await expect(openSqlite(typo)).rejects.toThrow(`${typo} can't be opened or made: is its folder there, and may this user write in it?`)
})

describeDatabases(testDatabases)('$name', (database) => {
  /** The SQL orm sends for transactions from now on: begin, savepoint, release, rollback, commit. */
  function transactionSql(orm: Orm) {
    const queries = captureQueries(orm)
    const keyword = /^\[query\] (begin|savepoint|release savepoint|rollback to savepoint|rollback|commit)\b/i
    // eslint-disable-next-line no-control-regex -- the escape that starts the logger's colours
    const plain = (query: string) => query.replace(/\x1b\[\d+m/g, '') // without the logger's colours
    return () => queries.map((query) => keyword.exec(plain(query))?.[1]?.toLowerCase()).filter(Boolean)
  }

  test('a transaction inside a transaction is a savepoint: its rollback keeps the outer work', async () => {
    const { orm, base } = await opened(database)
    const sql = transactionSql(orm)
    await base.fork().transactional(async (outer) => {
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
    expect(await dates(base)).toEqual(['2026-11-01', '2026-11-03'])
    expect(sql()).toEqual(['begin', 'savepoint', 'rollback to savepoint', 'commit'])
  })

  test('an inner failure that is not caught rolls back the outer work too', async () => {
    const { base } = await opened(database)
    await expect(
      base.fork().transactional(async (outer) => {
        await outer.upsert(Weight, { date: '2026-11-01', kg: 80 })
        await outer.transactional(async (inner) => {
          await inner.upsert(Weight, { date: '2026-11-02', kg: 81 })
          throw new Error('inner failed')
        })
      }),
    ).rejects.toThrow('inner failed')
    expect(await dates(base)).toEqual([])
  })

  test('an outer failure rolls back inner work that succeeded, and the next one starts cleanly', async () => {
    const { orm, base } = await opened(database)
    const sql = transactionSql(orm)
    await expect(
      base.fork().transactional(async (outer) => {
        await outer.transactional((inner) => inner.upsert(Weight, { date: '2026-11-02', kg: 81 }))
        throw new Error('outer failed')
      }),
    ).rejects.toThrow('outer failed')
    expect(await dates(base)).toEqual([])
    await base.fork().transactional((em) => em.upsert(Weight, { date: '2026-11-04', kg: 79 }))
    expect(await dates(base)).toEqual(['2026-11-04'])
    expect(sql()).toEqual(['begin', 'savepoint', 'release savepoint', 'rollback', 'begin', 'commit'])
  })

  test('a write elsewhere while a transaction is open is not part of it (on SQLite it waits for the transaction to end)', async () => {
    const { base } = await opened(database)
    const order: string[] = []
    const a = base.fork().transactional(async (em) => {
      await em.insert(Weight, { date: '2026-11-01', kg: 80 })
      await sleep(200)
      throw new Error('A failed')
    })
    const aDone = a.catch(() => order.push('A rolled back'))
    await sleep(20)
    const b = base
      .fork()
      .insert(Weight, { date: '2026-11-02', kg: 81 })
      .then(() => order.push('B inserted'))
    await Promise.all([aDone, b])
    await expect(a).rejects.toThrow('A failed')
    expect(await dates(base)).toEqual(['2026-11-02'])
    // SQLite has one connection, which Kysely's driver holds for the whole transaction: B waits for it. PGlite
    // (one Postgres in this process) runs one transaction at a time too. A Postgres server gives B a connection of
    // its own, so there B is done first (not asserted: not run here).
    if (database.name !== 'Postgres (TEST_DATABASE_URL)') expect(order).toEqual(['A rolled back', 'B inserted'])
  })

  test("inside a transaction, requestEm() is the transaction's EntityManager: it sees what the transaction wrote", async () => {
    const { base } = await opened(database)
    await expect(
      RequestContext.create(base, () =>
        requestEm().transactional(async (em) => {
          await em.insert(Weight, { date: '2026-11-01', kg: 80 })
          expect(requestEm().id).toBe(em.id)
          expect((await requestEm().findOne(Weight, { date: '2026-11-01' }))?.kg).toBe(80) // not committed yet
          throw new Error('undo')
        }),
      ),
    ).rejects.toThrow('undo')
    expect(await dates(base)).toEqual([])
  })

  test('dates go in and come out as the same YYYY-MM-DD strings, in any time zone of the server', async () => {
    const { base } = await opened(database)
    // Changes of summer time (Berlin, Los Angeles), a leap day, year ends, and far from 1970.
    const days = ['1900-01-01', '1970-01-01', '2026-03-08', '2026-03-29', '2026-10-25', '2026-11-01', '2026-12-31', '2027-01-01', '2028-02-29', '2099-12-31']
    const zone = process.env.TZ
    try {
      for (const timeZone of ['Europe/Berlin', 'Pacific/Kiritimati', 'America/Los_Angeles', 'Pacific/Pago_Pago', 'UTC']) {
        process.env.TZ = timeZone
        const em = base.fork() as SqlEntityManager
        await em.nativeDelete(Weight, {})
        for (const [i, date] of days.entries()) await em.upsert(Weight, { date, kg: 70 + i })
        expect(await dates(em), timeZone).toEqual(days)
        expect((await em.findOne(Weight, { date: '2028-02-29' }))?.kg, timeZone).toBe(78)
        expect(await em.count(Weight, { date: { $gte: '2026-03-29', $lte: '2026-12-31' } }), timeZone).toBe(4)
        // Below the entities too: the query builder's rows and plain SQL give the strings as stored.
        const rows = await em.createQueryBuilder(Weight).select('date').orderBy({ date: 'asc' }).execute('all', false)
        expect(
          rows.map((row) => row.date),
          timeZone,
        ).toEqual(days)
        const raw = await em.execute('select date from weights order by date')
        expect(
          raw.map((row) => row.date),
          timeZone,
        ).toEqual(days)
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

  test('a number column takes NaN as NULL and keeps ±Infinity, as node:sqlite bound them (not as names in the SQL)', async () => {
    const { base } = await opened(database)
    const em = base.fork()
    const food = { kind: 'own', name: 'A', unit: 'g', kcal: 1, favourite: 0, archived: 0, createdAt: 't', updatedAt: 't' }
    const id = await em.insert(Food, { ...food, protein: Infinity, carbs: -Infinity, fat: NaN, salt: 1e308 })
    await em.insertMany(Food, [
      { ...food, kcal: Infinity },
      { ...food, kcal: 0.1 + 0.2 },
    ])
    await em.nativeUpdate(Food, { id }, { sugar: -Infinity, fibre: NaN })
    const rows = await base.fork().find(Food, {}, { orderBy: { id: 'asc' } })
    expect(rows.map(({ kcal, protein, carbs, sugar, fat, fibre, salt }) => [kcal, protein, carbs, sugar, fat, fibre, salt])).toEqual([
      [1, Infinity, -Infinity, -Infinity, null, null, 1e308],
      [Infinity, null, null, null, null, null, null],
      [0.1 + 0.2, null, null, null, null, null, null],
    ])
    await expect(em.insert(Food, { ...food, kcal: NaN })).rejects.toThrow(/NOT NULL|not-null/)
  })

  test('the migrations made exactly the tables the entities describe (nothing for MikroORM to change)', async () => {
    const { orm } = await opened(database)
    expect(await orm.schema.getUpdateSchemaSQL({ wrap: false })).toBe('')
  })

  test('foreign keys are enforced, with the same ON DELETE: cascade, set null, or refused', async () => {
    const { base } = await opened(database)
    const em = base.fork()
    const now = '2026-11-01T10:00:00.000Z'
    const food = (name: string) => em.insert(Food, { kind: 'own', name, unit: 'g', kcal: 100, createdAt: now, updatedAt: now })
    const [oats, milk, porridge] = [await food('Oats'), await food('Milk'), await food('Porridge')]
    const combo = await em.insert(Combo, { name: 'Breakfast', createdAt: now, updatedAt: now })
    await em.insert(ComboItem, { comboId: combo, foodId: oats, amount: 50, position: 1 })
    await em.insert(RecipeIngredient, { recipeId: porridge, foodId: milk, amount: 200, position: 1 })
    const entry = { date: '2026-11-01', meal: 'breakfast', kcal: 100, createdAt: now, sort: 1 }
    await em.insert(DiaryEntry, { ...entry, name: 'Oats', foodId: oats, comboId: combo })
    const exercise = await em.insert(Exercise, { name: 'Squat' })
    await em.insert(SetLog, { date: '2026-11-01', exerciseId: exercise, setsDone: 2 })
    await em.insert(SetDetail, { setLog: [userOf(em), '2026-11-01', exercise], setNumber: 1, reps: 5 }) // the three-column key

    // A row that isn't there: refused.
    await expect(em.insert(ComboItem, { comboId: combo, foodId: 999, amount: 1, position: 2 })).rejects.toThrow(/foreign key/i)
    // Still used by a recipe (no ON DELETE): refused, nothing deleted.
    await expect(em.nativeDelete(Food, { id: milk })).rejects.toThrow(/foreign key/i)
    expect(await em.count(Food, {})).toBe(3)
    // ON DELETE SET NULL: the diary entry stays, without its food and combo; ON DELETE CASCADE: the combo's items go.
    await em.nativeDelete(Combo, { id: combo })
    expect(await em.count(ComboItem, {})).toBe(0)
    await em.nativeDelete(Food, { id: oats })
    expect(await em.fork().findOneOrFail(DiaryEntry, { name: 'Oats' })).toMatchObject({ foodId: null, comboId: null })
    // ON DELETE CASCADE down two tables: the exercise's sets, and their details (by date and exercise).
    await em.nativeDelete(Exercise, { id: exercise })
    expect([await em.count(SetLog, {}), await em.count(SetDetail, {})]).toEqual([0, 0])
    // And the recipe's ingredients with the recipe.
    await em.nativeDelete(Food, { id: porridge })
    expect(await em.count(RecipeIngredient, {})).toBe(0)
  })
})

// SQLite in memory is the reference: compared with every other database.
describeDatabases(testDatabases.slice(1))('$name', (database) => {
  test('the answers of the weight and waist routes are the same, byte for byte, as on SQLite in memory', async () => {
    async function answers(opened: { orm: Orm }) {
      const app = appWithoutLogin(opened.orm)
      await request(app).put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }).expect(200)
      // Numbers whose sums need the compensated mean (body/weight.ts) to come out as SQLite's avg() did.
      const kgs = [80.3, 80.2, 80.35, 80.1, 79.95, 80.05, 79.9, 80.15, 79.85, 79.8, 80.25, 79.7, 79.75, 79.65]
      for (const [i, kg] of kgs.entries())
        await request(app)
          .put(`/api/weights/2026-11-${String(i + 1).padStart(2, '0')}`)
          .send({ kg })
          .expect(200)
      for (const [date, waist] of [
        ['2026-11-02', { cm: 90.4, neckCm: 39.1 }],
        ['2026-11-09', { cm: 89.9 }],
        ['2026-11-16', { cm: 89.3, neckCm: 38.9 }],
      ] as const)
        await request(app).put(`/api/waist/${date}`).send(waist).expect(200)
      await request(app).delete('/api/weights/2026-11-05').set('X-Pumpernickel', '1').expect(204)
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
        texts.push(`${path} ${(await request(app).get(path).expect(200)).text}`)
      return texts
    }
    const reference = await answers(await testDatabases[0].open())
    expect(await answers(await database.open())).toEqual(reference)
  })
})

describe("the ORM's own connection to a SQLite file", () => {
  const sqlite = sqliteFile

  test('requests that write at the same time all succeed', async () => {
    const { orm, base } = await opened(sqlite)
    const app = appWithoutLogin(orm)
    const day = (i: number) => `2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`
    const responses = await Promise.all(
      Array.from(
        { length: 120 },
        (_, i) =>
          i % 3 === 0
            ? request(app)
                .put(`/api/weights/${day(i)}`)
                .send({ kg: 80 + i / 100 })
            : i % 3 === 1
              ? request(app)
                  .put(`/api/waist/${day(i)}`)
                  .send({ cm: 90 })
              : request(app)
                  .put('/api/profile')
                  .send({ validFrom: day(i), sex: 'male', birthDate: '1990-01-01', heightCm: 180 }), // a transaction
      ),
    )
    expect(responses.map((response) => response.status)).toEqual(responses.map(() => 200))
    expect(await base.fork().count(Weight)).toBe(40)
    expect(await base.fork().count(Profile)).toBe(40)
  })

  test('has foreign keys on', async () => {
    const { orm, base } = await opened(sqlite)
    expect(await base.fork().execute('PRAGMA foreign_keys')).toEqual([{ foreign_keys: 1 }])
    expect((await sqliteConnection(orm)).prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
  })

  test('is opened by the ORM at its first query and closed with it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-connection-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'training.db')
    const orm = sqliteOrm(path)
    expect(existsSync(path)).toBe(false)
    await migrate(orm)
    const db = await sqliteConnection(orm)
    expect([db.isOpen, db.location()]).toEqual([true, path])
    await (await firstUserEm(orm)).upsert(Weight, { date: '2026-11-01', kg: 80 })
    await orm.close()
    expect(db.isOpen).toBe(false)
    // Opened again: the row is in the file.
    const again = await openDatabase(path)
    expect((await (await firstUserEm(again)).find(Weight, {})).map((row) => row.kg)).toEqual([80])
    await again.close()
  })

  test('writes ahead (journal_mode WAL, synchronous NORMAL), and once closed the file alone is complete', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-wal-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    const path = join(dir, 'training.db')
    const orm = await openDatabase(path)
    const db = await sqliteConnection(orm)
    expect(db.prepare('PRAGMA journal_mode').get()).toEqual({ journal_mode: 'wal' })
    expect(db.prepare('PRAGMA synchronous').get()).toEqual({ synchronous: 1 }) // NORMAL
    await (await firstUserEm(orm)).upsert(Weight, { date: '2026-11-01', kg: 80 })
    expect(existsSync(`${path}-wal`)).toBe(true) // the row is in the log until a checkpoint
    await orm.close()
    // Closed (the server's stop, shutdown.ts): the log is written into the file and removed.
    expect([existsSync(`${path}-wal`), existsSync(`${path}-shm`)]).toEqual([false, false])
    const copy = join(dir, 'copy.db')
    copyFileSync(path, copy)
    const again = await openDatabase(copy)
    expect((await (await firstUserEm(again)).find(Weight, {})).map((row) => row.kg)).toEqual([80])
    await again.close()
  })
})

// A plain MikroORM filter, as a toy (its own tables, not the app's EntityManager): which ways of reading and writing a
// filter applies to by itself, and which go around it. The app's owner filter (owner.ts) is built on these findings:
// it closes what goes around here (the query builder, upserts by id, filters: false), owner.test.ts proves it.
describeDatabases([
  { name: 'SQLite', testTimeout: timeOn.sqlite, options: async (): Promise<Partial<Options>> => sqliteOptions(':memory:') },
  { name: 'Postgres (PGlite)', testTimeout: timeOn.pglite, options: async (): Promise<Partial<Options>> => ({ driver: PgliteDriver, dbName: 'memory://' }) },
])('the owner filter on $name', ({ options }) => {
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
