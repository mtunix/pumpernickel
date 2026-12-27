// The training routes (training/*.ts) on every database (test-databases.ts): the same answers byte for byte as on
// SQLite in memory, ids after inserts, the order of entries without a position, and which of equal sets is a record.
import { CheckConstraintViolationException, UniqueConstraintViolationException } from '@mikro-orm/core'
import request from 'supertest'
import { type Expected, type Method, send } from '../testing/requests.ts'
import { appWithoutLogin, describeDatabases, firstUserEm, longTest, type TestDatabase, testDatabases } from '../testing/test-databases.ts'
import { swatches } from '../../shared/training/climbs.ts'
import { Band, Gym, GymColour, KeptApart, Plan, PlanEntry } from './entities.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }) // a Monday
})
afterEach(() => vi.useRealTimers())

async function newApp(database: TestDatabase) {
  const { orm } = await database.open()
  return { app: appWithoutLogin(orm), orm }
}

/**
 * Every training route once or more, with nothing refused by the database before a row is added (a refused insert
 * takes an id from Postgres's sequence) and no row deleted before more are added (SQLite gives the highest id again):
 * so the ids are the same on every database, and so is every answer. Each request as the client sends it, and 2xx
 * unless the refusal is named (send, testing/requests.ts).
 */
async function trainingAnswers(database: TestDatabase, opened?: Awaited<ReturnType<typeof newApp>>) {
  const { app } = opened ?? (await newApp(database))
  const texts: string[] = []
  async function call(method: Method, path: string, body?: object, expected?: Expected) {
    const answer = await send(app, method, path, body, expected)
    texts.push(`${method} ${path} ${answer.status} ${answer.headers['content-type'] ?? ''} ${answer.text}`)
    return answer
  }
  for (const name of ['Chest', 'Back', 'Legs', 'Core']) await call('post', '/api/groups', { name })
  await call('put', '/api/groups/2', { name: 'Back & lats' })
  await call('put', '/api/groups/abc', { name: 'x' })
  // Names in the databases' byte order: B < Z < a < Ä < ﬁ (U+FB01) < 😀 (U+1F600); JavaScript's < puts 😀 before ﬁ.
  const names = ['Pull-ups', 'Push-ups', 'Squat', 'Dips', 'Bouldering', 'Hangs', 'Zercher', 'abs', 'Ätna', 'xﬁ', 'x😀']
  for (const [i, name] of names.entries()) await call('post', '/api/exercises', { name, groupIds: [[2], [1], [3], [2, 1], [2, 4]][i] ?? [] })
  const pullUps = { name: 'Pull-ups', groupIds: [2], measure: 'reps', track: 'weighted', archived: false }
  await call('put', '/api/exercises/1', { ...pullUps, easier: ' Negatives ', bodyweight: true })
  await call('put', '/api/exercises/1', { ...pullUps, easier: '' })
  await call('put', '/api/exercises/5', { name: 'Bouldering', groupIds: [2, 4], measure: 'reps', archived: false, ownEffort: true })
  const hangs = { name: 'Hangs', groupIds: [], measure: 'seconds', track: 'amount', archived: false }
  await call('put', '/api/exercises/6', {
    ...hangs,
    timer: { work: 7, reps: 6, restRep: 3, restSet: 180 },
    countsReps: true,
    restSeconds: 240,
    setting: { name: ' Edge ', unit: 'mm', harder: 'less', step: 2.5 },
  })
  await call('put', '/api/exercises/4', {
    name: 'Dips',
    groupIds: [2, 1],
    secondaryGroupIds: [1],
    measure: 'reps',
    archived: false,
    setting: { name: 'Band', unit: '', harder: 'less' },
  })
  await call('put', '/api/exercises/2', { name: 'Push-ups', groupIds: [1], measure: 'reps', track: 'bands', archived: false })
  await call('put', '/api/exercises/99', pullUps, { status: 404 })
  await call('post', '/api/exercises/6/copy', { name: ' Hangs open hand ' })
  await call('post', '/api/exercises/99/copy', { name: 'New' }, { status: 404 })
  await call('get', '/api/exercises')
  await call('put', '/api/training-activities/6', { activityCode: '02022', minutesPerSet: 3.5 })

  await call('put', '/api/plans/1', { startsOn: '2026-11-02', note: ' first ' })
  for (const [weekday, exerciseId] of [
    [1, 1],
    [1, 2],
    [1, 3],
    [3, 4],
    [3, 1],
    [5, 5],
    [5, 6],
  ])
    await call('post', '/api/plan', { weekday, exerciseId, sets: '3–4', reps: '5', notes: '', optional: exerciseId === 3 })
  await call('post', '/api/plans', { startsOn: '2026-12-07', note: ' Narrow ' })
  await call('post', '/api/plans', { startsOn: '2026-12-14' })
  await call('post', '/api/plans', { startsOn: '2026-12-01' }, { status: 409 }) // (before the last one)
  await call('put', '/api/plans/2', { startsOn: '2026-12-08' })
  await call('put', '/api/plans/2', { startsOn: '2026-12-07' })
  await call('get', '/api/plans')
  const plan2 = (await call('get', '/api/plan?plan=2')).body as { id: number; weekday: number; exerciseId: number }[]
  const monday = plan2.filter((e) => e.weekday === 1).map((e) => e.id)
  await call('put', '/api/plans/2/days/1/order', { entryIds: [...monday].reverse() })
  await call('put', '/api/plans/2/days/1/order', { entryIds: [] }, { status: 400 })
  const moved = plan2.find((e) => e.exerciseId === 2)!
  await call('put', `/api/plan/${moved.id}`, { ...moved, weekday: 3, sets: '5' })
  await call('get', '/api/plan')
  await call('get', '/api/plan?plan=1')
  await call('post', '/api/holidays', { startsOn: '2026-12-16', endsOn: '2026-12-20', note: ' Away ' }) // plan 4, a copy of plan 3
  await call('post', '/api/holidays', { startsOn: '2026-12-20', endsOn: '2026-12-27' }, { status: 409 }) // (it overlaps)
  await call('put', '/api/holidays/4', { startsOn: '2026-12-16', endsOn: '2026-12-19', note: 'Away' })
  for (const exerciseId of [4, 1, 4]) await call('put', `/api/holidays/4/apart/${exerciseId}`) // again: ON CONFLICT
  await call('delete', '/api/holidays/4/apart/1')
  await call('get', '/api/holidays')
  await call('get', '/api/plans')
  await call('get', '/api/plan?plan=4')

  for (const [date, kg] of [
    ['2026-11-01', 80.4],
    ['2026-11-20', 79.6],
    ['2026-11-30', 79.25],
    ['2026-12-06', 78.95],
  ] as const)
    await call('put', `/api/weights/${date}`, { kg })
  const log = async (date: string, id: number, sets: (number | null)[][]) => {
    await call('put', `/api/days/${date}/exercises/${id}`, { setsDone: sets.length })
    for (const [i, [reps, weightKg, easierReps, timedReps]] of sets.entries())
      await call('put', `/api/days/${date}/exercises/${id}/sets/${i + 1}`, { reps, weightKg, easierReps, timedReps })
  }
  await log('2026-11-02', 1, [
    [5, 10, null, null],
    [5, 10, 3, null],
    [4, null, null, null],
  ])
  await log('2026-11-02', 2, [
    [20, null, null, null],
    [20, null, null, null],
  ])
  await log('2026-11-09', 1, [
    [5, 12.5, null, null],
    [5, 12.5, null, null],
  ])
  await log('2026-11-30', 1, [
    [6, 12.5, null, null],
    [5, 12.5, null, null],
  ])
  await log('2026-11-30', 6, [
    [10, null, null, 4],
    [10, null, null, 6],
  ])
  await log('2026-12-07', 1, [[5, 12.5, null, null]])
  await log('2026-12-07', 4, [[10, null, 2, null]])
  await log('2026-12-07', 6, [[12, 2.5, null, 5]])
  await call('put', '/api/days/2026-12-08/exercises/2', { setsDone: 3 })
  await call('put', '/api/days/2026-12-08/exercises/2/sets/2', { reps: 9 })
  await call('put', '/api/days/2026-12-08/exercises/2', { setsDone: 1 })
  await call('put', '/api/days/2026-12-07/exercises/3/skip')
  await call('put', '/api/days/2026-12-07/exercises/3/skip') // again: ON CONFLICT
  await call('put', '/api/days/2026-12-08/extras/2') // on the day with a set: ON CONFLICT, it stays
  await call('put', '/api/days/2026-12-08/extras/3')
  await call('put', '/api/days/2026-12-07/efforts/0', { rpe: 7 })
  await call('put', '/api/days/2026-12-07/efforts/5', { rpe: 9 })
  await call('put', '/api/days/2026-11-30/efforts/0', { rpe: 8 })
  await call('put', '/api/days/2026-12-07/note', { note: 'Felt strong' })
  for (const id of [7, 8, 9, 10, 11, 12]) await call('put', `/api/days/2026-12-09/exercises/${id}`, { setsDone: 1 })
  for (const date of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-11-30', '2026-11-02', '2026-10-26', '2026-12-16']) await call('get', `/api/days/${date}`)

  await call('put', '/api/days/2026-11-02/exercises/4/setting', { value: 50 })
  await call('put', '/api/days/2026-12-07/exercises/4/setting', { value: 30 })
  await call('put', '/api/days/2026-11-30/exercises/6/setting', { value: 20.5, before: 25 })
  await call('put', '/api/days/2026-12-07/exercises/6/setting', { value: 18.25 })
  await call('put', '/api/days/2026-12-08/exercises/6/setting', { value: 22 })
  await call('put', '/api/days/2026-12-08/exercises/6/setting', { value: null })
  const max = (await call('post', '/api/milestones', { date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36.5, note: 'Max pull' })).body
  await call('post', '/api/milestones', { date: '2026-11-09', exerciseId: 1, reps: 5, weightKg: 12.5 })
  const same = (await call('post', '/api/milestones', { date: '2026-11-09', exerciseId: 1, reps: 5, weightKg: 12.5, note: 'same' })).body
  await call('post', '/api/milestones', { date: '2026-11-01', note: ' First 7A ' })
  await call('put', `/api/milestones/${max.id}`, { ...max, weightKg: 36.25 })
  await call('get', '/api/milestones')
  // Bands: names in the databases' byte order where their middles are equal; 15–35 lb as typed (exact kg).
  for (const [name, colour, minKg, maxKg, owned] of [
    ['Red', 'red', 7, 16, 2],
    ['x😀', 'black', 10, 13, 1],
    ['xﬁ', 'grey', 11.5, 11.5, 1],
    ['Lb', 'green', 6.80388555, 15.87573295, 1],
  ] as const)
    await call('post', '/api/bands', { name, colour, minKg, maxKg, owned })
  await call('put', '/api/bands/1', { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2, archived: true })
  await call('put', '/api/bands/99', { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2, archived: false }, { status: 404 })
  await call('post', '/api/bands', { name: 'Red', colour: 'orange', minKg: 1, maxKg: 2, owned: 1 }, { status: 400 }) // (refused by the database: the last band added)
  await call('get', '/api/bands')
  // Gyms: a refused one (the last added) uses no id up; its colours in their order, two of them with their names swapped.
  const hall = (
    await call('post', '/api/gyms', {
      name: 'Hall x😀',
      colours: [
        { name: 'Gelb', swatch: 'yellow' },
        { name: 'xﬁ', swatch: 'blue' },
      ],
    })
  ).body
  await call('put', '/api/gyms/1', {
    ...hall,
    colours: [
      { ...hall.colours[1], name: 'Gelb' },
      { ...hall.colours[0], name: 'xﬁ', archived: true },
    ],
  })
  await call('put', '/api/gyms/1', hall)
  await call('put', '/api/gyms/99', hall, { status: 404 })
  await call('post', '/api/gyms', { name: 'Hall x😀', colours: [{ name: 'Rot', swatch: 'red' }] }, { status: 400 })
  await call('get', '/api/gyms')
  // Boulders on two dates, a row noted twice and one taken off; the session taken back on the first.
  const climbs = (date: string, colourId: number) => `/api/days/${date}/exercises/5/climbs/${colourId}`
  await call('put', climbs('2026-12-01', 2), { flashes: 3, sends: 0, tries: 1 })
  await call('put', climbs('2026-12-08', 2), { flashes: 0, sends: 1, tries: 0 })
  await call('put', climbs('2026-12-08', 1), { flashes: 5, sends: 0, tries: 0 })
  await call('put', climbs('2026-12-08', 1), { flashes: 5, sends: 1, tries: 0 })
  await call('get', '/api/days/2026-12-08')
  await call('put', climbs('2026-12-08', 2), { flashes: 0, sends: 0, tries: 0 })
  await call('put', climbs('2026-12-08', 99), { flashes: 1, sends: 0, tries: 0 }, { status: 404 })
  await call('get', '/api/exercises/5/sessions')
  await call('get', '/api/climbs')
  await call('put', '/api/days/2026-12-01/exercises/5', { setsDone: 0 })
  await call('get', '/api/days/2026-12-08')
  await call('put', '/api/days/2026-12-08/exercises/2/sets/1', { reps: 12, bands: [3, 1, 1] }) // the archived red twice
  await call('put', '/api/days/2026-12-08/exercises/2/sets/1', { reps: 12, bands: [2, 2] }, { status: 400 }) // (one of it)
  await call('put', '/api/exercises/2', { name: 'Push-ups', groupIds: [1], measure: 'reps', assisted: true, archived: false })
  await call('get', '/api/days/2026-12-08')
  // (After the last insert: a level-up deleted here would give its id again on SQLite, not on Postgres.)
  await call('put', '/api/exercises/6', { ...hangs, setting: { name: 'Edge', unit: 'mm', harder: 'more' } })
  await call('get', '/api/milestones')
  await call('get', '/api/records')
  for (const date of ['2026-11-09', '2026-11-10', '2026-12-07']) await call('get', `/api/days/${date}`)
  for (const path of ['/api/weeks/2026-12-07', '/api/weeks/2026-12-07?from=2026-12-09', '/api/weeks/2026-11-30?from=2026-12-07']) await call('get', path)
  for (const path of ['/api/history/2026-12-07', '/api/history/2026-12-07?weeks=3']) await call('get', path)
  for (const id of [1, 2, 4, 6, 99]) await call('get', `/api/exercises/${id}/sessions`)
  await call('get', '/api/export.csv')
  for (const date of ['2026-12-07', '2026-11-30']) await call('get', `/api/days/${date}/activities`)
  await call('get', '/api/training-activities')

  await call('put', '/api/exercises/1', { ...pullUps, archived: true })
  await call('get', '/api/plan?plan=2')
  await call('get', '/api/plan?plan=3')
  await call('delete', '/api/days/2026-12-07/exercises/3/skip')
  await call('delete', '/api/days/2026-12-07/efforts/0')
  await call('delete', '/api/days/2026-12-07/exercises/4')
  await call('delete', `/api/plan/${moved.id}`)
  await call('delete', `/api/milestones/${same.id}`)
  await call('delete', '/api/plans/3')
  await call('delete', '/api/exercises/5')
  await call('delete', '/api/groups/2')
  for (const path of ['/api/days/2026-12-07', '/api/exercises', '/api/plans', '/api/records', '/api/milestones', '/api/weeks/2026-12-07'])
    await call('get', path)
  return texts
}

describeDatabases(testDatabases.slice(1))('on $name', (database) => {
  test(
    'the training routes answer byte for byte as on SQLite in memory',
    async () => {
      const reference = await trainingAnswers(testDatabases[0])
      expect(await trainingAnswers(database)).toEqual(reference)
    },
    longTest(30_000, database),
  )
})

describeDatabases(testDatabases)('on $name', (database) => {
  test('a new row answers with its id', async () => {
    const { app } = await newApp(database)
    expect((await request(app).post('/api/groups').send({ name: 'Chest' }).expect(201)).body).toEqual({ id: 1, name: 'Chest' })
    expect(
      (
        await request(app)
          .post('/api/exercises')
          .send({ name: 'Dips', groupIds: [1] })
          .expect(201)
      ).body.id,
    ).toBe(1)
    expect((await request(app).post('/api/exercises/1/copy').send({ name: 'Ring dips' }).expect(201)).body.id).toBe(2)
    const entry = { weekday: 1, exerciseId: 1, sets: '3', reps: '5', notes: '', optional: false }
    expect((await request(app).post('/api/plan').send(entry).expect(201)).body.id).toBe(1)
    expect((await request(app).post('/api/plans').send({ startsOn: '2026-12-14' }).expect(201)).body).toEqual({
      id: 2,
      startsOn: '2026-12-14',
      endsOn: null,
      note: '',
    })
    expect((await request(app).get('/api/plan?plan=2').expect(200)).body).toEqual([{ id: 2, ...entry, minutes: null, apart: false }])
    expect((await request(app).post('/api/milestones').send({ date: '2026-12-01', note: 'x' }).expect(201)).body.id).toBe(1)
  })

  test("a band's checks: a name, one of the colours, 0 < min ≤ max ≤ 1,000 kg, 1 to 4 owned", async () => {
    const { orm } = await newApp(database)
    const em = await firstUserEm(orm)
    const red = { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2 }
    await em.insert(Band, { ...red, name: 'Fine' })
    await em.insert(Band, { ...red, name: 'One value', minKg: 11, maxKg: 11, owned: 4 })
    for (const [change, check] of [
      [{ name: '' }, 'bands_name_check'],
      [{ name: '  ' }, 'bands_name_check'],
      [{ colour: 'pink' }, 'bands_colour_check'],
      [{ minKg: 0 }, 'bands_min_kg_check'],
      [{ minKg: 17 }, 'bands_range_check'],
      [{ maxKg: 1000.5 }, 'bands_max_kg_check'],
      [{ owned: 0 }, 'bands_owned_check'],
      [{ owned: 5 }, 'bands_owned_check'],
    ] as const) {
      const refused = await em.insert(Band, { ...red, ...change }).catch((error: Error) => error)
      expect(refused, JSON.stringify(change)).toBeInstanceOf(CheckConstraintViolationException)
      expect(String(refused), JSON.stringify(change)).toContain(check)
    }
    expect((await em.fork().find(Band, {})).map((band) => band.name)).toEqual(['Fine', 'One value'])
  })

  test("a gym's checks: a name, and of its colours a name and one of the swatches", async () => {
    const { orm } = await newApp(database)
    const em = await firstUserEm(orm)
    await expect(em.insert(Gym, { name: ' ' })).rejects.toThrow(/gyms_name_check/)
    const gymId = Number(await em.insert(Gym, { name: 'Hall' }))
    for (const swatch of swatches) await em.insert(GymColour, { gymId, name: 'One', swatch, position: 0 })
    await expect(em.insert(GymColour, { gymId, name: '', swatch: 'red', position: 0 })).rejects.toThrow(/gym_colours_name_check/)
    await expect(em.insert(GymColour, { gymId, name: 'Beige', swatch: 'beige', position: 0 })).rejects.toThrow(/gym_colours_swatch_check/)
  })

  test("a plan's checks: usual or a holiday, only a holiday has an end, not before its start; one start per kind", async () => {
    const { orm } = await newApp(database)
    const em = await firstUserEm(orm)
    // Plan 1, the usual one, starts today, 7 Dec. A holiday may start that day too, and last only it.
    await em.insert(Plan, { kind: 'holiday', startsOn: '2026-12-07', endsOn: '2026-12-07', note: '' })
    for (const [row, check] of [
      [{ kind: 'trip' }, 'plans_kind_check'],
      [{ kind: 'usual', endsOn: '2026-12-27' }, 'plans_ends_on_check'],
      [{ kind: 'holiday' }, 'plans_ends_on_check'],
      [{ kind: 'holiday', endsOn: '2026-12-20' }, 'plans_range_check'],
    ] as const) {
      const refused = await em.insert(Plan, { startsOn: '2026-12-21', note: '', ...row }).catch((error: Error) => error)
      expect(refused, JSON.stringify(row)).toBeInstanceOf(CheckConstraintViolationException)
      expect(String(refused), JSON.stringify(row)).toContain(check)
    }
    for (const row of [{ kind: 'usual' }, { kind: 'holiday', endsOn: '2026-12-10' }] as const) {
      const refused = await em.insert(Plan, { startsOn: '2026-12-07', note: '', ...row }).catch((error: Error) => error)
      expect(refused, JSON.stringify(row)).toBeInstanceOf(UniqueConstraintViolationException)
    }
    const plans = await em.fork().find(Plan, {}, { orderBy: { id: 'asc' } })
    expect(plans.map(({ kind, startsOn, endsOn }) => [kind, startsOn, endsOn ?? null])).toEqual([
      ['usual', '2026-12-07', null],
      ['holiday', '2026-12-07', '2026-12-07'],
    ])
  })

  test("a holiday's kept-apart exercises go with it, and with an exercise deleted for good", async () => {
    const { app, orm } = await newApp(database)
    for (const name of ['Pistols', 'Dips']) await request(app).post('/api/exercises').send({ name, groupIds: [] }).expect(201)
    const holiday = (await request(app).post('/api/holidays').send({ startsOn: '2026-12-07', endsOn: '2026-12-20' }).expect(201)).body
    for (const id of [1, 2]) await request(app).put(`/api/holidays/${holiday.id}/apart/${id}`).set('X-Pumpernickel', '1').expect(204)
    const keptApart = async () => (await firstUserEm(orm)).fork().count(KeptApart, {})
    expect(await keptApart()).toBe(2)

    await request(app).delete('/api/exercises/1').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/holidays').expect(200)).body).toEqual([{ ...holiday, apart: [2] }])
    expect(await keptApart()).toBe(1)
    await request(app).delete(`/api/holidays/${holiday.id}`).set('X-Pumpernickel', '1').expect(204)
    expect(await keptApart()).toBe(0)
  })

  test('entries from before positions (NULL) come first, by id; a new one goes after the highest position', async () => {
    const { app, orm } = await newApp(database)
    for (const name of ['A', 'B', 'C']) await request(app).post('/api/exercises').send({ name, groupIds: [] }).expect(201)
    const em = await firstUserEm(orm)
    const entry = { planId: 1, weekday: 1, sets: '3', reps: '5', notes: '', optional: 0 }
    await em.insert(PlanEntry, { ...entry, exerciseId: 3, position: 1 })
    await em.insert(PlanEntry, { ...entry, exerciseId: 2, position: null })
    await em.insert(PlanEntry, { ...entry, exerciseId: 1, position: null })
    const order = async () => (await request(app).get('/api/plan').expect(200)).body.map((e: { exerciseId: number }) => e.exerciseId)
    const day = async () => (await request(app).get('/api/days/2026-12-07').expect(200)).body.entries.map((e: { name: string }) => e.name)
    expect(await order()).toEqual([2, 1, 3])
    expect(await day()).toEqual(['B', 'A', 'C'])
    await request(app).post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '1', reps: '1', notes: '', optional: true }).expect(201)
    expect((await em.fork().findOneOrFail(PlanEntry, { id: 4 })).position).toBe(2)
    expect(await order()).toEqual([2, 1, 3, 1])
  })

  test('of equal sets on a day the first counts: milestones (newest first), then sets by number', async () => {
    const { app } = await newApp(database)
    for (const name of ['A', 'B', 'C', 'D', 'E']) await request(app).post('/api/exercises').send({ name, groupIds: [] }).expect(201)
    const note = async (id: number, set: number, reps: number | null, weightKg: number | null) =>
      request(app).put(`/api/days/2026-01-01/exercises/${id}/sets/${set}`).send({ reps, weightKg }).expect(204)
    for (const id of [1, 2, 3, 4, 5]) {
      await request(app).put(`/api/days/2026-01-01/exercises/${id}`).send({ setsDone: 4 }).expect(204)
      await request(app).put(`/api/days/2026-01-02/exercises/${id}`).send({ setsDone: 1 }).expect(204) // on the day to look at
    }
    await note(1, 1, 0, 10) // 0 reps and none noted are equal: set 1 counts
    await note(1, 2, null, 10)
    await note(2, 2, null, 10) // also when set 2 was noted first
    await note(2, 1, 0, 10)
    await note(3, 1, null, 10)
    await note(3, 2, 0, 10)
    await note(4, 3, 5, 0)
    await note(4, 1, 5, null)
    await note(5, 1, 5, 10)
    const milestone = { date: '2026-01-01', exerciseId: 5, reps: 5, weightKg: 10 }
    await request(app).post('/api/milestones').send(milestone).expect(201) // id 1
    await request(app).post('/api/milestones').send(milestone).expect(201) // id 2: counts
    const best = async (id: number) =>
      (await request(app).get(`/api/days/2026-01-02`).expect(200)).body.entries.find((e: { exerciseId: number }) => e.exerciseId === id).best
    expect(await best(1)).toMatchObject({ reps: 0, weightKg: 10 })
    expect(await best(2)).toMatchObject({ reps: 0, weightKg: 10 })
    expect(await best(3)).toMatchObject({ reps: null, weightKg: 10 })
    expect(await best(4)).toMatchObject({ reps: 5, weightKg: null })
    const records = (await request(app).get('/api/records').expect(200)).body
    expect(records.find((r: { exerciseId: number }) => r.exerciseId === 5).steps).toEqual([
      { date: '2026-01-01', reps: 5, weightKg: 10, easierReps: null, timedReps: null, bands: null, milestoneId: 2, setting: null, bodyKg: null },
    ])
  })
})
