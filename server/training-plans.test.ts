// Plans over time: each applies from its start date until the next one starts; days use the plan of their date.
import { DatabaseSync } from 'node:sqlite'
import { rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }) // Monday 7 December
})
afterEach(() => vi.useRealTimers())

const entry = { sets: '4', reps: '4–8', notes: '', optional: false }

/** Push-ups on Mondays since 2 Nov; Narrow push-ups instead from 7 Dec. */
async function withTwoPlans() {
  const app = createApp(openDatabase(':memory:'))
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
  const { body: plan } = await request(app)
    .post('/api/plans')
    .send({ startsOn: '2026-12-07', note: ' Narrow for progression ' })
    .expect(201)
  const pushUps = (await request(app).get(`/api/plan?plan=${plan.id}`)).body.find(
    (e: { exerciseId: number }) => e.exerciseId === 1,
  )
  await request(app)
    .put(`/api/plan/${pushUps.id}`)
    .send({ ...pushUps, exerciseId: 2 })
  return app
}

const planned = async (app: ReturnType<typeof createApp>, date: string) =>
  (await request(app).get(`/api/days/${date}`)).body.entries.map(
    (e: { name: string; extra: boolean }) => `${e.name}${e.extra ? ' (extra)' : ''}`,
  )

test('there is always a plan; a new database starts it today', async () => {
  const app = createApp(openDatabase(':memory:'))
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
  const exercisesOf = async (query: string) =>
    (await request(app).get(`/api/plan${query}`)).body.map((e: { exerciseId: number }) => e.exerciseId)
  expect(await exercisesOf('?plan=1')).toEqual([1, 3])
  expect(await exercisesOf('?plan=2')).toEqual([2, 3])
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
    .expect(204)
  const { body } = await request(app).get('/api/weeks/2026-12-07?from=2026-12-07')
  expect(body.groups[0].setsPlanned).toBe(4) // Monday's narrow push-ups only
  const { body: before } = await request(app).get('/api/weeks/2026-11-30?from=2026-11-30')
  expect(before.groups[0].setsPlanned).toBe(8) // push-ups and dips
})

test('a new plan starts after the last one; dates stay in order', async () => {
  const app = await withTwoPlans()
  await request(app).post('/api/plans').send({ startsOn: '2026-12-07' }).expect(409)
  await request(app).post('/api/plans').send({ startsOn: '2026-12-01' }).expect(409)
  await request(app).post('/api/plans').send({ startsOn: 'soon' }).expect(400)
  await request(app).put('/api/plans/2').send({ startsOn: '2026-11-02' }).expect(409)
  await request(app).put('/api/plans/1').send({ startsOn: '2026-12-08' }).expect(409)
  await request(app).put('/api/plans/9').send({ note: 'x' }).expect(404)
  await request(app)
    .put('/api/plans/2')
    .send({ startsOn: '2026-12-08', note: '' })
    .expect(200, { id: 2, startsOn: '2026-12-08', endsOn: null, note: '' })
  expect((await request(app).get('/api/plans')).body[0].endsOn).toBe('2026-12-07')
})

test('only the last plan can be deleted, never the only one; the one before goes on again', async () => {
  const app = await withTwoPlans()
  await request(app).delete('/api/plans/1').expect(409)
  await request(app).delete('/api/plans/2').expect(204)
  await request(app).delete('/api/plans/1').expect(409)
  await request(app)
    .get('/api/plans')
    .expect(200, [{ id: 1, startsOn: '2026-11-02', endsOn: null, note: '' }])
  expect(await planned(app, '2026-12-07')).toEqual(['Push-ups'])
})

test('entries go into the given plan, else the plan of today', async () => {
  const app = await withTwoPlans()
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 3, planId: 1 })
    .expect(201)
  await request(app)
    .post('/api/plan')
    .send({ ...entry, weekday: 5, exerciseId: 3, planId: 9 })
    .expect(404)
  expect(await planned(app, '2026-11-27')).toEqual(['Dips'])
  expect(await planned(app, '2026-12-11')).toEqual([])
})

test('archiving an exercise takes it out of the plan of today and later ones only', async () => {
  const app = await withTwoPlans()
  await request(app).post('/api/plans').send({ startsOn: '2026-12-14' })
  await request(app)
    .put('/api/exercises/3')
    .send({ name: 'Dips', groupIds: [1], measure: 'reps', archived: true })
    .expect(200)
  expect(await planned(app, '2026-12-02')).toEqual(['Dips'])
  expect(await planned(app, '2026-12-09')).toEqual([])
  expect(await planned(app, '2026-12-16')).toEqual([])
})

test('an existing plan becomes the first plan, starting on the first logged day', () => {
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
  const db = openDatabase(path)
  expect(db.prepare('SELECT id, starts_on, note FROM plans').all()).toEqual([
    { id: 1, starts_on: '2026-11-02', note: '' },
  ])
  expect(db.prepare('SELECT plan_id FROM plan_entries').all()).toEqual([{ plan_id: 1 }])
  db.close()
  rmSync(path)
})
