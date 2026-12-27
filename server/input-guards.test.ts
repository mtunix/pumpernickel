// What a request may send as a date or as a whole number (an id, a weekday, a count) before it reaches the database
// (dates.ts isDate, orm-types.ts storedAlike; ids of other rows: owner.ts): refused alike on every database (test-databases.ts),
// where SQLite stored what Postgres would round (1.5 → another row) or refuse, and where days before the year 1 or
// after 9999 made loops that never ended.
import request from 'supertest'
import { firstDate, isDate, lastDate } from '../shared/dates.ts'
import { storedAlike } from './platform/orm-types.ts'
import { appWithoutLogin, describeDatabases, type TestDatabase, testDatabases } from './testing/test-databases.ts'
import { maxHistoryWeeks } from './training/log.routes.ts'

test('a date is a real one from 0100-01-01 to 9899-12-31', () => {
  expect([firstDate, lastDate]).toEqual(['0100-01-01', '9899-12-31'])
  for (const date of ['0100-01-01', '1900-02-28', '2024-02-29', '2026-12-07', '9899-12-31']) expect(isDate(date), date).toBe(true)
  for (const date of [
    '0000-01-01',
    '0001-01-01',
    '0099-12-31',
    '9900-01-01',
    '9999-12-31',
    '2026-02-30',
    '2026-13-01',
    '2026-1-1',
    '+02026-01-01',
    'abc',
    20261207,
  ])
    expect(isDate(date), String(date)).toBe(false)
})

test('a value is stored alike in an integer column when it is a whole number in range, as a number or as digits', () => {
  for (const value of [1, 0, -1, 2147483647, -2147483648, '2', '0', '2147483647', NaN, null, undefined, true, [1], { a: 1 }])
    expect(storedAlike(value), JSON.stringify(value)).toBe(true)
  for (const value of [1.5, 2.5, 2147483648, -2147483649, 1e10, Infinity, '1.5', 'abc', '-1', ' 2', '2147483648', ''])
    expect(storedAlike(value), JSON.stringify(value)).toBe(false)
})

/** Two groups, two exercises (ids 1 and 2), a plan entry for each on Monday, and three sets of exercise 2 on 2026-12-01. */
async function setup(database: TestDatabase) {
  const { orm } = await database.open()
  const app = appWithoutLogin(orm, {}, { rateLimit: { scale: 0 } })
  for (const name of ['Back', 'Legs']) await request(app).post('/api/groups').send({ name }).expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Row', groupIds: [1] })
    .expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Squat', groupIds: [2] })
    .expect(201)
  for (const exerciseId of [1, 2])
    await request(app).post('/api/plan').send({ weekday: 1, exerciseId, sets: '3', reps: '5', notes: '', optional: false }).expect(201)
  await request(app).put('/api/days/2026-12-01/exercises/2').send({ setsDone: 3 }).expect(204)
  await request(app).put('/api/days/2026-12-01/exercises/2/sets/2').send({ reps: 5 }).expect(204)
  const answer = async (method: 'get' | 'put' | 'post' | 'delete', path: string, body?: object) => {
    const response = body === undefined ? await request(app)[method](path) : await request(app)[method](path).send(body)
    return [response.status, response.text] as const
  }
  /** The answer to a GET, read. */
  const read = async (path: string) => JSON.parse((await answer('get', path))[1])
  /** 2026-12-01 as the day shows it: each exercise's sets done, skipped or not, and its noted sets. */
  const day = async () =>
    (await read('/api/days/2026-12-01')).entries.map(
      (e: { exerciseId: number; setsDone: number; skipped: boolean; details: { setNumber: number; reps: number }[] }) => [
        e.exerciseId,
        e.setsDone,
        e.skipped,
        e.details.map((d) => [d.setNumber, d.reps]),
      ],
    )
  const plan = async () =>
    (await read('/api/plan')).map((entry: { id: number; exerciseId: number; weekday: number }) => [entry.id, entry.exerciseId, entry.weekday])
  return { app, answer, read, day, plan }
}

/** The date of every test here. */
function onTheSeventh() {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') })
  })
  afterEach(() => vi.useRealTimers())
}

describeDatabases(testDatabases)('on $name', (database: TestDatabase) => {
  onTheSeventh()

  const noExercise = [400, '{"error":"There is no such exercise."}']
  const noGroup = [400, '{"error":"There is no such muscle group."}']

  test('an id Postgres would round or refuse is refused before anything is written', async () => {
    const { answer, read, day, plan } = await setup(database)
    // Postgres would have stored 1.5 as exercise 2, and refused 2147483648 with a 500.
    for (const id of ['1.5', '2.5', '2147483648', '99999999999']) {
      expect(await answer('put', `/api/days/2026-12-01/exercises/${id}`, { setsDone: 1 }), id).toEqual(noExercise)
      expect(await answer('put', `/api/days/2026-12-01/exercises/${id}/skip`, {}), id).toEqual(noExercise)
    }
    expect(await day()).toEqual([[2, 3, false, [[2, 5]]]])
    // One that is no number is no exercise either; for a skip nothing at all, as before.
    expect(await answer('put', '/api/days/2026-12-01/exercises/abc', { setsDone: 1 })).toEqual(noExercise)
    expect(await answer('put', '/api/days/2026-12-01/exercises/abc/skip', {})).toEqual([204, ''])

    // In bodies: a plan entry's exercise, an exercise's groups.
    for (const exerciseId of [1.5, 2.5, 2147483648, '1.5', 'abc'])
      expect(await answer('post', '/api/plan', { weekday: 2, exerciseId, sets: '1', reps: '1', notes: '', optional: false }), String(exerciseId)).toEqual(
        noExercise,
      )
    expect(await answer('put', '/api/plan/1', { weekday: 1, exerciseId: 1.5, sets: '3', reps: '5', notes: '', optional: false })).toEqual(noExercise)
    // Text that Number() takes for 1 but that is no id in digits.
    for (const exerciseId of ['0x1', '1e0', ' 1', '1.0', '']) {
      const entry = { weekday: 1, exerciseId, sets: '1', reps: '1', notes: '', optional: false }
      expect(await answer('post', '/api/plan', entry), exerciseId).toEqual(noExercise)
      expect(await answer('put', '/api/plan/2', entry), exerciseId).toEqual(noExercise)
    }
    expect(await plan()).toEqual([
      [1, 1, 1],
      [2, 2, 1],
    ])
    expect(await answer('post', '/api/exercises', { name: 'Dips', groupIds: [1.5] })).toEqual(noGroup) // not made (one transaction)
    expect(await answer('put', '/api/exercises/1', { name: 'Row', groupIds: [2.5], measure: 'reps', archived: false })).toEqual(noGroup)
    expect((await read('/api/exercises')).map((e: { id: number; name: string; groupIds: number[] }) => [e.id, e.name, e.groupIds])).toEqual([
      [1, 'Row', [1]], // a refused edit changes nothing (one transaction: training/exercises.ts)
      [2, 'Squat', [2]],
    ])

    // Digits are still that id, on both.
    const [status, text] = await answer('post', '/api/plan', { weekday: 2, exerciseId: '2', sets: '1', reps: '1', notes: '', optional: false })
    expect([status, JSON.parse(text).exerciseId]).toEqual([201, '2'])
  })

  test("what a constraint refuses is said in words, in the request's language, never the database's", async () => {
    const { answer, app } = await setup(database)
    const refused = (error: string) => [400, JSON.stringify({ error })]
    const entry = { weekday: 2, sets: '1', reps: '1', notes: '', optional: false }
    expect(await answer('post', '/api/plan', { ...entry, exerciseId: 99 })).toEqual(refused('There is no such exercise.'))
    expect(await answer('put', '/api/days/2026-12-01/exercises/99', { setsDone: 1 })).toEqual(refused('There is no such exercise.'))
    expect(await answer('post', '/api/exercises', { name: 'Dips', groupIds: [99] })).toEqual(refused('There is no such muscle group.'))
    expect(await answer('post', '/api/groups', { name: '' })).toEqual(refused('The value of "name" is not allowed.')) // a CHECK
    expect(await answer('post', '/api/groups', { name: null })).toEqual(refused('"name" is missing.')) // a NOT NULL
    expect(await answer('post', '/api/groups', { name: 'Back' })).toEqual(refused('This name is already taken.')) // a UNIQUE
    const german = async (path: string, body: object) => (await request(app).post(path).set('Accept-Language', 'de-DE').send(body).expect(400)).body.error
    expect(await german('/api/exercises', { name: 'Dips', groupIds: [99] })).toBe('Diese Muskelgruppe gibt es nicht.')
    expect(await german('/api/groups', { name: '' })).toBe('Der Wert von „name“ ist nicht erlaubt.')
    expect(await german('/api/groups', { name: null })).toBe('„name“ fehlt.')
  })

  test('a number too large for any (1e999 in JSON) is refused where text is stored, in the same words', async () => {
    const { app, read } = await setup(database)
    for (const [method, path, body, error = 'A value is not allowed.'] of [
      ['post', '/api/groups', '{"name":1e999}'],
      ['put', '/api/groups/1', '{"name":-1e999}'],
      ['put', '/api/exercises/1', '{"name":1e999,"groupIds":[1],"measure":"reps","archived":false}', 'Give the exercise a name.'],
      ['put', '/api/exercises/1', '{"name":"Row","groupIds":[1],"measure":1e999,"archived":false}'],
      ['put', '/api/days/2026-12-01/note', '{"note":1e999}'],
    ] as const) {
      const response = await request(app)[method](path).set('Content-Type', 'application/json').send(body)
      expect([response.status, response.body], `${path} ${body}`).toEqual([400, { error }])
    }
    expect(await read('/api/groups')).toEqual([
      { id: 1, name: 'Back' },
      { id: 2, name: 'Legs' },
    ])
  })

  test('a value that is neither text nor a number is refused where one is stored, in the same words', async () => {
    const { answer, read } = await setup(database)
    const profile = { validFrom: '2026-12-01', sex: 'male', birthDate: '1990-05-17', heightCm: 181 }
    for (const [method, path, body] of [
      ['post', '/api/groups', { name: {} }],
      ['put', '/api/groups/1', { name: ['Back'] }],
      ['put', '/api/exercises/1', { name: 'Row', groupIds: [1], measure: [], archived: false }],
      ['put', '/api/days/2026-12-01/note', { note: {} }],
      ['put', '/api/profile', { ...profile, sex: { a: 1 } }],
      ['put', '/api/profile', { ...profile, macroMode: true }],
    ] as const)
      expect(await answer(method, path, body), `${path} ${JSON.stringify(body)}`).toEqual([400, '{"error":"A value is not allowed."}'])
    expect(await read('/api/groups')).toEqual([
      { id: 1, name: 'Back' },
      { id: 2, name: 'Legs' },
    ])
    expect(await read('/api/profile/versions')).toEqual([])
  })

  test('a weekday, sets done or a set number that is no whole number is refused, or no set', async () => {
    const { answer, day, plan } = await setup(database)
    const weekdayError = [400, '{"error":"weekday is a whole number from 1 (Monday) to 7."}']
    expect(await answer('post', '/api/plan', { weekday: 1.5, exerciseId: 1, sets: '1', reps: '1', notes: '', optional: false })).toEqual(weekdayError)
    expect(await answer('put', '/api/plan/1', { weekday: 2.5, exerciseId: 1, sets: '3', reps: '5', notes: '', optional: false })).toEqual(weekdayError)
    expect(await plan()).toEqual([
      [1, 1, 1],
      [2, 2, 1],
    ])
    // A weekday out of range: the route's check (training/plan.routes.test.ts), before the database's.
    expect(await answer('post', '/api/plan', { weekday: 8, exerciseId: 1, sets: '1', reps: '1', notes: '', optional: false })).toEqual(weekdayError)

    for (const setsDone of [1.5, '2.5', 2147483648, 10_000, -2, '3', null, true, undefined])
      expect(await answer('put', '/api/days/2026-12-01/exercises/2', { setsDone }), String(setsDone)).toEqual([
        400,
        '{"error":"setsDone is a whole number from 0 to 9999."}',
      ])
    // Set 1.5 is no set: nothing is noted (Postgres would have changed set 2).
    expect(await answer('put', '/api/days/2026-12-01/exercises/2/sets/1.5', { reps: 9 })).toEqual([204, ''])
    expect(await day()).toEqual([[2, 3, false, [[2, 5]]]])
  })
})

// Refused by the routes before any query (isDate, the weeks' range): on one database.
describe('on SQLite', () => {
  onTheSeventh()

  test('a date outside 0100-01-01 … 9899-12-31 is refused; it made endless loops or Postgres errors', async () => {
    const { answer } = await setup(testDatabases[0])
    const mustBe = [400, '{"error":"The date must be YYYY-MM-DD."}']
    expect((await answer('post', '/api/supplements', { name: 'Zinc', dose: 1, unit: 'mg' }))[0]).toBe(201)
    for (const date of ['0000-01-01', '0001-01-01', '9999-12-31', 'abc']) {
      expect(await answer('get', `/api/adaptive-tdee/${date}`), date).toEqual(mustBe)
      expect(await answer('get', `/api/check-in/${date}`), date).toEqual(mustBe)
      expect(await answer('get', `/api/energy/${date}`), date).toEqual(mustBe)
      expect(await answer('post', `/api/days/${date}/diary`, { meal: 'snacks', quick: { name: 'q', nutrients: { kcal: 1 } } }), date).toEqual(mustBe)
      expect(await answer('get', `/api/days/${date}/diary`), date).toEqual(mustBe)
      expect(await answer('get', `/api/days/${date}/status`), date).toEqual(mustBe)
      expect(await answer('put', `/api/days/${date}/status`, { complete: true }), date).toEqual(mustBe)
      expect((await answer('get', `/api/weights?from=${date}&to=${date}`))[0], date).toBe(400)
      expect((await answer('get', `/api/nutrition-history?from=${date}&to=${date}`))[0], date).toBe(400)
      expect((await answer('post', '/api/supplements/1/period', { from: date, to: date, taken: true }))[0], date).toBe(400)
      expect((await answer('put', '/api/profile', { validFrom: date, sex: 'male', birthDate: '1990-05-17', heightCm: 181 }))[0], date).toBe(400)
    }
    // The training log's routes took any :date before (stored 'abc' in SQLite; Postgres refused it with a 500).
    const isNot = [400, '{"error":"The date is YYYY-MM-DD."}']
    for (const date of ['abc', '2026-02-30', '0000-01-01', '9999-12-31']) {
      expect(await answer('get', `/api/days/${date}`), date).toEqual(isNot)
      expect(await answer('get', `/api/weeks/${date}`), date).toEqual(isNot)
      expect(await answer('get', `/api/history/${date}`), date).toEqual(isNot)
      expect(await answer('put', `/api/days/${date}/note`, { note: 'n' }), date).toEqual(isNot)
      expect(await answer('put', `/api/days/${date}/exercises/1`, { setsDone: 1 }), date).toEqual(isNot)
      expect(await answer('put', `/api/days/${date}/exercises/1/sets/1`, { reps: 5 }), date).toEqual(isNot)
      expect(await answer('put', `/api/days/${date}/exercises/1/skip`, {}), date).toEqual(isNot)
      // (Taking back: 204 on SQLite before, a 500 on Postgres for a day no calendar has.)
      for (const path of ['exercises/1', 'exercises/1/skip', 'extras/1', 'efforts/1'])
        expect(await answer('delete', `/api/days/${date}/${path}`, {}), `${date} ${path}`).toEqual(isNot)
    }
    // History: 1 to 520 weeks (120000 weeks back went before the year 0).
    expect(maxHistoryWeeks).toBe(520)
    for (const weeks of ['0', '-1', '1.5', 'abc', '521', '120000'])
      expect(await answer('get', `/api/history/2026-12-07?weeks=${weeks}`), weeks).toEqual([400, '{"error":"Send ?weeks= from 1 to 520."}'])
    expect(JSON.parse((await answer('get', '/api/history/2026-12-07?weeks=1'))[1]).weeks).toHaveLength(1)
    expect(JSON.parse((await answer('get', '/api/history/2026-12-07'))[1]).weeks).toHaveLength(8)
  }, 30_000) // about 100 requests
})
