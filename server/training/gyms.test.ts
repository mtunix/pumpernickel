// The gyms a person boulders in (/api/gyms), each with its own colours, easiest first: added, renamed, put in another
// order, archived and restored, never deleted (the boulders climbed keep their colour).
import request from 'supertest'
import { createApp } from '../app.ts'
import { testApp } from '../testing/test-databases.ts'

type App = ReturnType<typeof createApp>

const yellow = { name: 'Yellow', swatch: 'yellow' }
const green = { name: 'Green', swatch: 'green' }
const blue = { name: 'Blue', swatch: 'blue' }
const hall = { name: 'Hall', colours: [yellow, green] }

const gyms = async (app: App) => (await request(app).get('/api/gyms').expect(200)).body

test('a gym is added with its colours in their order, names trimmed, nothing archived, and answered with the ids', async () => {
  const { app } = await testApp()
  expect(await gyms(app)).toEqual([])
  const added = {
    id: 1,
    name: 'Hall',
    archived: false,
    colours: [
      { id: 1, ...yellow, archived: false },
      { id: 2, ...green, archived: false },
    ],
  }
  await request(app)
    .post('/api/gyms')
    .send({ name: ' Hall ', colours: [{ ...yellow, name: ' Yellow ' }, green] })
    .expect(201, added)
  // Another gym has a list of its own: the same names mean something else there.
  const other = { id: 2, name: 'Cellar', archived: false, colours: [{ id: 3, ...green, archived: false }] }
  await request(app)
    .post('/api/gyms')
    .send({ name: 'Cellar', colours: [green] })
    .expect(201, other)
  expect(await gyms(app)).toEqual([added, other])
})

test('a gym is changed as a whole: colours renamed (two swap their names), added between others, in another order, archived and restored', async () => {
  const { app } = await testApp()
  await request(app).post('/api/gyms').send(hall).expect(201)
  const changed = {
    name: 'Old hall',
    archived: false,
    colours: [
      { id: 2, name: 'Yellow', swatch: 'yellow', archived: false },
      { ...blue, archived: false },
      { id: 1, name: 'Green', swatch: 'green', archived: true },
    ],
  }
  const stored = { id: 1, ...changed, colours: [changed.colours[0], { id: 3, ...blue, archived: false }, changed.colours[2]] }
  await request(app).put('/api/gyms/1').send(changed).expect(200, stored)
  expect(await gyms(app)).toEqual([stored])
  await request(app)
    .put('/api/gyms/1')
    .send({ ...stored, archived: true })
    .expect(200, { ...stored, archived: true })
  await request(app).put('/api/gyms/1').send(stored).expect(200, stored)
  expect(await gyms(app)).toEqual([stored])
})

test('a gym that is none is refused with 400 and nothing written; archived is part of the whole gym', async () => {
  const { app } = await testApp()
  await request(app).post('/api/gyms').send(hall).expect(201)
  const [stored] = await gyms(app)
  const error = { error: 'A gym needs a name (up to 40 characters) and 1 to 20 colours, each with a name of its own and one of the colours to show it.' }
  for (const gym of [{}, { name: 'Cellar' }, { name: 'Cellar', colours: [] }, { name: ' ', colours: [green] }])
    await request(app).post('/api/gyms').send(gym).expect(400, error)
  for (const gym of [
    { ...stored, archived: undefined },
    { ...stored, colours: [stored.colours[0], { ...stored.colours[1], archived: undefined }] },
  ])
    await request(app).put('/api/gyms/1').send(gym).expect(400, error)
  expect(await gyms(app)).toEqual([stored])
})

test("a gym's name is taken once: 400, nothing written", async () => {
  const { app } = await testApp()
  await request(app).post('/api/gyms').send(hall).expect(201)
  await request(app)
    .post('/api/gyms')
    .send({ name: 'Cellar', colours: [green] })
    .expect(201)
  const before = await gyms(app)
  const taken = { error: 'This name is already taken.' }
  await request(app).post('/api/gyms').send(hall).expect(400, taken)
  await request(app)
    .put('/api/gyms/2')
    .send({
      ...before[1],
      name: 'Hall',
      colours: [
        { ...before[1].colours[0], name: 'Lime' },
        { ...blue, archived: false },
      ],
    })
    .expect(400, taken)
  expect(await gyms(app)).toEqual(before)
})

test('no colour is lost: a list without one of the gym, or with one that is not of the gym, is refused with 409', async () => {
  const { app } = await testApp()
  await request(app).post('/api/gyms').send(hall).expect(201)
  await request(app)
    .post('/api/gyms')
    .send({ name: 'Cellar', colours: [blue] })
    .expect(201)
  const before = await gyms(app)
  const [first, second] = before[0].colours
  const [cellars] = before[1].colours
  const changed = { error: "The gym's colours have changed since you opened them. Check them and save again." }
  for (const colours of [[first], [second, { ...blue, archived: false }], [first, second, cellars], [first, second, { ...cellars, id: 99 }]])
    await request(app)
      .put('/api/gyms/1')
      .send({ ...before[0], name: 'Renamed', colours })
      .expect(409, changed)
  expect(await gyms(app)).toEqual(before)
})

test('changing a gym that is none answers 404', async () => {
  const { app } = await testApp()
  await request(app).post('/api/gyms').send(hall).expect(201)
  const [stored] = await gyms(app)
  for (const id of ['2', 'abc', '1.5', '99999999999']) await request(app).put(`/api/gyms/${id}`).send(stored).expect(404, { error: 'There is no such gym.' })
})
