// The boulders climbed in a session, per colour of the gym (PUT /api/days/:date/exercises/:exerciseId/climbs/:colourId;
// the rules of a row and of a session: shared/training/climbs.test.ts). A session stays one set of its planned minutes.
import request from 'supertest'
import { createApp } from '../app.ts'
import { testApp } from '../testing/test-databases.ts'

type App = ReturnType<typeof createApp>

const monday = '2026-12-07'
const climbsUrl = (colourId: number | string, { date = monday, exerciseId = 1 as number | string } = {}) =>
  `/api/days/${date}/exercises/${exerciseId}/climbs/${colourId}`
const counts = (flashes: number, sends = 0, tries = 0) => ({ flashes, sends, tries })

const day = async (app: App, date = monday) => (await request(app).get(`/api/days/${date}`).expect(200)).body
const note = (app: App, colourId: number, row: object, at: { date?: string; exerciseId?: number } = {}) =>
  request(app).put(climbsUrl(colourId, at)).send(row).expect(204)
const bouldering = { name: 'Bouldering', groupIds: [1], measure: 'reps', archived: false, track: 'climbs', ownEffort: true }

/** Bouldering (1) on Mondays, one session of 120 minutes; a hall whose colours are 1 Yellow, 2 Green, 3 Blue, easiest first. */
async function climbingApp() {
  const { app } = await testApp()
  await request(app).post('/api/groups').send({ name: 'Forearms' }).expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Bouldering', groupIds: [1] })
    .expect(201)
  await request(app).put('/api/exercises/1').send(bouldering).expect(200)
  await request(app).put('/api/training-activities/1').send({ activityCode: '15537', minutesPerSet: 90 }).expect(200)
  await request(app).post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '1', reps: 'session', notes: '', optional: false, minutes: 120 }).expect(201)
  await request(app)
    .post('/api/gyms')
    .send({
      name: 'Hall',
      colours: [
        { name: 'Yellow', swatch: 'yellow' },
        { name: 'Green', swatch: 'green' },
        { name: 'Blue', swatch: 'blue' },
      ],
    })
    .expect(201)
  return app
}

test('the first boulder logs the session: one set, with its planned minutes; more boulders change neither', async () => {
  const app = await climbingApp()
  await note(app, 3, counts(0, 0, 1))
  expect((await day(app)).entries[0]).toMatchObject({ setsDone: 1, details: [], climbs: [{ colourId: 3, ...counts(0, 0, 1) }] })
  await note(app, 1, counts(4))
  await note(app, 3, counts(0, 1, 2))
  expect((await day(app)).entries).toMatchObject([
    {
      setsDone: 1,
      climbs: [
        { colourId: 1, ...counts(4) },
        { colourId: 3, ...counts(0, 1, 2) },
      ],
    },
  ])
  expect((await request(app).get(`/api/weeks/${monday}`).expect(200)).body.groups).toMatchObject([{ setsDone: 1 }])
  expect((await request(app).get(`/api/days/${monday}/activities`).expect(200)).body).toMatchObject([{ code: '15537', minutes: 120 }])
})

test('the session, not its boulders, counts for its muscles: as half for the ones that help, when chosen', async () => {
  const app = await climbingApp()
  await request(app).post('/api/groups').send({ name: 'Back' }).expect(201)
  await request(app)
    .put('/api/exercises/1')
    .send({ ...bouldering, groupIds: [1, 2], secondaryGroupIds: [2] })
    .expect(200)
  await request(app).put('/api/settings').send({ secondarySets: 'half' }).expect(200)
  await note(app, 1, counts(4, 2, 1))
  await note(app, 3, counts(0, 1))
  expect((await request(app).get(`/api/weeks/${monday}`).expect(200)).body.groups).toMatchObject([
    { name: 'Forearms', setsDone: 1 },
    { name: 'Back', setsDone: 0.5 },
  ])
})

test('the same row twice (an answer lost, sent again) changes nothing; a row of 0 goes, and the session stays logged', async () => {
  const app = await climbingApp()
  await note(app, 2, counts(1, 2, 3))
  const once = await day(app)
  await note(app, 2, counts(1, 2, 3))
  expect(await day(app)).toEqual(once)

  await note(app, 2, counts(0))
  const [entry] = (await day(app)).entries
  expect(entry.setsDone).toBe(1)
  expect(entry).not.toHaveProperty('climbs')
  await note(app, 2, counts(0), { date: '2026-12-14' })
  expect((await day(app, '2026-12-14')).entries[0].setsDone).toBe(0) // nothing climbed: nothing logged
})

test('taking the session back takes its boulders with it, by 0 sets or by the exercise taken out of the day; logged again they do not return', async () => {
  const app = await climbingApp()
  const session = `/api/days/${monday}/exercises/1`
  await note(app, 2, counts(1))
  await request(app).put(session).send({ setsDone: 2 }).expect(204)
  await request(app).put(session).send({ setsDone: 1 }).expect(204)
  expect((await day(app)).entries[0].climbs).toEqual([{ colourId: 2, ...counts(1) }]) // still a session
  for (const back of [() => request(app).put(session).send({ setsDone: 0 }), () => request(app).delete(session).set('X-Pumpernickel', '1')]) {
    await note(app, 2, counts(1))
    await back().expect(204)
    await request(app).put(session).send({ setsDone: 1 }).expect(204)
    expect((await day(app)).entries[0]).not.toHaveProperty('climbs')
  }
})

test('switching an exercise to boulders per colour and back changes no session: sets, what they held and boulders stay', async () => {
  const app = await climbingApp()
  await request(app)
    .put('/api/exercises/1')
    .send({ ...bouldering, track: 'sets' })
    .expect(200)
  await request(app).put('/api/days/2026-11-30/exercises/1').send({ setsDone: 1 }).expect(204)
  await request(app).put('/api/days/2026-11-30/exercises/1/sets/1').send({ reps: 14, weightKg: null }).expect(204)
  const before = await day(app, '2026-11-30')
  expect(before.entries[0]).not.toHaveProperty('climbs')

  await request(app).put('/api/exercises/1').send(bouldering).expect(200)
  expect(await day(app, '2026-11-30')).toEqual(before)
  await note(app, 1, counts(3))
  const climbed = await day(app)
  await request(app)
    .put('/api/exercises/1')
    .send({ ...bouldering, track: 'sets' })
    .expect(200)
  expect(await day(app)).toEqual(climbed)
  expect(await day(app, '2026-11-30')).toEqual(before)
})

test('refused, nothing written: a row that is none (400), an exercise or a colour that is none (404), no date', async () => {
  const app = await climbingApp()
  const error = { error: 'Boulders are three whole numbers from 0 to 99: flashes, sends and tries.' }
  for (const row of [{}, { flashes: 1, sends: 0 }, counts(100), counts(-1), counts(0.5)]) await request(app).put(climbsUrl(1)).send(row).expect(400, error)
  for (const exerciseId of ['2', 'abc', '1.5'])
    await request(app).put(climbsUrl(1, { exerciseId })).send(counts(1)).expect(404, { error: 'There is no such exercise.' })
  for (const colourId of ['4', 'abc', '99999999999'])
    await request(app).put(climbsUrl(colourId)).send(counts(1)).expect(404, { error: 'There is no such colour.' })
  await request(app)
    .put(climbsUrl(1, { date: '2026-13-01' }))
    .send(counts(1))
    .expect(400, { error: 'The date is YYYY-MM-DD.' })
  expect((await day(app)).entries[0].setsDone).toBe(0)
})

test('a colour archived since is taken (noted offline before) and keeps what was climbed', async () => {
  const app = await climbingApp()
  await note(app, 3, counts(1))
  const [gym] = (await request(app).get('/api/gyms').expect(200)).body
  gym.colours[2].archived = true
  await request(app).put('/api/gyms/1').send(gym).expect(200)
  await note(app, 3, counts(2))
  expect((await day(app)).entries[0].climbs).toEqual([{ colourId: 3, ...counts(2) }])
})

test('a day says what was climbed before it: the gym of the last session, and per gym the hardest colour topped', async () => {
  const app = await climbingApp()
  await request(app)
    .post('/api/gyms')
    .send({ name: 'Cellar', colours: [{ name: 'Red', swatch: 'red' }] }) // colour 4
    .expect(201)
  await note(app, 2, counts(0, 1), { date: '2026-11-23' })
  await note(app, 3, counts(0, 0, 5), { date: '2026-11-23' }) // only tried
  await note(app, 1, counts(6), { date: '2026-11-30' })
  await note(app, 4, counts(0, 0, 1))
  expect(await day(app, '2026-11-23')).not.toHaveProperty('climbedBefore')
  expect((await day(app)).climbedBefore).toEqual({ gymId: 1, hardest: [{ gymId: 1, colourId: 2 }] })
  expect((await day(app, '2026-12-14')).climbedBefore).toEqual({ gymId: 2, hardest: [{ gymId: 1, colourId: 2 }] })
})

test('every boulder ever noted is listed, oldest first, and the sessions of an exercise carry theirs', async () => {
  const app = await climbingApp()
  await note(app, 2, counts(0, 1), { date: '2026-12-14' })
  await note(app, 1, counts(6))
  await note(app, 3, counts(0, 0, 2))
  await request(app).put('/api/days/2026-12-01/exercises/1').send({ setsDone: 1 }).expect(204) // noted before it counted boulders
  expect((await request(app).get('/api/climbs').expect(200)).body).toEqual([
    { date: monday, exerciseId: 1, colourId: 1, ...counts(6) },
    { date: monday, exerciseId: 1, colourId: 3, ...counts(0, 0, 2) },
    { date: '2026-12-14', exerciseId: 1, colourId: 2, ...counts(0, 1) },
  ])
  const sessions = (await request(app).get('/api/exercises/1/sessions').expect(200)).body
  expect(sessions.map((session: { climbs?: object[] }) => session.climbs)).toEqual([
    [{ colourId: 2, ...counts(0, 1) }],
    [
      { colourId: 1, ...counts(6) },
      { colourId: 3, ...counts(0, 0, 2) },
    ],
    undefined,
  ])
})
