// owner.ts on toy tables of its own (with the app's EntityManager, filter and checks): every way of reading and
// writing someone's rows, as two people, on SQLite and Postgres (PGlite). Which of the app's tables are owned, and
// that the app's routes keep to them, other tests show.
import { ForeignKeyConstraintViolationException, MikroORM, defineEntity, p, type Options } from '@mikro-orm/core'
import { PgliteDriver } from '@mikro-orm/pglite'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { completePastDays } from '../diary/diary.ts'
import { DayStatus, DiaryEntry } from '../diary/entities.ts'
import { entities, ownedEntities } from '../entities.ts'
import { baseOptions, sqliteOptions, type Orm } from './orm.ts'
import { asUser, NoUser, NotYours, owner, ownerFilter, userEm } from './owner.ts'
import { addStarter } from '../training/starter.ts'
import { describeDatabases, testDatabases, timeOn } from '../testing/test-databases.ts'
import { Exercise, MuscleGroup, SetDetail, SetLog, SkippedExercise } from '../training/entities.ts'
import { createUser, firstUserId, User } from './users.ts'
import { Weight } from '../body/entities.ts'

/** A row with an id of its own and a name unique per person. */
const Note = defineEntity({
  name: 'Note',
  tableName: 'notes',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    userId: owner,
  },
  uniques: [{ name: 'notes_user_name', properties: ['userId', 'name'] }],
})

/** A row keyed by the person and a date, as the app's date tables are. */
const Day = defineEntity({
  name: 'Day',
  tableName: 'days',
  properties: {
    date: p.text().primary(),
    text: p.text(),
    userId: () => owner().primary(),
  },
  primaryKeys: ['userId', 'date'],
})

/** A row that names a note by its id, as the app's rows name an exercise or a food. */
const Tag = defineEntity({
  name: 'Tag',
  tableName: 'tags',
  properties: {
    id: p.integer().primary().autoincrement(),
    noteId: () => p.manyToOne(Note).mapToPk().fieldName('note_id').nullable(),
    userId: owner,
  },
})

const toyEntities = [User, Note, Day, Tag]
const config = (options: Partial<Options>) => ({ ...options, entities: toyEntities, filters: { owner: ownerFilter([Note, Day, Tag]) } })

describeDatabases([
  { name: 'SQLite', testTimeout: timeOn.sqlite, options: async () => config(sqliteOptions(':memory:')) },
  {
    name: 'Postgres (PGlite)',
    testTimeout: timeOn.pglite,
    options: async () => config({ ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://' }),
  },
])('on $name', ({ options }) => {
  let orm: Orm
  beforeAll(async () => {
    orm = (await MikroORM.init((await options()) as Options)) as unknown as Orm
    await orm.schema.create() // PGlite starts here: seconds
  }, 120_000)
  afterAll(() => orm.close())

  /** Empty tables, two people, a note and a day each (the same name and date). */
  async function setup() {
    await orm.schema.clear()
    const em = orm.em.fork()
    const a = await createUser(em, { username: 'a', displayName: 'A', role: 'admin' })
    const b = await createUser(em, { username: 'b', displayName: 'B', role: 'member' })
    const ids: Record<string, number> = {}
    for (const [user, name] of [
      [a, 'a'],
      [b, 'b'],
    ] as const) {
      const mine = userEm(orm, user)
      ids[name] = Number(await mine.insert(Note, { name: 'same' }))
      await mine.insert(Day, { date: '2026-12-16', text: name })
    }
    return { a, b, aNote: ids.a, bNote: ids.b, as: (user: string) => userEm(orm, user) as SqlEntityManager }
  }

  /** Every row of a table, whoever's (for the tests: through the connection, around the filter). */
  const all = (table: string) =>
    orm.em
      .fork()
      .getConnection()
      .execute(`select * from ${table} order by user_id, ${table === 'days' ? 'date' : 'id'}`)

  test('without a person, nothing of anyone is read or written: every way refuses', async () => {
    const { aNote } = await setup()
    const em = orm.em.fork() as SqlEntityManager // nobody set on it
    const refused = [
      () => em.find(Note, {}),
      () => em.findOne(Note, { id: aNote }),
      () => em.count(Day, {}),
      () => em.nativeUpdate(Note, {}, { name: 'x' }),
      () => em.nativeDelete(Day, {}),
      () => em.insert(Note, { name: 'x' }),
      () => em.insertMany(Note, [{ name: 'x' }]),
      () => em.upsert(Day, { date: '2026-12-17', text: 'x' }),
      async () => em.create(Note, { name: 'x' }),
      () => em.createQueryBuilder(Note).select('*').getResultList(),
      () => em.createQueryBuilder(Note).getCount(),
      async () => em.createQueryBuilder(Note).insert({ name: 'x' }),
    ]
    for (const run of refused) await expect(run()).rejects.toThrow(NoUser)
    expect(await all('notes')).toHaveLength(2) // nothing changed
    expect(await em.count(User, {})).toBe(2) // the users table is nobody's: it needs no person
  })

  test("reading: only the person's rows, by find, findOne (also by key), count and the query builder (filtered by itself)", async () => {
    const { a, bNote, as } = await setup()
    const em = as(a)
    expect((await em.find(Note, {})).map((note) => note.userId)).toEqual([a])
    expect(await em.findOne(Note, { id: bNote })).toBeNull()
    expect(await as(a).findOne(Note, bNote)).toBeNull()
    expect(await em.count(Day, {})).toBe(1)
    expect((await em.find(Day, { date: '2026-12-16' })).map((day) => day.text)).toEqual(['a'])
    // No applyFilters called: the query builder applies them before it runs.
    expect((await em.createQueryBuilder(Note).select('*').getResultList()).map((note) => note.userId)).toEqual([a])
    expect(await em.createQueryBuilder(Note).getCount()).toBe(1)
    expect(await em.createQueryBuilder(Day).select('*').execute('all')).toHaveLength(1)
    const qb = em.createQueryBuilder(Day).select('*')
    await qb.applyFilters() // called by the code as well: applied once
    expect(await qb.execute('all')).toHaveLength(1)
  })

  test('writing: every new row is the person’s, by insert, insertMany, upsert, upsertMany, create and the query builder', async () => {
    const { a, as } = await setup()
    const em = as(a)
    await em.insert(Note, { name: 'insert' })
    await em.insertMany(Note, [{ name: 'insertMany 1' }, { name: 'insertMany 2' }])
    await em.upsert(Day, { date: '2026-12-01', text: 'upsert' })
    await em.upsertMany(Day, [{ date: '2026-12-02', text: 'upsertMany' }])
    await em.upsert(Note, { name: 'upsert by name' }, { onConflictFields: ['userId', 'name'] })
    em.create(Note, { name: 'create' })
    await em.flush()
    await em.createQueryBuilder(Note).insert({ name: 'qb' }).execute()
    await em
      .createQueryBuilder(Note)
      .insert([{ name: 'qb 1' }, { name: 'qb 2' }])
      .execute()
    await em.createQueryBuilder(Note).insert({ name: 'qb' }).onConflict(['userId', 'name']).ignore().execute()
    await em.createQueryBuilder(Note).insert({ name: 'qb' }).onConflict().ignore().execute()
    const notes = (await all('notes')).filter((row) => row.name !== 'same')
    expect(notes).toHaveLength(8) // the last two were there: ignored
    expect(new Set(notes.map((row) => row.user_id))).toEqual(new Set([a]))
    expect((await all('days')).filter((row) => row.user_id === a)).toHaveLength(3)
  })

  test("a row written as another person's is refused, also as a change; nothing is written", async () => {
    const { a, b, aNote, as } = await setup()
    const em = as(a)
    const refusals = [
      () => em.insert(Note, { name: 'x', userId: b }),
      () => em.insertMany(Note, [{ name: 'x' }, { name: 'y', userId: b }]),
      () => em.upsert(Day, { date: '2026-12-01', text: 'x', userId: b }),
      async () => em.create(Note, { name: 'x', userId: b }),
      () => em.nativeUpdate(Note, { id: aNote }, { userId: b }),
      async () => em.createQueryBuilder(Note).insert({ name: 'x', userId: b }),
      async () => em.createQueryBuilder(Note).update({ userId: b }),
    ]
    for (const run of refusals) await expect(run()).rejects.toThrow(NotYours)
    // A loaded entity given to another person by hand, then flushed.
    const note = await em.findOneOrFail(Note, { id: aNote })
    note.userId = b
    await expect(em.flush()).rejects.toThrow(NotYours)
    expect((await all('notes')).map((row) => [row.name, row.user_id])).toEqual(
      [
        ['same', a],
        ['same', b],
      ].sort((x, y) => (x[1] < y[1] ? -1 : 1)),
    )
  })

  test("changing and deleting: only the person's rows, by condition, by the query builder and by flush", async () => {
    const { a, b, bNote, as } = await setup()
    const em = as(a)
    expect(await em.nativeUpdate(Note, {}, { name: 'renamed' })).toBe(1)
    expect(await em.nativeUpdate(Note, { id: bNote }, { name: 'renamed' })).toBe(0)
    expect((await em.createQueryBuilder(Day).update({ text: 'changed' }).execute()).affectedRows).toBe(1)
    expect(await em.nativeDelete(Note, { id: bNote })).toBe(0)
    expect((await em.createQueryBuilder(Note).delete({ id: bNote }).execute()).affectedRows).toBe(0)
    // b's row by reference (never loaded, so its owner unknown): neither changed nor removed by a flush.
    const reference = em.getReference(Note, bNote)
    em.remove(reference)
    await expect(em.flush()).rejects.toThrow(NotYours)
    const other = as(a)
    other.getReference(Note, bNote).name = 'b changed by a'
    await expect(other.flush()).rejects.toThrow(NotYours)
    // a's own, loaded: changed and removed by flush.
    const mine = await em.fork().findOneOrFail(Note, { name: 'renamed' })
    const fork = as(a)
    const loaded = await fork.findOneOrFail(Note, { id: mine.id })
    loaded.name = 'flushed'
    await fork.flush()
    fork.remove(loaded)
    await fork.flush()
    expect(await as(a).count(Note, {})).toBe(0)
    expect(await as(a).createQueryBuilder(Day).delete().execute()).toMatchObject({ affectedRows: 1 })
    // b's rows as they were.
    expect((await all('notes')).map((row) => [row.name, row.user_id])).toEqual([['same', b]])
    expect((await all('days')).map((row) => [row.text, row.user_id])).toEqual([['b', b]])
  })

  test("an upsert never changes another person's row: the key includes user_id, or it is refused", async () => {
    const { a, b, as } = await setup()
    const em = as(a)
    // The same date as b's day: a's own row (a's key), b's untouched.
    await em.upsert(Day, { date: '2026-12-16', text: 'a again' })
    await as(a).upsertMany(Day, [{ date: '2026-12-16', text: 'a once more' }])
    expect((await all('days')).map((row) => [row.user_id, row.text]).sort()).toEqual(
      [
        [a, 'a once more'],
        [b, 'b'],
      ].sort(),
    )
    // By a key without user_id (the id, a name alone): refused, before anything is sent.
    const [bNote] = await as(b).find(Note, {})
    await expect(em.upsert(Note, { id: bNote.id, name: 'taken over' })).rejects.toThrow(NotYours)
    await expect(em.upsert(Note, { name: 'same' }, { onConflictFields: ['name'] })).rejects.toThrow(NotYours)
    await expect(em.upsert(Day, { text: 'no date' } as never)).rejects.toThrow('needs its whole primary key')
    await expect(Promise.resolve().then(() => em.createQueryBuilder(Note).insert({ name: 'same' }).onConflict('name').merge())).rejects.toThrow(NotYours)
    // With user_id in the target: a's own row.
    await em.upsert(Note, { name: 'same' }, { onConflictFields: ['userId', 'name'] })
    expect((await all('notes')).map((row) => [row.user_id, row.name]).sort()).toEqual(
      [
        [a, 'same'],
        [b, 'same'],
      ].sort(),
    )
  })

  test("a row can't name another person's row: refused by every way of writing, as an id no row has", async () => {
    const { a, aNote, bNote, as } = await setup()
    const em = as(a)
    const [tag] = [Number(await em.insert(Tag, { noteId: aNote }))] // a's own note: fine
    const refusals = [
      () => em.insert(Tag, { noteId: bNote }),
      () => em.insertMany(Tag, [{ noteId: aNote }, { noteId: bNote }]),
      () => em.upsert(Tag, { id: tag, noteId: bNote, userId: a } as never, { onConflictFields: ['id', 'userId'] as never }),
      () => em.upsertMany(Tag, [{ id: tag, noteId: String(bNote) }] as never, { onConflictFields: ['id', 'userId'] as never }),
      () => em.nativeUpdate(Tag, { id: tag }, { noteId: bNote }),
      () => em.createQueryBuilder(Tag).insert({ noteId: bNote }).execute(),
      () => em.createQueryBuilder(Tag).update({ noteId: bNote }).where({ id: tag }).execute(),
      async () => {
        em.create(Tag, { noteId: bNote })
        await em.flush()
      },
    ]
    for (const run of refusals) await expect(run()).rejects.toThrow(ForeignKeyConstraintViolationException)
    // An id no row has: the same exception. So is one no row can have, which Postgres would round to another row's
    // (1.5) or refuse with another error, and SQLite would look up as it came.
    for (const noteId of [999, 1.5, 2_147_483_648, NaN, 'abc', '1.5', true])
      await expect(as(a).insert(Tag, { noteId } as never), String(noteId)).rejects.toThrow('no such Note')
    expect((await all('tags')).map((row) => [row.note_id, row.user_id])).toEqual([[aNote, a]])
    // A loaded one changed to name b's note, then flushed.
    const fork = as(a)
    const loaded = await fork.findOneOrFail(Tag, { id: tag })
    loaded.noteId = bNote
    await expect(fork.flush()).rejects.toThrow(ForeignKeyConstraintViolationException)
    expect((await all('tags')).map((row) => row.note_id)).toEqual([aNote])
    // No id at all: nothing to look up.
    await as(a).insert(Tag, { noteId: null })
    expect(await as(a).count(Tag, {})).toBe(2)
  })

  test('the filter is not switched off, nor given another person', async () => {
    const { a, b, as } = await setup()
    const em = as(a)
    const ways = [
      () => em.find(Note, {}, { filters: false }),
      () => em.find(Note, {}, { filters: { owner: false } }),
      () => em.findOne(Note, {}, { filters: { owner: { userId: b } } }),
      () => em.count(Day, {}, { filters: false }),
      () => em.nativeDelete(Note, {}, { filters: false }),
      () => em.nativeUpdate(Note, {}, { name: 'x' }, { filters: { owner: false } }),
      () => em.createQueryBuilder(Note).select('*').applyFilters({ owner: false }),
    ]
    for (const run of ways) await expect(run()).rejects.toThrow(NotYours)
    expect(await em.find(Note, {}, { filters: { owner: true } })).toHaveLength(1)
    expect(await em.find(Note, {}, { filters: ['owner'] })).toHaveLength(1)
    expect(() => em.createQueryBuilder(Note).truncate()).toThrow(NotYours)
    expect(await all('notes')).toHaveLength(2)
  })

  test('a fork, a transaction and a fork in it are the same person’s; asUser sets another', async () => {
    const { a, b, as } = await setup()
    const em = as(a)
    expect(await em.fork().count(Note, {})).toBe(1)
    await em.transactional(async (tx) => {
      expect((await tx.find(Day, {})).map((day) => day.text)).toEqual(['a'])
      expect((await asUser(tx.fork({ keepTransactionContext: true }), b).find(Day, {})).map((day) => day.text)).toEqual(['b'])
      expect((await tx.find(Day, {})).map((day) => day.text)).toEqual(['a'])
    })
  })
})

// The app's own tables: every table of someone's data is owned, and the app's ways of writing them (the routes' data
// functions) give each person their own rows, also under the same keys. Two people at the ORM level; what every route
// answers to whom is the isolation suite's.
describeDatabases(testDatabases)("the app's tables on $name", (database) => {
  test('every table but the users, the instance settings and the sign-in tables is someone’s, with the filter on', async () => {
    const owned = ownedEntities.map((entity) => entity.meta.tableName).sort()
    const instance = ['users', 'instance_settings', 'devices', 'sessions', 'invites', 'identities', 'passkeys', 'known_devices', 'api_tokens']
    const all = entities.map((entity) => entity.meta.tableName).filter((table) => !instance.includes(table))
    expect(owned).toEqual(all.sort())
    const { orm } = await database.open()
    for (const entity of ownedEntities) await expect(orm.em.fork().count(entity as never, {}), entity.meta.tableName).rejects.toThrow(NoUser)
  })

  test('two people under the same keys: each their own rows, by every way the app writes', async () => {
    const { orm } = await database.open()
    const a = await firstUserId(orm.em.fork())
    const b = await createUser(orm.em.fork(), { username: 'b', displayName: 'B', role: 'member' })
    for (const user of [a, b]) {
      const em = userEm(orm, user) as SqlEntityManager
      await em.upsert(Weight, { date: '2026-12-16', kg: user === a ? 80 : 60 }) // upsert by the key (user_id, date)
      await addStarter(em, { groups: true }) // query builder inserts, ON CONFLICT (user_id, name)
      const exercise = Number(await em.insert(Exercise, { name: 'Squat' })) // the same name: unique per person
      await em.insert(SetLog, { date: '2026-12-16', exerciseId: exercise, setsDone: 1 })
      await em.insert(SetDetail, { setLog: [user, '2026-12-16', exercise], setNumber: 1, reps: user === a ? 5 : 3 })
      await em.createQueryBuilder(SkippedExercise).insert({ date: '2026-12-17', exerciseId: exercise }).onConflict().ignore().execute()
      await em.insert(DiaryEntry, { date: '2026-12-16', meal: 'lunch', name: 'Soup', kcal: 100, createdAt: 't', sort: 1 })
      expect(await completePastDays(em, '2026-12-18')).toEqual(['2026-12-16']) // ON CONFLICT (user_id, date)
    }
    const as = (user: string) => userEm(orm, user)
    expect((await as(a).find(Weight, {})).map((row) => row.kg)).toEqual([80])
    expect((await as(b).find(Weight, {})).map((row) => row.kg)).toEqual([60])
    for (const user of [a, b]) {
      expect(await as(user).count(MuscleGroup, {})).toBe(12)
      expect((await as(user).find(SetDetail, {})).map((row) => [row.setLog[0], row.reps])).toEqual([[user, user === a ? 5 : 3]])
      expect(await as(user).count(SkippedExercise, {})).toBe(1)
      expect(await as(user).count(DayStatus, { complete: 1 })).toBe(1)
    }
    // A's set changed and deleted as B: nothing happens; B can't hang a set on A's log, by the key or by the database.
    const [aLog] = await as(a).find(SetLog, {})
    expect(await as(b).nativeUpdate(SetDetail, { setLog: [a, '2026-12-16', aLog.exerciseId] } as never, { reps: 99 })).toBe(0)
    expect(await as(b).nativeDelete(SetLog, { exerciseId: aLog.exerciseId })).toBe(0)
    await expect(as(b).insert(SetDetail, { setLog: [a, '2026-12-16', aLog.exerciseId], setNumber: 2 })).rejects.toThrow(NotYours)
    await expect(as(b).insert(SetDetail, { setLog: [b, '2026-12-16', aLog.exerciseId], setNumber: 2 })).rejects.toThrow(/foreign key/i)
    expect((await as(a).find(SetDetail, {})).map((row) => row.reps)).toEqual([5])
    // Deleting a person takes their rows with them, and nobody else's.
    await orm.em.fork().nativeDelete(User, { id: b })
    const rows = async (table: string) => (await orm.em.fork().getConnection().execute(`select user_id from ${table}`)).map((row) => row.user_id)
    for (const table of ['weights', 'muscle_groups', 'exercises', 'set_logs', 'set_details', 'skipped_exercises', 'day_status'])
      expect(new Set(await rows(table)), table).toEqual(new Set([a]))
  })
})
