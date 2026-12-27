// The bands a person owns (/api/bands): added, changed, archived and restored, never deleted (the sets done with one
// keep it), listed by the middle of their range. Exercises that track bands note per set which of them were used.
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

describe('bands per set', () => {
  /** Red (1, two of it), blue (2, one) and archived black (3); band rows (exercise 1) with 3 sets done on 2026-12-07. */
  async function appWithBandRows() {
    const { app } = await testApp()
    await request(app).post('/api/bands').send(red).expect(201)
    await request(app)
      .put('/api/bands/1')
      .send({ ...red, owned: 2, archived: false })
      .expect(200)
    await request(app)
      .post('/api/bands')
      .send({ ...blue, owned: 1 })
      .expect(201)
    await request(app).post('/api/bands').send({ name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1 }).expect(201)
    await request(app).put('/api/bands/3').send({ name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1, archived: true }).expect(200)
    await request(app).post('/api/exercises').send({ name: 'Band rows', groupIds: [] }).expect(201)
    await request(app).put('/api/days/2026-12-07/exercises/1').send({ setsDone: 3 }).expect(204)
    return app
  }

  const detailsOn = async (app: App, date: string) => (await request(app).get(`/api/days/${date}`)).body.entries[0].details

  test('an exercise tracks reps and bands: track "bands", which stays when left out', async () => {
    const app = await appWithBandRows()
    const exercise = { name: 'Band rows', groupIds: [], measure: 'reps', archived: false }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, track: 'bands' })
      .expect(200)
    await request(app).put('/api/exercises/1').send(exercise).expect(200)
    expect((await request(app).get('/api/exercises')).body[0].track).toBe('bands')
    const { body: copy } = await request(app).post('/api/exercises/1/copy').send({ name: 'Band rows (wide)' }).expect(201)
    expect(copy.track).toBe('bands')
  })

  test("a set notes its bands, sorted (two reds: the red's id twice); the day, last time, the record and the sessions carry them", async () => {
    const app = await appWithBandRows()
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/1')
      .send({ reps: 12, bands: [2, 1] })
      .expect(204)
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/2')
      .send({ reps: 10, bands: [1, 2, 1] })
      .expect(204)
    expect(await detailsOn(app, '2026-12-07')).toEqual([
      { setNumber: 1, reps: 12, weightKg: null, easierReps: null, timedReps: null, bands: [1, 2] },
      { setNumber: 2, reps: 10, weightKg: null, easierReps: null, timedReps: null, bands: [1, 1, 2] },
    ])

    await request(app).put('/api/days/2026-12-14/exercises/1').send({ setsDone: 1 }).expect(204)
    const later = (await request(app).get('/api/days/2026-12-14')).body.entries[0]
    expect(later.previous.details.map((d: { bands: number[] }) => d.bands)).toEqual([
      [1, 2],
      [1, 1, 2],
    ])
    expect(later.best).toMatchObject({ date: '2026-12-07', reps: 10, bands: [1, 1, 2] }) // the stronger bands
    const sessions = (await request(app).get('/api/exercises/1/sessions')).body
    expect(sessions.map((session: { date: string }) => session.date)).toEqual(['2026-12-14', '2026-12-07'])
    expect(sessions[1].details[0]).toEqual({ setNumber: 1, reps: 12, weightKg: null, easierReps: null, timedReps: null, bands: [1, 2] })
    expect((await request(app).get('/api/records')).body[0].steps[0]).toMatchObject({ reps: 10, bands: [1, 1, 2] })
  })

  test('a set with only its bands is kept; an empty list or null takes them off; sets without bands answer null', async () => {
    const app = await appWithBandRows()
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/1')
      .send({ bands: [1] })
      .expect(204)
    await request(app).put('/api/days/2026-12-07/exercises/1/sets/2').send({ reps: 8, weightKg: 5 }).expect(204)
    expect(await detailsOn(app, '2026-12-07')).toEqual([
      { setNumber: 1, reps: null, weightKg: null, easierReps: null, timedReps: null, bands: [1] },
      { setNumber: 2, reps: 8, weightKg: 5, easierReps: null, timedReps: null, bands: null },
    ])
    await request(app).put('/api/days/2026-12-07/exercises/1/sets/1').send({ reps: null, bands: [] }).expect(204)
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/2')
      .send({ reps: 8, weightKg: 5, bands: [2] })
      .expect(204)
    await request(app).put('/api/days/2026-12-07/exercises/1/sets/2').send({ reps: 8, weightKg: 5, bands: null }).expect(204)
    expect(await detailsOn(app, '2026-12-07')).toEqual([{ setNumber: 2, reps: 8, weightKg: 5, easierReps: null, timedReps: null, bands: null }])
  })

  test("a set's bands are 1 to 3 of the person's, each at most as often as they have it (archived ones too): else 400, nothing written", async () => {
    const app = await appWithBandRows()
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/1')
      .send({ reps: 12, bands: [3] }) // archived since: a set noted offline before is kept
      .expect(204)
    const error = { error: "A set's bands are up to 3 of your bands, each at most as often as you have it." }
    for (const bands of [[4], [2, 2], [1, 1, 1], [1, 1, 2, 3], [0], [1.5], ['1'], '1,2', 1])
      await request(app).put('/api/days/2026-12-07/exercises/1/sets/1').send({ reps: 10, bands }).expect(400, error)
    expect(await detailsOn(app, '2026-12-07')).toEqual([{ setNumber: 1, reps: 12, weightKg: null, easierReps: null, timedReps: null, bands: [3] }])
  })

  test('the bands a set holds may stay when fewer of them are owned now, its reps corrected; no other set takes them', async () => {
    const app = await appWithBandRows()
    const sets = '/api/days/2026-12-07/exercises/1/sets'
    await request(app)
      .put(`${sets}/1`)
      .send({ reps: 8, bands: [1, 2, 1] })
      .expect(204)
    await request(app)
      .put('/api/bands/1')
      .send({ ...red, owned: 1, archived: false })
      .expect(200)
    await request(app)
      .put(`${sets}/1`)
      .send({ reps: 9, bands: [2, 1, 1] }) // in any order
      .expect(204)
    await request(app)
      .put(`${sets}/1`)
      .send({ reps: 10, bands: [1, 1] })
      .expect(400)
    await request(app)
      .put(`${sets}/2`)
      .send({ reps: 10, bands: [1, 1, 2] })
      .expect(400)
    expect(await detailsOn(app, '2026-12-07')).toEqual([{ setNumber: 1, reps: 9, weightKg: null, easierReps: null, timedReps: null, bands: [1, 1, 2] }])
  })

  test('records rank band sets by strength (the middles), then the upper ends, then reps; from the bands as they are now', async () => {
    const app = await appWithBandRows()
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/1')
      .send({ reps: 12, bands: [1, 1] })
      .expect(204) // 11.5 + 11.5 = 23
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/2')
      .send({ reps: 6, bands: [1, 2] })
      .expect(204) // 11.5 + 17 = 28.5
    await request(app).put('/api/days/2026-12-14/exercises/1').send({ setsDone: 1 }).expect(204)
    const day = async () => (await request(app).get('/api/days/2026-12-14')).body.entries[0]
    expect((await day()).best).toMatchObject({ date: '2026-12-07', reps: 6, bands: [1, 2] })

    await request(app)
      .put('/api/days/2026-12-14/exercises/1/sets/1')
      .send({ reps: 3, bands: [3] })
      .expect(204) // black (archived): 30
    const steps = async () =>
      (await request(app).get('/api/records')).body[0].steps.map((step: { date: string; reps: number; bands: number[] }) => [step.date, step.reps, step.bands])
    expect(await steps()).toEqual([
      ['2026-12-07', 6, [1, 2]],
      ['2026-12-14', 3, [3]],
    ])

    // Red turns out stronger (20–30): two reds (50) are the record now, and black (30) no longer beats it.
    await request(app)
      .put('/api/bands/1')
      .send({ ...red, minKg: 20, maxKg: 30, owned: 2, archived: false })
      .expect(200)
    expect(await steps()).toEqual([['2026-12-07', 12, [1, 1]]])
    expect((await day()).best).toMatchObject({ date: '2026-12-07', reps: 12, bands: [1, 1] })
  })

  test('an exercise its bands help with (assisted): off until set, stays when left out, copied with it; true or false', async () => {
    const app = await appWithBandRows()
    const exercise = { name: 'Band rows', groupIds: [], measure: 'reps', archived: false }
    expect((await request(app).get('/api/exercises').expect(200)).body[0].assisted).toBe(false)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, track: 'bands', assisted: true })
      .expect(200)
    const { body: changed } = await request(app).put('/api/exercises/1').send(exercise).expect(200)
    expect(changed).toMatchObject({ track: 'bands', assisted: true })
    const { body: copy } = await request(app).post('/api/exercises/1/copy').send({ name: 'Assisted pull-ups' }).expect(201)
    expect(copy).toMatchObject({ track: 'bands', assisted: true })
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, assisted: 1 })
      .expect(400, { error: 'assisted is true or false.' })
  })

  test('records of an assisted exercise go by the least help, no band last; turned to resisted, by the strongest again', async () => {
    const app = await appWithBandRows()
    const exercise = { name: 'Band rows', groupIds: [], measure: 'reps', archived: false, track: 'bands' }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, assisted: true })
      .expect(200)
    for (const [date, set] of [
      ['2026-12-07', { reps: 8, bands: [1, 2] }],
      ['2026-12-08', { reps: 5, bands: [2] }],
      ['2026-12-09', { reps: 12, bands: [1, 2] }],
      ['2026-12-10', { reps: 1 }],
    ] as const) {
      await request(app).put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 }).expect(204)
      await request(app).put(`/api/days/${date}/exercises/1/sets/1`).send(set).expect(204)
    }
    await request(app).put('/api/days/2026-12-14/exercises/1').send({ setsDone: 1 }).expect(204)
    const best = async () => (await request(app).get('/api/days/2026-12-14').expect(200)).body.entries[0].best
    const steps = async () =>
      (await request(app).get('/api/records').expect(200)).body[0].steps.map((step: { reps: number; bands: number[] }) => [step.reps, step.bands])
    expect(await steps()).toEqual([
      [8, [1, 2]],
      [5, [2]],
      [1, null],
    ])
    expect(await best()).toMatchObject({ date: '2026-12-10', reps: 1, bands: null })

    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, assisted: false })
      .expect(200)
    expect(await steps()).toEqual([
      [8, [1, 2]],
      [12, [1, 2]],
    ])
    expect(await best()).toMatchObject({ date: '2026-12-09', reps: 12, bands: [1, 2] })
  })

  test('an exercise with kg and bands: both are noted per set, ranked by kg, then the bands, and named in the CSV', async () => {
    const app = await appWithBandRows()
    const { body: changed } = await request(app)
      .put('/api/exercises/1')
      .send({ name: 'Band rows', groupIds: [], measure: 'reps', archived: false, track: 'weighted_bands' })
      .expect(200)
    expect(changed.track).toBe('weighted_bands')
    for (const [date, set] of [
      ['2026-12-08', { reps: 5, weightKg: 60, bands: [1, 2] }],
      ['2026-12-09', { reps: 3, weightKg: 62.5, bands: [1] }],
      ['2026-12-10', { reps: 9, weightKg: 60, bands: [1, 1, 2] }],
      ['2026-12-11', { reps: 2, weightKg: 62.5, bands: [2] }],
    ] as const) {
      await request(app).put(`/api/days/${date}/exercises/1`).send({ setsDone: 1 }).expect(204)
      await request(app).put(`/api/days/${date}/exercises/1/sets/1`).send(set).expect(204)
    }
    const { steps } = (await request(app).get('/api/records').expect(200)).body[0]
    expect(steps.map((step: { weightKg: number; bands: number[] }) => [step.weightKg, step.bands])).toEqual([
      [60, [1, 2]],
      [62.5, [1]],
      [62.5, [2]],
    ])
    const csv = (await request(app).get('/api/export.csv')).text
    expect(csv).toContain('2026-12-08,Band rows,,1,5,60,,,,,,Red + Blue\n')
  })

  test("the CSV names a set's bands in its last column, archived ones too", async () => {
    const app = await appWithBandRows()
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/1')
      .send({ reps: 12, bands: [2, 1] })
      .expect(204)
    await request(app)
      .put('/api/days/2026-12-07/exercises/1/sets/2')
      .send({ reps: 10, bands: [3, 1, 1] })
      .expect(204)
    const csv = (await request(app).get('/api/export.csv')).text.split('\n')
    expect(csv[0].split(',').at(-1)).toBe('bands')
    expect(csv.slice(1)).toEqual([
      '2026-12-07,Band rows,,1,12,,,,,,,Red + Blue',
      '2026-12-07,Band rows,,2,10,,,,,,,Red + Red + Black',
      '2026-12-07,Band rows,,3,,,,,,,,',
      '',
    ])
  })
})
