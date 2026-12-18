import { rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { openDatabase } from '../db.ts'
import { compendium, searchCompendium } from './activities.ts'
import { curatedCodes } from './curated.ts'
import { Exercise } from '../training/plan.ts'
import { appWithoutLogin, firstUserEm, testApp, testDatabases } from '../test-databases.ts'

async function newApp() {
  return (await testApp()).app
}

describe('Compendium', () => {
  test('holds the 2024 Adult Compendium with unique codes', () => {
    expect(compendium).toHaveLength(1111)
    expect(new Set(compendium.map((a) => a.code)).size).toBe(1111)
    expect(compendium.find((a) => a.code === '15534')).toEqual({
      code: '15534',
      met: 8.8,
      heading: 'Sports',
      description: 'Rock climbing, free boulder',
    })
  })

  test('every curated code is in it', () => {
    const codes = new Set(compendium.map((a) => a.code))
    expect(curatedCodes.filter((code) => !codes.has(code))).toEqual([])
    expect(new Set(curatedCodes).size).toBe(curatedCodes.length)
  })

  test('search matches all words, curated activities first', () => {
    const found = searchCompendium('walking brisk')
    expect(found[0]).toMatchObject({ code: '17200', curated: true })
    expect(found.every((a) => /walking/i.test(a.description + a.heading) && /brisk/i.test(a.description))).toBe(true)
    expect(searchCompendium('boulder').map((a) => a.code)).toEqual(['15534'])
  })

  test('without a query the curated list comes back', async () => {
    const { body } = await request(await newApp()).get('/api/activities/search').expect(200)
    expect(body.map((a: { code: string }) => a.code)).toEqual(curatedCodes)
    const found = await request(await newApp()).get('/api/activities/search?q=yoga%20power').expect(200)
    expect(found.body).toEqual([
      { code: '02160', met: 4, heading: 'Conditioning Exercise', description: 'Yoga, Power', curated: true },
    ])
  })
})

describe('manual activities', () => {
  test('store minutes and a kcal snapshot from the current weight', async () => {
    const app = await newApp()
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    const { body } = await request(app)
      .post('/api/days/2026-11-10/activities')
      .send({ code: '17200', minutes: 45, note: 'to work' })
      .expect(201)
    expect(body).toEqual({ id: 1, date: '2026-11-10', code: '17200', minutes: 45, kcal: expect.closeTo(3.8 * 80 * 0.75), note: 'to work' })

    // A later weigh-in does not change the snapshot.
    await request(app).put('/api/weights/2026-11-10').send({ kg: 70 })
    const day = await request(app).get('/api/days/2026-11-10/activities').expect(200)
    expect(day.body).toEqual([
      {
        source: 'manual',
        id: 1,
        code: '17200',
        description: 'Walking, 3.5 to 3.9 mph, level, brisk, firm surface, walking for exercise',
        met: 4.8,
        minutes: 45,
        kcal: expect.closeTo(228),
        note: 'to work',
        setMinutes: null,
        overridden: false,
      },
    ])
  })

  test('can be deleted', async () => {
    const app = await newApp()
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    await request(app).post('/api/days/2026-11-10/activities').send({ code: '02175', minutes: 30 })
    await request(app).delete('/api/activities/1').set('X-Pumpernickel', '1').expect(204)
    await request(app).get('/api/days/2026-11-10/activities').expect(200, [])
  })

  test('need a known code, minutes and a weight', async () => {
    const app = await newApp()
    await request(app).post('/api/days/2026-11-10/activities').send({ code: '02175', minutes: 30 }).expect(400)
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    await request(app).post('/api/days/2026-11-10/activities').send({ code: '99999', minutes: 30 }).expect(400)
    await request(app).post('/api/days/2026-11-10/activities').send({ code: '02175', minutes: 0 }).expect(400)
    for (const minutes of [1441, 1e308]) await request(app).post('/api/days/2026-11-10/activities').send({ code: '02175', minutes }).expect(400) // more than a day
    await request(app).get('/api/days/2026-11-10/activities').expect(200, [])
  })
})

describe('from training', () => {
  async function seed() {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Bench press', groupIds: [] }) // 1
    await request(app).post('/api/exercises').send({ name: 'Rows', groupIds: [] }) // 2
    await request(app).post('/api/exercises').send({ name: 'Bouldering', groupIds: [] }) // 3
    await request(app).put('/api/training-activities/3').send({ activityCode: '15534', minutesPerSet: 90 })
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    return app
  }

  test('new exercises count as resistance training, 3 minutes per set', async () => {
    const app = await seed()
    const { body } = await request(app).get('/api/training-activities').expect(200)
    expect(body).toEqual([
      { exerciseId: 1, activityCode: '02054', minutesPerSet: 3 },
      { exerciseId: 2, activityCode: '02054', minutesPerSet: 3 },
      { exerciseId: 3, activityCode: '15534', minutesPerSet: 90 },
    ])
  })

  test('done sets give minutes and kcal per activity', async () => {
    const app = await seed()
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 4 })
    await request(app).put('/api/days/2026-11-10/exercises/2').send({ setsDone: 3 })
    await request(app).put('/api/days/2026-11-10/exercises/3').send({ setsDone: 1 })

    const { body } = await request(app).get('/api/days/2026-11-10/activities').expect(200)
    expect(body).toEqual([
      {
        source: 'training',
        id: null,
        code: '02054',
        description: 'Resistance (weight) training, multiple exercises, 8-15 reps at varied resistance',
        met: 3.5,
        minutes: 21,
        kcal: expect.closeTo(2.5 * 80 * (21 / 60)),
        note: 'Bench press, Rows',
        setMinutes: 21,
        overridden: false,
      },
      expect.objectContaining({ code: '15534', minutes: 90, kcal: expect.closeTo(7.8 * 80 * 1.5), note: 'Bouldering' }),
    ])
  })

  test('not done, skipped and uncounted exercises count nothing', async () => {
    const app = await seed()
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 0 })
    await request(app).put('/api/days/2026-11-10/exercises/2').send({ setsDone: 3 })
    await request(app).put('/api/days/2026-11-10/exercises/2/skip').send({})
    await request(app).put('/api/days/2026-11-10/exercises/3').send({ setsDone: 1 })
    await request(app).put('/api/training-activities/3').send({ activityCode: null, minutesPerSet: 90 })
    await request(app).get('/api/days/2026-11-10/activities').expect(200, [])
  })

  test('minutes can be overridden for a date and reset', async () => {
    const app = await seed()
    await request(app).put('/api/days/2026-11-10/exercises/3').send({ setsDone: 1 })
    await request(app).put('/api/days/2026-11-10/training-minutes/15534').send({ minutes: 120 }).expect(204)

    let { body } = await request(app).get('/api/days/2026-11-10/activities')
    expect(body[0]).toMatchObject({ code: '15534', minutes: 120, setMinutes: 90, overridden: true, kcal: expect.closeTo(1248) })
    // The override stays when sets change, and belongs to that date only.
    await request(app).put('/api/days/2026-11-10/exercises/3').send({ setsDone: 2 })
    expect((await request(app).get('/api/days/2026-11-10/activities')).body[0]).toMatchObject({ minutes: 120, setMinutes: 180 })
    await request(app).put('/api/days/2026-11-11/exercises/3').send({ setsDone: 1 })
    expect((await request(app).get('/api/days/2026-11-11/activities')).body[0]).toMatchObject({ minutes: 90, overridden: false })

    await request(app).delete('/api/days/2026-11-10/training-minutes/15534').set('X-Pumpernickel', '1').expect(204)
    ;({ body } = await request(app).get('/api/days/2026-11-10/activities'))
    expect(body[0]).toMatchObject({ minutes: 180, overridden: false })
  })

  test('kcal are left out before the first weigh-in', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Bench press', groupIds: [] })
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 2 })
    expect((await request(app).get('/api/days/2026-11-10/activities')).body[0]).toMatchObject({ minutes: 6, kcal: null })
  })

  test('refuses unknown codes, negative minutes and more than a day', async () => {
    const app = await seed()
    await request(app).put('/api/training-activities/1').send({ activityCode: '00000', minutesPerSet: 3 }).expect(400)
    await request(app).put('/api/training-activities/1').send({ activityCode: '02054', minutesPerSet: -1 }).expect(400)
    await request(app).put('/api/days/2026-11-10/training-minutes/02054').send({ minutes: 'long' }).expect(400)
    for (const minutes of [1441, 1e308]) {
      await request(app).put('/api/training-activities/1').send({ activityCode: '02054', minutesPerSet: minutes }).expect(400)
      await request(app).put('/api/days/2026-11-10/training-minutes/02054').send({ minutes }).expect(400)
    }
  })

  test('existing exercises get sensible defaults once when the columns are added', async () => {
    const path = join(tmpdir(), `training-activity-migration-${process.pid}.db`)
    rmSync(path, { force: true })
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
        measure TEXT NOT NULL DEFAULT 'reps', archived INTEGER NOT NULL DEFAULT 0);
      INSERT INTO exercises (name, measure) VALUES ('Push-ups', 'reps'), ('Bouldering', 'reps'), ('Light hangs', 'seconds'),
        ('Max hangs', 'seconds'), ('Hollow hold', 'seconds');
    `)
    old.close()

    const app = appWithoutLogin(await openDatabase(path))
    const expected = [
      { exerciseId: 1, activityCode: '02054', minutesPerSet: 3 },
      { exerciseId: 2, activityCode: '15537', minutesPerSet: 90 },
      { exerciseId: 3, activityCode: '02024', minutesPerSet: 10 },
      { exerciseId: 4, activityCode: '02022', minutesPerSet: 3.5 },
      { exerciseId: 5, activityCode: '02024', minutesPerSet: 2 },
    ]
    await request(app).get('/api/training-activities').expect(200, expected)

    // Opening again keeps what was changed since.
    await request(app).put('/api/training-activities/1').send({ activityCode: '02050', minutesPerSet: 4 })
    const reopened = appWithoutLogin(await openDatabase(path))
    expect((await request(reopened).get('/api/training-activities')).body[0]).toEqual({
      exerciseId: 1,
      activityCode: '02050',
      minutesPerSet: 4,
    })
    rmSync(path)
  })

  test('a migration that fails half-way leaves nothing behind, so the defaults are set on the next start', async () => {
    const path = join(tmpdir(), `training-activity-migration-fail-${process.pid}.db`)
    rmSync(path, { force: true })
    const old = new DatabaseSync(path)
    old.exec(`
      CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
        measure TEXT NOT NULL DEFAULT 'reps', archived INTEGER NOT NULL DEFAULT 0);
      INSERT INTO exercises (name, measure) VALUES ('Hollow hold', 'seconds');
      CREATE TRIGGER fail BEFORE UPDATE ON exercises BEGIN SELECT RAISE(ABORT, 'crash'); END;
    `)
    old.close()
    await expect(openDatabase(path)).rejects.toThrow('crash') // after the columns were added, before the defaults
    const check = new DatabaseSync(path)
    expect(check.prepare("SELECT 1 FROM pragma_table_info('exercises') WHERE name = 'activity_code'").get()).toBeUndefined()
    check.exec('DROP TRIGGER fail')
    check.close()

    const app = appWithoutLogin(await openDatabase(path))
    await request(app).get('/api/training-activities').expect(200, [{ exerciseId: 1, activityCode: '02024', minutesPerSet: 2 }])
    rmSync(path)
  })
})

// The ORM's tables of this module on every database (test-databases.ts): manual activities and the minutes set by
// hand ("From training"'s done sets: training-databases.test.ts).
describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  async function newApp() {
    const { orm } = await database.open()
    return { app: appWithoutLogin(orm), orm }
  }

  test('manual activities: the kcal snapshot, oldest first, deleted by id (not by an :id no row can have)', async () => {
    const { app } = await newApp()
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80.5 })
    const first = (await request(app).post('/api/days/2026-11-10/activities').send({ code: '17200', minutes: 45, note: 'to work' }).expect(201)).body
    const second = (await request(app).post('/api/days/2026-11-10/activities').send({ code: '02175', minutes: 30 }).expect(201)).body
    expect(first).toEqual({ id: first.id, date: '2026-11-10', code: '17200', minutes: 45, kcal: 3.8 * 80.5 * 0.75, note: 'to work' })
    expect(second.id).toBeGreaterThan(first.id)
    const day = async () => (await request(app).get('/api/days/2026-11-10/activities').expect(200)).body
    expect((await day()).map((a: { id: number; kcal: number }) => [a.id, a.kcal])).toEqual([
      [first.id, first.kcal],
      [second.id, second.kcal],
    ])
    for (const id of ['abc', '1.5', '99999999999']) await request(app).delete(`/api/activities/${id}`).set('X-Pumpernickel', '1').expect(204)
    expect(await day()).toHaveLength(2)
    await request(app).delete(`/api/activities/${first.id}`).set('X-Pumpernickel', '1').expect(204)
    expect((await day()).map((a: { id: number }) => a.id)).toEqual([second.id])
  })

  test('minutes set by hand: replaced on the same date, ordered by code, reset', async () => {
    const { app } = await newApp()
    await request(app).put('/api/days/2026-11-10/training-minutes/15534').send({ minutes: 60 }).expect(204)
    await request(app).put('/api/days/2026-11-10/training-minutes/02054').send({ minutes: 20 }).expect(204)
    await request(app).put('/api/days/2026-11-10/training-minutes/15534').send({ minutes: 90.5 }).expect(204)
    await request(app).put('/api/days/2026-11-11/training-minutes/02054').send({ minutes: 5 }).expect(204)
    const day = async () =>
      (await request(app).get('/api/days/2026-11-10/activities').expect(200)).body.map((a: { code: string; minutes: number; kcal: null }) => [
        a.code,
        a.minutes,
        a.kcal,
      ])
    expect(await day()).toEqual([
      ['02054', 20, null],
      ['15534', 90.5, null],
    ])
    await request(app).delete('/api/days/nope/training-minutes/02054').set('X-Pumpernickel', '1').expect(204)
    await request(app).delete('/api/days/2026-11-10/training-minutes/02054').set('X-Pumpernickel', '1').expect(204)
    expect(await day()).toEqual([['15534', 90.5, null]])
  })

  test("the exercises' activities, by id; an :exerciseId no row can have changes nothing", async () => {
    const { app, orm } = await newApp()
    const em = await firstUserEm(orm)
    for (const name of ['Bench press', 'Plank']) await em.insert(Exercise, { name })
    const ids = (await em.find(Exercise, {}, { orderBy: { id: 'asc' } })).map((e) => e.id)
    await request(app).put(`/api/training-activities/${ids[1]}`).send({ activityCode: null, minutesPerSet: 1.5 }).expect(200, {
      exerciseId: ids[1],
      activityCode: null,
      minutesPerSet: 1.5,
    })
    await request(app).put('/api/training-activities/abc').send({ activityCode: '15534', minutesPerSet: 1 }).expect(200, {
      exerciseId: null,
      activityCode: '15534',
      minutesPerSet: 1,
    })
    expect((await request(app).get('/api/training-activities').expect(200)).body).toEqual([
      { exerciseId: ids[0], activityCode: '02054', minutesPerSet: 3 },
      { exerciseId: ids[1], activityCode: null, minutesPerSet: 1.5 },
    ])
  })
})
