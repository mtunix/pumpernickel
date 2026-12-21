// The bands a person owns (/api/bands): added, changed, archived and restored, never deleted (the sets done with one
// keep it), listed by the middle of their range.
import request from 'supertest'
import { createApp } from '../app.ts'
import { testApp } from '../testing/test-databases.ts'

type App = ReturnType<typeof createApp>

const red = { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 }
const blue = { name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 2 }

const bands = async (app: App) => (await request(app).get('/api/bands').expect(200)).body

test('a band is added with its name trimmed, not archived, and answered with its id', async () => {
  const { app } = await testApp()
  await request(app)
    .post('/api/bands')
    .send({ ...red, name: ' Red ' })
    .expect(201, { id: 1, ...red, archived: false })
  await request(app)
    .post('/api/bands')
    .send({ name: 'Green', colour: 'green', minKg: 6.80388555, maxKg: 6.80388555, owned: 4 }) // 15 lb printed on it
    .expect(201, { id: 2, name: 'Green', colour: 'green', minKg: 6.80388555, maxKg: 6.80388555, owned: 4, archived: false })
  expect(await bands(app)).toEqual([
    { id: 2, name: 'Green', colour: 'green', minKg: 6.80388555, maxKg: 6.80388555, owned: 4, archived: false },
    { id: 1, ...red, archived: false },
  ])
})

test('the bands are listed by the middle of their range, then by name; archived ones too, marked', async () => {
  const { app } = await testApp()
  for (const band of [
    blue, // 17
    red, // 11.5
    { name: 'Yellow', colour: 'yellow', minKg: 3, maxKg: 8, owned: 1 }, // 5.5
    { name: 'Green', colour: 'green', minKg: 9, maxKg: 14, owned: 1 }, // 11.5, as red: by name
    { name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1 }, // 30
  ])
    await request(app).post('/api/bands').send(band).expect(201)
  await request(app).put('/api/bands/5').send({ name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1, archived: true }).expect(200)
  expect((await bands(app)).map((band: { name: string; archived: boolean }) => `${band.name}${band.archived ? ' (archived)' : ''}`)).toEqual([
    'Yellow',
    'Green',
    'Red',
    'Blue',
    'Black (archived)',
  ])
})

test('a band is changed as a whole; archived, it is restored by archived false', async () => {
  const { app } = await testApp()
  await request(app).post('/api/bands').send(red).expect(201)
  await request(app).post('/api/bands').send(blue).expect(201)
  const changed = { name: 'Red (long)', colour: 'orange', minKg: 6.5, maxKg: 15.5, owned: 3, archived: false }
  await request(app)
    .put('/api/bands/1')
    .send({ ...changed, name: ' Red (long) ' })
    .expect(200, { id: 1, ...changed })
  await request(app)
    .put('/api/bands/1')
    .send({ ...changed, archived: true })
    .expect(200, { id: 1, ...changed, archived: true })
  expect((await bands(app))[0]).toEqual({ id: 1, ...changed, archived: true })
  await request(app)
    .put('/api/bands/1')
    .send({ ...changed, archived: false })
    .expect(200, { id: 1, ...changed })
  expect(await bands(app)).toEqual([
    { id: 1, ...changed },
    { id: 2, ...blue, archived: false },
  ])
})

test('a band that is none is refused with 400 and nothing written: a name, a colour, a range and how many are needed', async () => {
  const { app } = await testApp()
  await request(app).post('/api/bands').send(red).expect(201)
  const error = {
    error: 'A band needs a name (up to 40 characters), a colour, its range in kg (the lower end not above the upper) and how many you have (1 to 4).',
  }
  for (const band of [
    { ...red, name: 'Blue', colour: 'pink' },
    { ...red, name: '  ' },
    { ...red, name: 'Blue', minKg: 17 },
    { ...red, name: 'Blue', minKg: 0 },
    { ...red, name: 'Blue', maxKg: 1001 },
    { ...red, name: 'Blue', owned: 5 },
    { ...red, name: 'Blue', archived: 'no' },
    { name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23 },
    {},
  ])
    await request(app).post('/api/bands').send(band).expect(400, error)
  // The whole band, also to change one: archived is part of it.
  for (const band of [{ ...red, minKg: 20 }, red, { ...red, archived: true, owned: 0 }]) await request(app).put('/api/bands/1').send(band).expect(400, error)
  expect(await bands(app)).toEqual([{ id: 1, ...red, archived: false }])
})

test('a name is taken once: 400 for another band of that name, nothing written', async () => {
  const { app } = await testApp()
  await request(app).post('/api/bands').send(red).expect(201)
  await request(app).post('/api/bands').send(blue).expect(201)
  const taken = { error: 'This name is already taken.' }
  await request(app)
    .post('/api/bands')
    .send({ ...blue, name: ' Red ' })
    .expect(400, taken)
  await request(app)
    .put('/api/bands/2')
    .send({ ...blue, name: 'Red', archived: false })
    .expect(400, taken)
  expect((await bands(app)).map((band: { name: string }) => band.name)).toEqual(['Red', 'Blue'])
})

test('changing a band that is none answers 404', async () => {
  const { app } = await testApp()
  await request(app).post('/api/bands').send(red).expect(201)
  const noSuchBand = { error: 'There is no such band.' }
  for (const id of ['2', 'abc', '1.5', '99999999999'])
    await request(app)
      .put(`/api/bands/${id}`)
      .send({ ...blue, archived: false })
      .expect(404, noSuchBand)
  expect(await bands(app)).toEqual([{ id: 1, ...red, archived: false }])
})
