// Plans over time: each applies from its start date until the next one starts; days use the plan of their date.
import { DatabaseSync } from 'node:sqlite'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from '../app.ts'
import { openDatabase } from '../db.ts'
import { sqliteConnection } from '../platform/orm.ts'
import { testApp } from '../testing/test-databases.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }) // Monday 7 December
})
afterEach(() => vi.useRealTimers())

const entry = { sets: '4', reps: '4–8', notes: '', optional: false }

/** Push-ups on Mondays since 2 Nov; Narrow push-ups instead from 7 Dec. */
async function withTwoPlans() {
  const app = (await testApp()).app
  await request(app).post('/api/groups').send({ name: 'Chest' })
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Push-ups', groupIds: [1] })
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Narrow push-ups', groupIds: [1] })
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Dips', groupIds: [1] })
  await request(app).put('/api/plans/1').send({ startsOn: '2026-11-02' }).expect(200)
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 1, exerciseId: 1 })
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 3, exerciseId: 3 })
  const { body: plan } = await request(app).post('/api/plans').send({ startsOn: '2026-12-07', note: ' Narrow for progression ' }).expect(201)
  const pushUps = (await request(app).get(`/api/plan?plan=${plan.id}`)).body.find((e: { exerciseId: number }) => e.exerciseId === 1)
  await request(app)
    .put(`/api/plan/${pushUps.id}`)
    .send({ ...pushUps, exerciseId: 2 })
  return app
}

const planned = async (app: ReturnType<typeof createApp>, date: string) =>
  (await request(app).get(`/api/days/${date}`)).body.entries.map((e: { name: string; extra: boolean }) => `${e.name}${e.extra ? ' (extra)' : ''}`)

test('there is always a plan; a new database starts it today', async () => {
  const app = (await testApp()).app
  await request(app)
    .get('/api/plans')
    .expect(200, [{ id: 1, startsOn: '2026-12-07', endsOn: null, note: '' }])
})

test('a new plan copies the last one and ends it the day before', async () => {
  const app = await withTwoPlans()
  await request(app)
    .get('/api/plans')
    .expect(200, [
      { id: 1, startsOn: '2026-11-02', endsOn: '2026-12-06', note: '' },
      {
        id: 2,
        startsOn: '2026-12-07',
        endsOn: null,
        note: 'Narrow for progression',
      },
    ])
  const exercisesOf = async (query: string) => (await request(app).get(`/api/plan${query}`)).body.map((e: { exerciseId: number }) => e.exerciseId)
  expect(await exercisesOf('')).toEqual([2, 3]) // the plan of today
  await request(app).get('/api/plan?plan=9').expect(404)
})

test('each day shows the plan of its date; the first plan also covers the days before it', async () => {
  const app = await withTwoPlans()
  await request(app).put('/api/days/2026-11-30/exercises/1').send({ setsDone: 3 })
  expect(await planned(app, '2026-10-26')).toEqual(['Push-ups'])
  expect(await planned(app, '2026-11-30')).toEqual(['Push-ups'])
  expect(await planned(app, '2026-12-07')).toEqual(['Narrow push-ups'])
  await request(app).put('/api/days/2026-12-07/exercises/1').send({ setsDone: 2 })
  expect(await planned(app, '2026-12-07')).toEqual(['Narrow push-ups', 'Push-ups (extra)'])
})

test('the week counts what is still planned from each day’s own plan', async () => {
  const app = await withTwoPlans()
  await request(app).post('/api/plans').send({ startsOn: '2026-12-09' }).expect(201) // Wednesday: no dips from then on
  const plan3 = (await request(app).get('/api/plan?plan=3')).body
  await request(app)
    .delete(`/api/plan/${plan3.find((e: { exerciseId: number }) => e.exerciseId === 3).id}`)
    .set('X-Pumpernickel', '1')
    .expect(204)
  const { body } = await request(app).get('/api/weeks/2026-12-07?from=2026-12-07')
  expect(body.groups[0].setsPlanned).toBe(4) // Monday's narrow push-ups only
  const { body: before } = await request(app).get('/api/weeks/2026-11-30?from=2026-11-30')
  expect(before.groups[0].setsPlanned).toBe(8) // push-ups and dips
})

test('a new plan starts after the last one; dates stay in order', async () => {
  const app = await withTwoPlans()
  await request(app).post('/api/plans').send({ startsOn: '2026-12-07' }).expect(409)
  await request(app).post('/api/plans').send({ startsOn: 'soon' }).expect(400)
  await request(app).put('/api/plans/2').send({ startsOn: '2026-11-02' }).expect(409)
  await request(app).put('/api/plans/9').send({ note: 'x' }).expect(404)
  await request(app).put('/api/plans/2').send({ startsOn: 'soon' }).expect(400)
  await request(app).put('/api/plans/9').send({ startsOn: 'soon' }).expect(404) // an unknown plan answers first
  await request(app).put('/api/plans/2').send({ startsOn: '2026-12-08', note: '' }).expect(200, { id: 2, startsOn: '2026-12-08', endsOn: null, note: '' })
})

test('only the last plan can be deleted', async () => {
  const app = await withTwoPlans()
  await request(app).delete('/api/plans/1').set('X-Pumpernickel', '1').expect(409)
  await request(app).delete('/api/plans/2').set('X-Pumpernickel', '1').expect(204)
})

test('entries go into the given plan, else the plan of today', async () => {
  const app = await withTwoPlans()
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 3, planId: 1 })
    .expect(201)
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 1 })
    .expect(201)
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 3, planId: 9 })
    .expect(404)
  // An unknown plan answers before an exercise id the databases would store unalike (400).
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 1.5, planId: 9 })
    .expect(404)
  const fridays = async (plan: number) =>
    (await request(app).get(`/api/plan?plan=${plan}`)).body.filter((e: { weekday: number }) => e.weekday === 5).map((e: { exerciseId: number }) => e.exerciseId)
  expect([await fridays(1), await fridays(2)]).toEqual([[3], [1]])
})

test('archiving an exercise takes it out of the plan of today', async () => {
  const app = await withTwoPlans()
  await request(app)
    .put('/api/exercises/3')
    .send({ name: 'Dips', groupIds: [1], measure: 'reps', archived: true })
    .expect(200)
  expect((await request(app).get('/api/plan')).body.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([2])
})

test('an existing plan becomes the first plan, starting on the first logged day', async () => {
  const path = join(tmpdir(), `training-plans-${process.pid}.db`)
  rmSync(path, { force: true })
  const old = new DatabaseSync(path)
  old.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    INSERT INTO exercises (name) VALUES ('Push-ups');
    CREATE TABLE plan_entries (id INTEGER PRIMARY KEY, weekday INTEGER NOT NULL, exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
      sets TEXT NOT NULL, reps TEXT NOT NULL, notes TEXT NOT NULL, optional INTEGER NOT NULL);
    INSERT INTO plan_entries (weekday, exercise_id, sets, reps, notes, optional) VALUES (1, 1, '4', '4–8', '', 0);
    CREATE TABLE set_logs (date TEXT NOT NULL, exercise_id INTEGER NOT NULL, sets_done INTEGER NOT NULL, PRIMARY KEY (date, exercise_id));
    INSERT INTO set_logs VALUES ('2026-11-09', 1, 4), ('2026-11-02', 1, 3);
  `)
  old.close()
  const orm = await openDatabase(path)
  const db = await sqliteConnection(orm)
  expect(db.prepare('SELECT id, starts_on, note FROM plans').all()).toEqual([{ id: 1, starts_on: '2026-11-02', note: '' }])
  expect(db.prepare('SELECT plan_id FROM plan_entries').all()).toEqual([{ plan_id: 1 }])
  await orm.close()
  rmSync(path)
})

describe('the order within a day', () => {
  test("needs each of the day's entries once", async () => {
    const app = await withTwoPlans()
    const [monday] = (await request(app).get('/api/plan?plan=1')).body
    await request(app).put('/api/plans/1/days/1/order').send({ entryIds: [] }).expect(400)
    await request(app).put('/api/plans/1/days/1/order').send({ entryIds: 'x' }).expect(400)
    await request(app)
      .put('/api/plans/9/days/1/order')
      .send({ entryIds: [monday.id] })
      .expect(404)
    await request(app).put('/api/plans/9/days/1/order').send({}).expect(404) // an unknown plan answers before the list
    await request(app)
      .put('/api/plans/1/days/1/order')
      .send({ entryIds: [monday.id] })
      .expect(204)
  })
})

test('existing entries keep the order they were added in when the column comes', async () => {
  const path = join(tmpdir(), `training-order-${process.pid}.db`)
  rmSync(path, { force: true })
  const old = new DatabaseSync(path)
  old.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    INSERT INTO exercises (name) VALUES ('Push-ups'), ('Dips');
    CREATE TABLE plan_entries (id INTEGER PRIMARY KEY, weekday INTEGER NOT NULL, exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
      sets TEXT NOT NULL, reps TEXT NOT NULL, notes TEXT NOT NULL, optional INTEGER NOT NULL);
    INSERT INTO plan_entries (weekday, exercise_id, sets, reps, notes, optional) VALUES (1, 2, '4', '', '', 0), (1, 1, '4', '', '', 0);
  `)
  old.close()
  const orm = await openDatabase(path)
  expect((await sqliteConnection(orm)).prepare('SELECT id, position FROM plan_entries ORDER BY id').all()).toEqual([
    { id: 1, position: 1 },
    { id: 2, position: 2 },
  ])
  await orm.close()
  rmSync(path)
})

test('a plan entry with a field missing or of the wrong kind is refused (400), nothing written: added or changed', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] }).expect(201)
  const whole = { weekday: 1, exerciseId: 1, ...entry, minutes: null }
  await request(app).post('/api/plan').send(whole).expect(201)
  const wrong = [
    { weekday: undefined },
    { weekday: 0 },
    { weekday: 8 },
    { exerciseId: undefined },
    { sets: undefined },
    { sets: 4 },
    { reps: undefined },
    { notes: undefined },
    { notes: null },
    { optional: 'yes' },
  ]
  for (const fields of wrong) {
    const label = JSON.stringify(fields, (_key, value) => (value === undefined ? 'undefined' : value))
    expect(
      (
        await request(app)
          .post('/api/plan')
          .send({ ...whole, ...fields })
      ).status,
      `POST ${label}`,
    ).toBe(400)
    expect(
      (
        await request(app)
          .put('/api/plan/1')
          .send({ ...whole, ...fields })
      ).status,
      `PUT ${label}`,
    ).toBe(400)
  }
  expect((await request(app).put('/api/plan/1').send({ minutes: 120 })).status, 'PUT minutes only').toBe(400)
  expect((await request(app).get('/api/plan').expect(200)).body).toEqual([{ id: 1, ...whole, apart: false }])
})

test('a planId that is no id (true, a list) is no plan (404), nothing written', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(201)
  const entry = { weekday: 1, exerciseId: 1, sets: '3', reps: '5', notes: '' }
  for (const planId of [true, [1], null, 1.5])
    await request(app)
      .post('/api/plan')
      .send({ ...entry, planId })
      .expect(404, { error: 'There is no such plan.' })
  expect((await request(app).get('/api/plan').expect(200)).body).toEqual([])
})

test('an exercise made without its groups as a list (left out, one id, null) is refused (400), nothing written', async () => {
  const app = (await testApp()).app
  for (const groupIds of [undefined, 1, null, '1'])
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Nordic curls', groupIds })
      .expect(400, { error: 'groupIds is a list of muscle group ids (none: an empty list).' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([])
  await request(app).post('/api/exercises').send({ name: 'Nordic curls', groupIds: [] }).expect(201)
})

test('an exercise is made whole or not at all: a group that is none, or no id, refuses it (400), nothing written', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/groups').send({ name: 'Hamstrings' }).expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Nordic curls', groupIds: [1, 9999] })
    .expect(400, { error: 'There is no such muscle group.' })
  for (const groupIds of [[{}], [1, [1]], [true]])
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Nordic curls', groupIds })
      .expect(400, { error: 'groupIds is a list of muscle group ids (none: an empty list).' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([])
  // The name is free again: made, with its group.
  expect(
    (
      await request(app)
        .post('/api/exercises')
        .send({ name: 'Nordic curls', groupIds: [1] })
        .expect(201)
    ).body,
  ).toMatchObject({ name: 'Nordic curls', groupIds: [1] })
})

test('a group given twice is linked once', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/groups').send({ name: 'Hamstrings' }).expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Nordic curls', groupIds: [1, 1, '1'] })
    .expect(201)
  expect((await request(app).get('/api/exercises').expect(200)).body).toMatchObject([{ name: 'Nordic curls', groupIds: [1] }])
})

test('an exercise’s name is trimmed; a blank one is refused (400), nothing written', async () => {
  const app = (await testApp()).app
  for (const name of ['', '   ', undefined, 7])
    await request(app).post('/api/exercises').send({ name, groupIds: [] }).expect(400, { error: 'Give the exercise a name.' })
  await request(app).post('/api/exercises').set('Accept-Language', 'de').send({ name: ' ', groupIds: [] }).expect(400, { error: 'Gib der Übung einen Namen.' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([])
  expect((await request(app).post('/api/exercises').send({ name: '  Nordic curls ', groupIds: [] }).expect(201)).body.name).toBe('Nordic curls')
})

test('an exercise changed without its groups as a list is refused (400), nothing written', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(201)
  const [dips] = (await request(app).get('/api/exercises').expect(200)).body
  for (const groupIds of [undefined, null, [{}]])
    await request(app)
      .put(`/api/exercises/${dips.id}`)
      .send({ ...dips, name: 'Ring dips', groupIds })
      .expect(400, { error: 'groupIds is a list of muscle group ids (none: an empty list).' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([dips])
})

test('a plan entry of an archived exercise is refused (400, it says to restore it), nothing written: added or changed to it', async () => {
  const app = await withTwoPlans()
  const [narrow] = (await request(app).get('/api/plan')).body
  await request(app)
    .put('/api/exercises/1')
    .send({ name: 'Push-ups', groupIds: [1], measure: 'reps', archived: true })
    .expect(200)
  const archived = { error: 'This exercise is archived. Restore it first.' }
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 1, exerciseId: 1 })
    .expect(400, archived)
  await request(app)
    .put(`/api/plan/${narrow.id}`)
    .send({ ...entry, weekday: 1, exerciseId: 1 })
    .expect(400, archived)
  expect((await request(app).get('/api/plan')).body.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([2, 3])
})

test('changing a plan entry that is none (no entry’s id, a deleted one) is 404, nothing written; deleting one is 204, as the other deletes', async () => {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] }).expect(201)
  const whole = { weekday: 1, exerciseId: 1, ...entry, minutes: null }
  await request(app).post('/api/plan').send(whole).expect(201)
  await request(app).delete('/api/plan/1').set('X-Pumpernickel', '1').expect(204)
  for (const id of ['1', '2', 'x', '1.5'])
    await request(app)
      .put(`/api/plan/${id}`)
      .send({ ...whole, sets: '9' })
      .expect(404, { error: 'There is no such plan entry.' })
  await request(app).put('/api/plan/1').set('Accept-Language', 'de').send(whole).expect(404, { error: 'Diesen Planeintrag gibt es nicht.' })
  await request(app).delete('/api/plan/1').set('X-Pumpernickel', '1').expect(204)
  expect((await request(app).get('/api/plan').expect(200)).body).toEqual([])
})

describe('holidays', () => {
  const lanzarote = { startsOn: '2026-12-23', endsOn: '2027-01-03', note: 'Lanzarote' }
  const ski = { startsOn: '2027-02-01', endsOn: '2027-02-07', note: '' }

  test('added (201) and changed with the note trimmed, none: empty; deleted (204)', async () => {
    const app = await withTwoPlans()
    await request(app)
      .post('/api/holidays')
      .send({ ...lanzarote, note: ' Lanzarote ' })
      .expect(201, { id: 3, ...lanzarote, apart: [], equipment: null })
    await request(app)
      .post('/api/holidays')
      .send({ ...ski, note: undefined })
      .expect(201, { id: 4, ...ski, apart: [], equipment: null })
    const back = { startsOn: '2026-12-20', endsOn: '2027-01-01', note: 'Back early' }
    await request(app)
      .put('/api/holidays/3')
      .send({ ...back, note: ' Back early ' })
      .expect(200, { id: 3, ...back, apart: [], equipment: null })
    await request(app).delete('/api/holidays/4').set('X-Pumpernickel', '1').expect(204)
  })

  test('dates that are none 400, an overlap 409, a holiday that is none 404, an ended one is not deleted (409)', async () => {
    const app = await withTwoPlans()
    await request(app).post('/api/holidays').send(lanzarote).expect(201) // 3
    const wrong = [
      {},
      { startsOn: '2026-12-23' },
      { ...lanzarote, endsOn: 'soon' },
      { ...lanzarote, startsOn: 5 },
      { ...lanzarote, note: 5 },
      { ...lanzarote, endsOn: '2026-12-22' },
    ]
    for (const body of wrong) {
      expect((await request(app).post('/api/holidays').send(body)).status, `POST ${JSON.stringify(body)}`).toBe(400)
      expect((await request(app).put('/api/holidays/3').send(body)).status, `PUT ${JSON.stringify(body)}`).toBe(400)
    }
    const overlap = { error: 'It overlaps your holiday 2026-12-23 – 2027-01-03.' }
    await request(app).post('/api/holidays').send({ startsOn: '2027-01-03', endsOn: '2027-01-10' }).expect(409, overlap)
    await request(app).post('/api/holidays').send(ski).expect(201) // 4
    await request(app)
      .put('/api/holidays/4')
      .send({ ...ski, startsOn: '2027-01-03' })
      .expect(409, overlap)
    for (const id of [1, 9]) {
      await request(app).put(`/api/holidays/${id}`).send(ski).expect(404) // a usual plan's id is no holiday's
      await request(app).delete(`/api/holidays/${id}`).set('X-Pumpernickel', '1').expect(404)
    }
    await request(app).put('/api/holidays/9').send({}).expect(404) // an unknown holiday answers first
    await request(app).put('/api/plans/3').send({ startsOn: 'soon' }).expect(404) // as does a holiday's id among the plans
    await request(app).post('/api/holidays').send({ startsOn: '2026-11-23', endsOn: '2026-11-29' }).expect(201) // 5
    await request(app).delete('/api/holidays/5').set('X-Pumpernickel', '1').expect(409)
    expect((await request(app).get('/api/holidays')).body.map((holiday: { id: number }) => holiday.id)).toEqual([5, 3, 4])
  })

  test("its entries: of today's holiday when no plan is given; apart is not taken from an entry", async () => {
    const app = await withTwoPlans()
    await request(app).post('/api/holidays').send({ startsOn: '2026-12-07', endsOn: '2026-12-13' }).expect(201) // 3, today
    expect((await request(app).get('/api/plan')).body.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([2, 3])
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 5, exerciseId: 3, apart: true })
      .expect(201, { id: 7, ...entry, weekday: 5, exerciseId: 3, apart: false, minutes: null })
  })

  test('an exercise kept apart (PUT) and no longer (DELETE): 204, again too; listed with the holiday and its entries', async () => {
    const app = await withTwoPlans()
    await request(app).post('/api/holidays').send(lanzarote).expect(201) // 3: entries 5 (exercise 2), 6 (3)
    for (let i = 0; i < 2; i++) await request(app).put('/api/holidays/3/apart/3').set('X-Pumpernickel', '1').expect(204)
    await request(app).put('/api/holidays/3/apart/2').set('X-Pumpernickel', '1').expect(204)
    await request(app)
      .get('/api/holidays')
      .expect(200, [{ id: 3, ...lanzarote, apart: [2, 3], equipment: null }])
    expect((await request(app).get('/api/plan?plan=3')).body.map((e: { id: number; apart: boolean }) => [e.id, e.apart])).toEqual([
      [5, true],
      [6, true],
    ])
    for (let i = 0; i < 2; i++) await request(app).delete('/api/holidays/3/apart/2').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/holidays')).body[0].apart).toEqual([3])
  })

  test('kept apart: a holiday that is none (a usual plan, unknown) or an exercise that is none 404', async () => {
    const app = await withTwoPlans()
    await request(app).post('/api/holidays').send(lanzarote).expect(201) // 3
    for (const method of ['put', 'delete'] as const) {
      for (const path of ['/api/holidays/2/apart/2', '/api/holidays/9/apart/2', '/api/holidays/x/apart/2'])
        await request(app)[method](path).set('X-Pumpernickel', '1').expect(404, { error: 'There is no such holiday.' })
      for (const path of ['/api/holidays/3/apart/9', '/api/holidays/3/apart/x'])
        await request(app)[method](path).set('X-Pumpernickel', '1').expect(404, { error: 'There is no such exercise.' })
    }
  })
})
