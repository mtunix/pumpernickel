// What an exercise needs (exercises.equipment), what you usually have (the person's setting equipment) and what there
// is on a holiday (plans.equipment): stored, answered, refused, and where the library fills it in.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Migrator } from '@mikro-orm/migrations'
import request from 'supertest'
import { openSqlite, sqliteConnection, sqliteOrm } from '../platform/orm.ts'
import { firstUserEm, testApp, testDatabase } from '../testing/test-databases.ts'
import { Plan } from './entities.ts'

const noList = { error: 'equipment is a list of equipment ids (none: an empty list), or null.' }

describe('what an exercise needs', () => {
  async function withDips(body: object = {}) {
    const { app } = await testApp()
    const { body: dips } = await request(app)
      .post('/api/exercises')
      .send({ name: 'Dips', groupIds: [], ...body })
      .expect(201)
    const put = (body: object) => request(app).put(`/api/exercises/${dips.id}`).send(body)
    const saved = async () => (await request(app).get('/api/exercises').expect(200)).body[0].equipment
    return { app, dips, put, saved }
  }

  test('not said (null) until it is; none needed is an empty list; left out of a change it stays', async () => {
    const { dips, put, saved } = await withDips()
    expect(dips.equipment).toBeNull()
    expect((await put({ ...dips, equipment: ['bands', 'dip-bars', 'bands'] }).expect(200)).body.equipment).toEqual(['dip-bars', 'bands']) // once each, in the list's order
    const { equipment: _, ...older } = dips
    await put({ ...older, name: 'Ring dips' }).expect(200)
    expect(await saved()).toEqual(['dip-bars', 'bands'])
    await put({ ...dips, equipment: [] }).expect(200)
    expect(await saved()).toEqual([])
    await put({ ...dips, equipment: null }).expect(200)
    expect(await saved()).toBeNull()
  })

  test('a new one may say it; what is no list of equipment is refused (400), nothing written', async () => {
    const { app, dips, put, saved } = await withDips({ equipment: ['dip-bars'] })
    expect(dips.equipment).toEqual(['dip-bars'])
    for (const equipment of ['dip-bars', ['trampoline'], [1], {}, false]) {
      await put({ ...dips, equipment }).expect(400, noList)
      await request(app).post('/api/exercises').send({ name: 'Rows', groupIds: [], equipment }).expect(400, noList)
    }
    expect(await saved()).toEqual(['dip-bars'])
    expect((await request(app).get('/api/exercises')).body).toHaveLength(1)
  })

  test('a copy needs the same', async () => {
    const { app, dips } = await withDips({ equipment: [] })
    expect((await request(app).post(`/api/exercises/${dips.id}/copy`).send({ name: 'Bar dips' }).expect(201)).body.equipment).toEqual([])
  })

  test('linking to the library fills it in only when it is not said; it goes with the link, what was changed stays', async () => {
    const { app, dips, put } = await withDips()
    const link = async (libraryId: string | null) =>
      (await request(app).put(`/api/exercises/${dips.id}/library`).send({ libraryId }).expect(200)).body.equipment
    expect(await link('dip')).toEqual(['dip-bars'])
    expect(await link('dip')).toEqual(['dip-bars']) // sent again: the same
    expect(await link('overhead-press')).toEqual(['barbell']) // linked to the wrong one: the right one's
    expect(await link(null)).toBeNull()
    await put({ ...dips, equipment: [] }).expect(200) // between two chairs
    expect(await link('dip')).toEqual([])
    expect(await link(null)).toEqual([])
  })

  test('one added from the library says what it needs, also when that is nothing', async () => {
    const { app } = await testApp()
    await request(app)
      .post('/api/setup/starter')
      .send({ exercises: ['weighted-pull-up', 'plank'] })
      .expect(200)
    expect((await request(app).get('/api/exercises')).body.map((e: { equipment: string[] }) => e.equipment)).toEqual([['added-weight', 'pull-up-bar'], []])
  })
})

test('your usual kit: everything (null) until you say; an empty list is none; exported as equipment', async () => {
  const { app } = await testApp()
  const put = (equipment: unknown) => request(app).put('/api/settings').send({ equipment })
  const saved = async () => (await request(app).get('/api/settings').expect(200)).body.equipment
  expect(await saved()).toBeNull()
  expect((await put(['pull-up-bar', 'bands', 'hangboard']).expect(200)).body.equipment).toEqual(['pull-up-bar', 'bands', 'hangboard'])
  for (const equipment of ['bands', ['trampoline'], [null]]) await put(equipment).expect(400, noList)
  expect(await saved()).toEqual(['pull-up-bar', 'bands', 'hangboard'])
  expect((await request(app).get('/api/export.json').expect(200)).body.app_settings).toContainEqual({
    key: 'equipment',
    value: '["pull-up-bar","bands","hangboard"]',
  })
  await put([]).expect(200)
  expect(await saved()).toEqual([])
  await put(null).expect(200)
  expect(await saved()).toBeNull()
})

describe('what there is on a holiday', () => {
  const dates = { startsOn: '2027-02-10', endsOn: '2027-02-18' }

  test('your usual kit (null) until it says; left out of a change it stays; the day says it with its holiday', async () => {
    const { app } = await testApp()
    const { body: holiday } = await request(app).post('/api/holidays').send(dates).expect(201)
    expect(holiday).toEqual({ id: holiday.id, ...dates, note: '', apart: [], equipment: null })
    const put = (body: object) => request(app).put(`/api/holidays/${holiday.id}`).send(body)
    expect((await put({ ...dates, equipment: ['bands', 'pull-up-bar'] }).expect(200)).body.equipment).toEqual(['pull-up-bar', 'bands'])
    expect((await put({ ...dates, note: 'Kit by the sea' }).expect(200)).body).toMatchObject({ note: 'Kit by the sea', equipment: ['pull-up-bar', 'bands'] })
    for (const equipment of ['bands', ['trampoline']]) await put({ ...dates, equipment }).expect(400, noList)
    expect((await request(app).get('/api/days/2027-02-12').expect(200)).body.holiday.equipment).toEqual(['pull-up-bar', 'bands'])
    await put({ ...dates, equipment: null }).expect(200)
    expect((await request(app).get('/api/holidays').expect(200)).body[0].equipment).toBeNull()
  })

  test('a new holiday may say it', async () => {
    const { app } = await testApp()
    expect(
      (
        await request(app)
          .post('/api/holidays')
          .send({ ...dates, equipment: [] })
          .expect(201)
      ).body.equipment,
    ).toEqual([])
    await request(app).post('/api/holidays').send({ startsOn: '2027-02-01', endsOn: '2027-02-02', equipment: 'bands' }).expect(400, noList)
  })

  test('only a holiday has it: a usual plan with one is refused by the database', async () => {
    const em = await firstUserEm((await testDatabase()).orm)
    await expect(em.insert(Plan, { startsOn: '2027-01-01', equipment: 'bands' })).rejects.toThrow(/plans_equipment_check/)
  })
})

describe('the migration, which makes the plans table again on SQLite', () => {
  let dir: string
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'pumpernickel-test-'))))
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  test('keeps the plans and every row that points to them', async () => {
    const path = join(dir, 'training.db')
    const before = sqliteOrm(path)
    await (before.migrator as Migrator).up({ to: 'Migration20261224215310_climbs' })
    const db = await sqliteConnection(before)
    const { id: user } = db.prepare('SELECT id FROM users').get() as { id: string }
    db.exec(`
      INSERT INTO exercises (id, name, library_id, user_id) VALUES (1, 'Military press', 'overhead-press', '${user}'), (2, 'Dips', NULL, '${user}');
      INSERT INTO plans (id, kind, starts_on, ends_on, note, user_id) VALUES
        (3, 'usual', '2026-01-05', NULL, 'first', '${user}'), (7, 'usual', '2026-06-01', NULL, '', '${user}'), (9, 'holiday', '2027-02-10', '2027-02-18', 'Bands', '${user}');
      INSERT INTO plan_entries (id, plan_id, weekday, position, exercise_id, sets, reps, notes, optional, minutes, user_id) VALUES
        (1, 3, 1, 1, 1, '4', '8–12', '', 0, NULL, '${user}'), (2, 7, 1, 1, 2, '5–6', '8', 'slow', 1, 20, '${user}'), (3, 9, 3, 2, 2, '3', '15', '', 0, NULL, '${user}');
      INSERT INTO kept_apart (user_id, plan_id, exercise_id) VALUES ('${user}', 9, 2);
    `)
    const rows = (from: typeof db, table: string) => from.prepare(`SELECT * FROM ${table} ORDER BY 1, 2, 3`).all()
    const [plans, entries, apart, exercises] = ['plans', 'plan_entries', 'kept_apart', 'exercises'].map((table) => rows(db, table))
    await before.close()

    const orm = await openSqlite(path, () => {})
    try {
      const after = await sqliteConnection(orm)
      expect(rows(after, 'plans')).toEqual(plans.map((row) => ({ ...row, equipment: null })))
      expect(rows(after, 'plan_entries')).toEqual(entries)
      expect(entries).toHaveLength(3)
      expect(rows(after, 'kept_apart')).toEqual(apart)
      expect(apart).toHaveLength(1)
      expect(rows(after, 'exercises')).toEqual(exercises.map((row) => ({ ...row, equipment: null }))) // not said, linked or not
      expect(after.prepare('PRAGMA foreign_key_check').all()).toEqual([])
      expect(after.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
      expect(() => after.exec('DELETE FROM plans WHERE id = 9')).not.toThrow()
      expect(rows(after, 'kept_apart')).toEqual([]) // still pointing to it: gone with it
      expect(rows(after, 'plan_entries')).toHaveLength(2)
    } finally {
      await orm.close()
    }
  })
})
