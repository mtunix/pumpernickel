// What the exercises' routes decide (exercises.routes.ts): what they are sent, checked, and the statuses. Their older
// tests are in plan.routes.test.ts, extras.test.ts and app.test.ts.
import request from 'supertest'
import { firstUserEm, testApp } from '../testing/test-databases.ts'
import { Exercise } from './entities.ts'

test('a name of more than 80 characters is refused (400) by adding, copying and changing, nothing written', async () => {
  const app = (await testApp()).app
  const longest = 'N'.repeat(80)
  const tooLong = { error: "An exercise's name has at most 80 characters." }
  const { body: dips } = await request(app)
    .post('/api/exercises')
    .send({ name: ` ${longest} `, groupIds: [] })
    .expect(201)
  expect(dips.name).toBe(longest)

  await request(app)
    .post('/api/exercises')
    .send({ name: `${longest}N`, groupIds: [] })
    .expect(400, tooLong)
  await request(app)
    .post(`/api/exercises/${dips.id}/copy`)
    .send({ name: 'C'.repeat(81) })
    .expect(400, tooLong)
  await request(app)
    .put(`/api/exercises/${dips.id}`)
    .send({ ...dips, name: `${longest}N` })
    .expect(400, tooLong)
  await request(app)
    .put(`/api/exercises/${dips.id}`)
    .set('Accept-Language', 'de')
    .send({ ...dips, name: `${longest}N` })
    .expect(400, { error: 'Der Name einer Übung hat höchstens 80 Zeichen.' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([dips])
})

test('an exercise added from the library says which it is; a copy and a change keep it, an id not in this version is none', async () => {
  const { app, orm } = await testApp()
  await request(app)
    .post('/api/setup/starter')
    .send({ exercises: ['pull-up'] })
    .expect(200)
  const [pullUp] = (await request(app).get('/api/exercises')).body
  expect(pullUp.libraryId).toBe('pull-up')

  const { body: copy } = await request(app).post(`/api/exercises/${pullUp.id}/copy`).send({ name: 'Weighted pull-up 1RM' }).expect(201)
  expect(copy).toMatchObject({ name: 'Weighted pull-up 1RM', libraryId: 'pull-up' })
  const { libraryId: _, ...change } = copy // as an app from before the ids sends it
  await request(app)
    .put(`/api/exercises/${copy.id}`)
    .send({ ...change, name: 'Pull-up 1RM' })
    .expect(200)

  await (await firstUserEm(orm)).insert(Exercise, { name: 'From later', libraryId: 'not-in-this-version' })
  const exercises = (await request(app).get('/api/exercises')).body
  expect(exercises.map((e: { name: string; libraryId: string | null }) => [e.name, e.libraryId])).toEqual([
    ['Pull-up', 'pull-up'],
    ['Pull-up 1RM', 'pull-up'],
    ['From later', null],
  ])
})

test('linking an exercise to one of the library changes nothing else of it but what it needs, not said before; null takes the link off', async () => {
  const { app } = await testApp()
  await request(app).post('/api/groups').send({ name: 'Arms' }).expect(201)
  const { body: dips } = await request(app)
    .post('/api/exercises')
    .send({ name: 'Dips', groupIds: [1] })
    .expect(201)
  const link = (id: number, body: object) => request(app).put(`/api/exercises/${id}/library`).send(body)

  const linked = { ...dips, libraryId: 'dip', equipment: ['dip-bars'] }
  await link(dips.id, { libraryId: 'dip' }).expect(200, linked)
  expect((await request(app).get('/api/exercises')).body).toEqual([linked])
  for (const libraryId of ['Dip', 'dips', 7, undefined]) await link(dips.id, { libraryId }).expect(400)
  await link(99, { libraryId: 'dip' }).expect(404, { error: 'There is no such exercise.' })
  await link(dips.id, { libraryId: null }).expect(200, dips) // what came with the link goes with it
})

test("a changed exercise's name is trimmed; a blank one or none is refused (400), nothing written", async () => {
  const app = (await testApp()).app
  const { body: dips } = await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(201)
  for (const name of ['', '  ', undefined, 7])
    await request(app)
      .put(`/api/exercises/${dips.id}`)
      .send({ ...dips, name })
      .expect(400, { error: 'Give the exercise a name.' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([dips])
  const { body: renamed } = await request(app)
    .put(`/api/exercises/${dips.id}`)
    .send({ ...dips, name: ' Ring dips ' })
    .expect(200)
  expect(renamed.name).toBe('Ring dips')
})

test("an exercise's rest after a set: 5 to 1,800 whole seconds or null; left out it stays", async () => {
  const app = (await testApp()).app
  const { body: dips } = await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(201)
  expect(dips.restSeconds).toBeNull()
  const put = (change: object) =>
    request(app)
      .put(`/api/exercises/${dips.id}`)
      .send({ name: 'Dips', groupIds: [], measure: 'reps', archived: false, ...change })
  for (const restSeconds of [5, 1800]) expect((await put({ restSeconds }).expect(200)).body.restSeconds).toBe(restSeconds)
  for (const restSeconds of [4, 1801, 90.5, '90', false])
    await put({ restSeconds }).expect(400, { error: 'restSeconds is a whole number of seconds from 5 to 1800, or null.' })
  expect((await put({}).expect(200)).body.restSeconds).toBe(1800)
  expect((await put({ restSeconds: null }).expect(200)).body.restSeconds).toBeNull()
})
