import request from 'supertest'
import { startUser } from '../start.ts'
import { IdempotencyKey, pruneIdempotencyKeys } from './idempotency.ts'
import { sqliteConnection } from './orm.ts'
import { userEm } from './owner.ts'
import { createApp } from '../app.ts'
import { appWithoutLogin, signedInCookie, testApp, testDatabase, testDatabases } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from './users.ts'

async function newApp() {
  const { app } = await testApp()
  return { app }
}

// The ntfy servers saved here are ones the admin lists (NTFY_SERVERS, reminders.ts; the routes read process.env).
beforeEach(() => void vi.stubEnv('NTFY_SERVERS', 'http://ntfy.test, http://ntfy.local'))
afterEach(() => void vi.unstubAllEnvs())

const quick = { meal: 'breakfast', quick: { name: 'Riegel', nutrients: { kcal: 200 } } }

test('a POST replayed with the same key returns the first answer and creates nothing new', async () => {
  const { app } = await newApp()
  const first = await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k1').send(quick).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k1').send(quick).expect(201)
  expect(again.body).toEqual(first.body)
  expect(again.headers['idempotent-replay']).toBe('true')
  const day = await request(app).get('/api/days/2026-11-10/diary')
  expect(day.body.meals[0].entries).toHaveLength(1)
  // another key is another entry
  await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k2').send(quick).expect(201)
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries).toHaveLength(2)
})

test('without a key nothing changes: every POST counts', async () => {
  const { app } = await newApp()
  await request(app).post('/api/days/2026-11-10/diary').send(quick).expect(201)
  await request(app).post('/api/days/2026-11-10/diary').send(quick).expect(201)
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries).toHaveLength(2)
})

test('empty answers (204) are replayed too', async () => {
  const { app } = await newApp()
  const { body: entry } = await request(app).post('/api/days/2026-11-10/diary').send(quick)
  await request(app).delete(`/api/diary/${entry.id}`).set('X-Pumpernickel', '1').set('Idempotency-Key', 'd1').expect(204)
  const replay = await request(app).delete(`/api/diary/${entry.id}`).set('X-Pumpernickel', '1').set('Idempotency-Key', 'd1').expect(204)
  expect(replay.headers['idempotent-replay']).toBe('true')
})

test('a refusal is not stored: retried with the same key after fixing its cause, the write goes through', async () => {
  const { app } = await newApp()
  const run = { code: '12150', minutes: 30 }
  const refused = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(400)
  expect(refused.body.error).toMatch(/weight first/)
  await request(app).put('/api/weights/2026-11-10').send({ kg: 80 }).expect(200)
  const saved = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(201)
  expect(again.headers['idempotent-replay']).toBe('true')
  expect(again.body).toEqual(saved.body)
})

test('a combo log replayed after a lost answer gives the same entries', async () => {
  const { app } = await newApp()
  const { body: food } = await request(app)
    .post('/api/your-foods')
    .send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  const { body: combo } = await request(app)
    .post('/api/combos')
    .send({ name: 'Frühstück', items: [{ foodId: food.foodId, amount: 200 }] })
  const body = { comboId: combo.id, meal: 'breakfast' }
  const first = await request(app).post('/api/days/2026-11-10/diary/combo').set('Idempotency-Key', 'c1').send(body).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/diary/combo').set('Idempotency-Key', 'c1').send(body).expect(201)
  expect(again.body.entries.map((e: { id: number }) => e.id)).toEqual(first.body.entries.map((e: { id: number }) => e.id))
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(120)
})

test('the same key on another route is refused; GETs ignore the header', async () => {
  const { app } = await newApp()
  await request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'w1').send({ kg: 80 }).expect(200)
  await request(app).put('/api/weights/2026-11-11').set('Idempotency-Key', 'w1').send({ kg: 81 }).expect(422)
  await request(app).get('/api/weight/2026-11-10').set('Idempotency-Key', 'w1').expect(200)
})

test("keys older than 7 days are forgotten, everyone's (also a disabled person's), by the hourly job", async () => {
  const { app, orm } = await testApp()
  const first = await firstUserId(orm.em.fork())
  const other = await createUser(orm.em.fork(), { username: 'other', displayName: 'Other', role: 'member' })
  await orm.em.fork().nativeUpdate(User, { id: other }, { disabledAt: '2026-01-01T00:00:00Z' })
  const now = new Date('2026-12-16T12:00:00Z')
  for (const user of [first, other])
    for (const [key, createdAt] of [
      ['old', '2026-12-09T11:59:59Z'],
      ['week', '2026-12-09T12:00:00Z'],
    ])
      await userEm(orm, user).insert(IdempotencyKey, { key, method: 'PUT', path: '/x', status: 200, body: null, createdAt })
  // A write prunes nothing by itself.
  await request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'new').send({ kg: 80 }).expect(200)
  expect(await userEm(orm, first).count(IdempotencyKey, {})).toBe(3)
  expect(await pruneIdempotencyKeys(orm, now)).toBe(2)
  for (const user of [first, other])
    expect((await userEm(orm, user).find(IdempotencyKey, {}, { orderBy: { key: 'asc' } })).map((row) => row.key)).toEqual(
      user === first ? ['new', 'week'] : ['week'],
    )
})

test("the same key from two people: each their own answer, neither waits for the other's", async () => {
  const { orm } = await testDatabase()
  const other = await createUser(orm.em.fork(), { username: 'other', displayName: 'Other', role: 'member' })
  await startUser(userEm(orm, other))
  // The first person's test message hangs in ntfy until released: their key is running meanwhile.
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  const fetch = (async () => {
    if (calls++ === 0) await held
    return new Response('', { status: 200 })
  }) as unknown as typeof globalThis.fetch
  // Each person signed in (AUTH=accounts); undefined: the first person.
  const app = createApp(orm, { fetch })
  const cookie = { first: await signedInCookie(orm, await firstUserId(orm.em.fork())), other: await signedInCookie(orm, other) }
  const as = (user: string | undefined) => (call: request.Test) => call.set('Cookie', user ? cookie.other : cookie.first)
  for (const user of [undefined, other]) await as(user)(request(app).put('/api/reminders')).send({ serverUrl: 'http://ntfy.test' }).expect(200)
  const test = (user: string | undefined) => as(user)(request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set('Idempotency-Key', 'same'))
  const mine = test(undefined).then((answer) => answer)
  while (calls === 0) await new Promise((resolve) => setTimeout(resolve, 5))
  await test(other).expect(200, { ok: true }) // not 409: the running key is the first person's
  await test(undefined).expect(409) // their own, still running
  release()
  expect((await mine).status).toBe(200)
  expect((await test(other)).headers['idempotent-replay']).toBe('true')
  expect((await test(undefined)).headers['idempotent-replay']).toBe('true')
  // A write under the same key: each person's own row.
  const put = (user: string | undefined, kg: number) => as(user)(request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'w')).send({ kg })
  await put(undefined, 80).expect(200)
  await put(other, 60).expect(200)
  expect((await as(undefined)(request(app).get('/api/weight/2026-11-10'))).body.weighIn).toBe(80)
  expect((await as(other)(request(app).get('/api/weight/2026-11-10'))).body.weighIn).toBe(60)
})

// On SQLite in memory whatever TEST_DATABASE_URL says: the trigger is SQLite's.
test('a write whose answer cannot be stored answers with that error; the write stays', async () => {
  const { orm } = await testDatabases[0].open()
  const app = appWithoutLogin(orm)
  ;(await sqliteConnection(orm)).exec("CREATE TRIGGER refuse BEFORE INSERT ON idempotency_keys BEGIN SELECT RAISE(ABORT, 'no room'); END")
  const fault = { error: 'Something went wrong on the server. Its log says more.' }
  await request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'f1').send({ kg: 80 }).expect(500, fault)
  expect((await request(app).get('/api/weight/2026-11-10')).body.weighIn).toBe(80)
  await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'f2').send(quick).expect(500, fault)
  const [entry] = (await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries
  await request(app).delete(`/api/diary/${entry.id}`).set('X-Pumpernickel', '1').set('Idempotency-Key', 'f3').expect(500, fault)
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries).toEqual([])
})

test('the same key while the first is still running gets 409; once answered, the answer', async () => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  const fetch = (async () => {
    await held
    return new Response('{}', { status: 200 })
  }) as unknown as typeof globalThis.fetch
  const { app } = await testApp({ fetch })
  await request(app).put('/api/reminders').send({ serverUrl: 'http://ntfy.local' }).expect(200)
  const first = request(app)
    .post('/api/reminders/test')
    .set('X-Pumpernickel', '1')
    .set('Idempotency-Key', 't1')
    .then((res) => res)
  await new Promise((resolve) => setTimeout(resolve, 50)) // the first is waiting for ntfy now
  const second = await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set('Idempotency-Key', 't1').expect(409)
  expect(second.body.error).toMatch(/still/i)
  release()
  expect((await first).status).toBe(200)
  const again = await request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set('Idempotency-Key', 't1').expect(200, { ok: true })
  expect(again.headers['idempotent-replay']).toBe('true')
})

test('a client that gave up waiting (its timeout) leaves the key running: the resend gets 409, never runs it twice', async () => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  let calls = 0
  const fetch = (async () => {
    calls++
    await held
    return new Response('{}', { status: 200 })
  }) as unknown as typeof globalThis.fetch
  const { app } = await testApp({ fetch })
  await request(app).put('/api/reminders').send({ serverUrl: 'http://ntfy.local' }).expect(200)
  const send = () => request(app).post('/api/reminders/test').set('X-Pumpernickel', '1').set('Idempotency-Key', 't2')
  await expect(send().timeout(100)).rejects.toThrow(/timeout/i) // the phone's 15 s, here 0.1 s: the connection closes
  const resent = await send()
    .timeout(1000)
    .then(
      (res) => res.status,
      () => 'ran again: waited for ntfy',
    )
  expect(resent).toBe(409)
  release()
  await vi.waitFor(async () => expect((await send()).headers['idempotent-replay']).toBe('true'))
  expect(calls).toBe(1)
})
