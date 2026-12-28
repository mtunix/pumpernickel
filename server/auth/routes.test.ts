// Signing in and out, sessions on devices, the 401 of every route that needs a person (AUTH=accounts), and AUTH=none.
import type { Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { IdempotencyKey } from '../platform/idempotency.ts'
import { startDatabase } from '../start.ts'
import { userEm } from '../platform/owner.ts'
import { appWithoutLogin, longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { hashPassword, scryptRuns } from './passwords.ts'
import { authSettings } from './settings.ts'
import { Device, Session } from './entities.ts'

// Each password hashed or checked is ~80 ms of scrypt on a laptop, several times that on a Raspberry Pi.
vi.setConfig({ testTimeout: longTest(30_000) })

const password = 'right password 123'
let stored: string
beforeAll(async () => {
  stored = await hashPassword(password) // (once: a hash takes ~80 ms)
})
afterEach(() => {
  vi.useRealTimers()
})

/** A database with the admin "ann" and the member "bea", both with `password`; the app on it (AUTH=accounts). */
async function setUp(options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: stored })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: stored })
  const app = createApp(orm, {}, { rateLimit: { scale: 0 }, ...options })
  return { orm, app, ann, bea }
}

/** The pn_device cookie a response sets ('' when it deletes it), and its whole Set-Cookie. */
function cookieOf(response: request.Response) {
  const header = ([] as string[]).concat(response.headers['set-cookie'] ?? []).find((value) => value.startsWith('pn_device='))
  return { pair: header?.split(';')[0] ?? '', header: header ?? '' }
}

const signIn = (app: Express, username: string, secret = password, cookie?: string) => {
  const call = request(app).post('/api/auth/login')
  return (cookie ? call.set('Cookie', cookie) : call).send({ username, password: secret })
}

test('signing in: the person, and a device cookie (HttpOnly, SameSite=Lax, Path=/, a year); then the requests are theirs', async () => {
  const { orm, app, ann } = await setUp()
  await request(app).get('/api/me').expect(401, { error: 'Please sign in.' })
  expect((await orm.em.fork().findOneOrFail(User, { id: ann })).lastSignInAt).toBeNull()
  const answer = await signIn(app, '  ANN ').expect(200)
  expect(Date.now() - Date.parse((await orm.em.fork().findOneOrFail(User, { id: ann })).lastSignInAt!)).toBeLessThan(60_000) // (the admin's list)
  expect(answer.body).toEqual({
    id: ann,
    username: 'ann',
    displayName: 'Ann',
    role: 'admin',
    first: true,
    auth: 'accounts',
    methods: ['password'],
    hasPassword: true,
    hasPin: false,
  })
  const { pair, header } = cookieOf(answer)
  expect(pair).toMatch(/^pn_device=[\w-]{43}$/)
  expect(header).toBe(`${pair}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`)
  expect((await request(app).get('/api/me').set('Cookie', pair).expect(200)).body.username).toBe('ann')
  await request(app).put('/api/weights/2026-12-01').set('Cookie', pair).send({ kg: 80 }).expect(200)
  expect((await request(app).get('/api/weight/2026-12-01').set('Cookie', pair).expect(200)).body.weighIn).toBe(80)
  await request(app).get('/api/weight/2026-12-01').expect(401)
})

test('a wrong password, an unknown or invalid name, no password, a disabled person’s wrong password: the same 401, after the same work', async () => {
  const { orm, app } = await setUp()
  await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'member' }) // no password
  const dan = await createUser(orm.em.fork(), { username: 'dan', displayName: 'Dan', role: 'member' })
  await orm.em.fork().nativeUpdate(User, { id: dan }, { passwordHash: stored, disabledAt: '2026-12-01T00:00:00.000Z' })
  await signIn(app, 'warm-up') // (the dummy hash an unknown name is checked against is made once, at its first use)
  const answers = []
  for (const [username, secret] of [
    ['ann', 'wrong password'],
    ['zoe', password],
    ['cid', password],
    ['dan', 'wrong password'],
    ['not a name!', password],
    ['', password],
  ]) {
    const before = scryptRuns()
    const answer = await signIn(app, username, secret)
    answers.push({ status: answer.status, body: answer.body, cookie: cookieOf(answer).pair })
    expect(scryptRuns() - before, username).toBe(1)
  }
  expect(answers).toEqual(answers.map(() => ({ status: 401, body: { error: 'Wrong username or password.' }, cookie: '' })))
  // The disabled person with the right password: told so (auth/invite.test.ts), after the same work; not signed in.
  const before = scryptRuns()
  expect((await signIn(app, 'dan', password).expect(403)).body.reason).toBe('disabled')
  expect(scryptRuns() - before).toBe(1)
  expect(await orm.em.fork().count(Session, {})).toBe(0)
  await request(app).post('/api/auth/login').send({ username: 'ann' }).expect(400)
  expect((await signIn(app, 'ann', 'falsches Passwort').set('Accept-Language', 'de').expect(401)).body.error).toBe('Benutzername oder Passwort ist falsch.')
})

test('a password stored at a lower cost is hashed again at the current one when its person signs in', async () => {
  const { orm, app, bea } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: await hashPassword(password, { N: 256, r: 8, p: 1 }) })
  await signIn(app, 'bea').expect(200)
  const rehashed = (await orm.em.fork().findOneOrFail(User, { id: bea })).passwordHash!
  expect(rehashed.split('$').slice(0, 4)).toEqual(['scrypt', '1024', '8', '1']) // the tests' cost (server/testing/test-setup.ts)
  await signIn(app, 'bea').expect(200)
})

test('the cookie is Secure over HTTPS: behind a trusted proxy that says so, not over plain HTTP; COOKIE_SECURE overrides', async () => {
  const behindProxy = await setUp({ trustProxy: 1 })
  expect(cookieOf(await signIn(behindProxy.app, 'ann').set('X-Forwarded-Proto', 'https')).header).toMatch(/; Secure$/)
  expect(cookieOf(await signIn(behindProxy.app, 'ann').set('X-Forwarded-Proto', 'http')).header).not.toMatch(/Secure/)
  expect(cookieOf(await signIn(behindProxy.app, 'ann')).header).not.toMatch(/Secure/)
  const untrusted = await setUp() // without TRUST_PROXY the header is anyone's: not believed
  expect(cookieOf(await signIn(untrusted.app, 'ann').set('X-Forwarded-Proto', 'https')).header).not.toMatch(/Secure/)
  const always = await setUp({ auth: authSettings({ COOKIE_SECURE: 'true' }) })
  expect(cookieOf(await signIn(always.app, 'ann')).header).toMatch(/; Secure$/)
  const never = await setUp({ trustProxy: 1, auth: authSettings({ COOKIE_SECURE: 'false' }) })
  expect(cookieOf(await signIn(never.app, 'ann').set('X-Forwarded-Proto', 'https')).header).not.toMatch(/Secure/)
})

test('a cookie the client chose, or one someone else holds, never becomes a signed-in one: signing in gives a new token', async () => {
  const { orm, app } = await setUp()
  const chosen = `pn_device=${'A'.repeat(43)}`
  const mine = cookieOf(await signIn(app, 'bea', password, chosen).expect(200)).pair
  expect(mine).not.toBe(chosen)
  await request(app).get('/api/me').set('Cookie', chosen).expect(401)
  // Someone with a device of theirs plants its cookie on Ann's browser; Ann signs in on it: the planted token stops working.
  const planted = cookieOf(await signIn(app, 'bea')).pair
  const anns = cookieOf(await signIn(app, 'ann', password, planted).expect(200)).pair
  expect(anns).not.toBe(planted)
  await request(app).get('/api/me').set('Cookie', planted).expect(401)
  expect((await request(app).get('/api/me').set('Cookie', anns).expect(200)).body.username).toBe('ann')
  expect(await orm.em.fork().count(Device, {})).toBe(2) // the planted device was kept (with Bea's session), under a new token
})

test('two people on one device: the one who signed in last answers; signing out leaves nobody active, the other’s session stays', async () => {
  const { orm, app, ann } = await setUp()
  const first = cookieOf(await signIn(app, 'ann')).pair
  const second = cookieOf(await signIn(app, 'bea', password, first)).pair
  expect((await request(app).get('/api/me').set('Cookie', second).expect(200)).body.username).toBe('bea')
  expect(await orm.em.fork().count(Session, {})).toBe(2)
  expect(await orm.em.fork().count(Device, {})).toBe(1)
  const out = await request(app).post('/api/auth/logout').set('Cookie', second).set('X-Pumpernickel', '1').expect(204)
  expect(cookieOf(out).pair).toBe('') // not deleted: Ann is still signed in on this device
  await request(app).get('/api/me').set('Cookie', second).expect(401)
  expect((await orm.em.fork().find(Session, {})).map((row) => row.personId)).toEqual([ann])
  // Ann signs in again on it: her session there is replaced, the device kept.
  const again = cookieOf(await signIn(app, 'ann', password, second)).pair
  expect((await request(app).get('/api/me').set('Cookie', again).expect(200)).body.username).toBe('ann')
  expect(await orm.em.fork().count(Session, {})).toBe(1)
  // The last one signs out: the device goes, the cookie is deleted.
  const last = await request(app).post('/api/auth/logout').set('Cookie', again).set('X-Pumpernickel', '1').expect(204)
  expect(cookieOf(last).header).toMatch(/^pn_device=; Path=\/; Max-Age=0; Expires=Thu, 01 Jan 1970/)
  expect(await orm.em.fork().count(Device, {})).toBe(0)
  await request(app).post('/api/auth/logout').set('X-Pumpernickel', '1').expect(204) // nobody: nothing to do
})

test('a session ends 30 days (SESSION_DAYS) after its last use, and a year after signing in however it is used', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-01-01T10:00:00Z') })
  const { orm, app } = await setUp()
  const cookie = cookieOf(await signIn(app, 'ann')).pair
  const at = (iso: string) => vi.setSystemTime(new Date(iso))
  at('2026-01-31T09:59:00Z') // 29 days 23 h 59 min later
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  at('2026-03-02T09:58:00Z') // 30 days after that use, minus a minute
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  for (let day = 0; day < 300; day += 20) {
    at(new Date(Date.parse('2026-03-02T09:58:00Z') + day * 86_400_000).toISOString())
    await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  }
  at('2026-12-31T09:59:00Z')
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  at('2027-01-01T10:00:00Z') // a year after signing in, used the day before
  await request(app).get('/api/me').set('Cookie', cookie).expect(401)
  expect(await orm.em.fork().count(Session, {})).toBe(0) // deleted when it was presented

  const other = await setUp({ auth: authSettings({ SESSION_DAYS: '7' }) })
  at('2027-02-01T10:00:00Z')
  const week = cookieOf(await signIn(other.app, 'bea')).pair
  at('2027-02-08T09:59:00Z')
  await request(other.app).get('/api/me').set('Cookie', week).expect(200)
  at('2027-02-15T09:59:00Z') // 7 days after the last use
  await request(other.app).get('/api/me').set('Cookie', week).expect(401)
})

test('last use is written at most once a minute per session', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-01T10:00:00Z') })
  const { orm, app } = await setUp()
  const cookie = cookieOf(await signIn(app, 'ann')).pair
  const lastUsed = async () => (await orm.em.fork().find(Session, {}))[0].lastUsedAt
  vi.setSystemTime(new Date('2026-05-01T10:00:59Z'))
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:00:00.000Z')
  vi.setSystemTime(new Date('2026-05-01T10:01:00Z'))
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:01:00.000Z')
  expect((await orm.em.fork().find(Device, {}))[0].lastUsedAt).toBe('2026-05-01T10:01:00.000Z')
  vi.setSystemTime(new Date('2026-05-01T10:01:30Z'))
  await request(app).get('/api/weight/2026-05-01').set('Cookie', cookie).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:01:00.000Z')
})

test('a disabled person’s sessions end at their next request', async () => {
  const { orm, app, bea } = await setUp()
  const cookie = cookieOf(await signIn(app, 'bea')).pair
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: '2026-12-01T00:00:00.000Z' })
  await request(app).get('/api/me').set('Cookie', cookie).expect(401)
  expect(await orm.em.fork().count(Session, {})).toBe(0)
})

test("X-Pumpernickel-Person: a request for someone who isn't the device's active person is answered 401, never with the other's data", async () => {
  const { app, ann, bea } = await setUp()
  const anns = cookieOf(await signIn(app, 'ann')).pair
  await request(app).put('/api/weights/2026-12-01').set('Cookie', anns).set('X-Pumpernickel-Person', ann).send({ kg: 80 }).expect(200)
  const device = cookieOf(await signIn(app, 'bea', password, anns)).pair // Bea signs in on the same device (another tab)
  const other = { error: 'Someone else is signed in on this device now.', reason: 'person' }
  await request(app).get('/api/weight/2026-12-01').set('Cookie', device).set('X-Pumpernickel-Person', ann).expect(401, other)
  await request(app).put('/api/weights/2026-12-02').set('Cookie', device).set('X-Pumpernickel-Person', ann).send({ kg: 81 }).expect(401, other)
  await request(app).get('/api/me').set('Cookie', device).set('X-Pumpernickel-Person', ann).expect(401, other)
  expect((await request(app).get('/api/weight/2026-12-01').set('Cookie', device).set('X-Pumpernickel-Person', bea).expect(200)).body).toBeNull() // (Ann's 80 is hers)
  expect((await request(app).get('/api/me').set('Cookie', device).expect(200)).body.id).toBe(bea) // without it: whoever is active
  // Nobody signed in: the 401 of signing in, whatever the header says.
  await request(app).get('/api/me').set('X-Pumpernickel-Person', ann).expect(401, { error: 'Please sign in.' })
  // AUTH=none: the first person's id goes, another is refused.
  const { orm } = await testDatabase()
  const open = appWithoutLogin(orm)
  const first = await firstUserId(orm.em.fork())
  await request(open).get('/api/me').set('X-Pumpernickel-Person', first).expect(200)
  await request(open).get('/api/me').set('X-Pumpernickel-Person', bea).expect(401)
})

test('changing the password: the current one is needed, the new one 10–256 characters; every other session ends', async () => {
  const { orm, app } = await setUp()
  const phone = cookieOf(await signIn(app, 'ann')).pair
  const laptop = cookieOf(await signIn(app, 'ann')).pair
  const bea = cookieOf(await signIn(app, 'bea')).pair
  const change = (cookie: string, body: object) => request(app).post('/api/auth/password').set('Cookie', cookie).send(body)
  expect((await change(phone, { current: 'wrong one!', next: 'a new password' }).expect(403)).body).toEqual({ error: 'The current password is wrong.' })
  expect((await change(phone, { next: 'a new password' }).expect(403)).body.error).toBe('The current password is wrong.')
  expect((await change(phone, { current: password, next: 'short' }).expect(400)).body).toEqual({ error: 'The password must be at least 10 characters long.' })
  expect((await change(phone, { current: password, next: 'x'.repeat(257) }).expect(400)).body).toEqual({
    error: 'The password can be at most 256 characters long.',
  })
  await request(app).get('/api/me').set('Cookie', laptop).expect(200) // nothing changed so far
  expect((await change(phone, { current: password, next: 'a new password' }).expect(200)).body).toEqual({ signedOut: 1 })
  await request(app).get('/api/me').set('Cookie', phone).expect(200)
  await request(app).get('/api/me').set('Cookie', laptop).expect(401)
  await request(app).get('/api/me').set('Cookie', bea).expect(200) // another person's: untouched
  await signIn(app, 'ann').expect(401)
  await signIn(app, 'ann', 'a new password').expect(200)
  expect(await orm.em.fork().count(Session, {})).toBe(3)
})

test('a first password (none before: a passkey or a linked login only) is a new way in: from her own page, within 15 minutes of signing in, else sign in again first', async () => {
  const { orm, app, bea } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: null })
  const old = await signedInCookie(orm, bea, new Date(Date.now() - 16 * 60_000))
  const change = (cookie: string, page: Record<string, string> = { 'X-Pumpernickel-Person': bea }) =>
    request(app).post('/api/auth/password').set('Cookie', cookie).set(page).send({ next: 'a first password' })
  // From a page that isn't hers (none named, or someone else's): refused before anything else, as adding a passkey.
  const fresh = await signedInCookie(orm, bea)
  for (const page of [{}, { 'X-Pumpernickel-Person': '00000000-0000-4000-8000-000000000000' }] as Record<string, string>[])
    expect((await change(fresh, page).expect(401)).body).toEqual({ error: expect.any(String), reason: 'person' })
  expect((await orm.em.fork().findOneOrFail(User, { id: bea })).passwordHash).toBeNull()
  expect((await change(old).expect(403)).body).toEqual({
    error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.',
    reason: 'reauth',
  })
  expect((await orm.em.fork().findOneOrFail(User, { id: bea })).passwordHash).toBeNull()
  await change(await signedInCookie(orm, bea, new Date(Date.now() - 14 * 60_000))).expect(200)
  await signIn(app, 'bea', 'a first password').expect(200)
})

test("the person's sessions: listed (theirs only, this one marked), one ended by its id; another person's is no such session", async () => {
  const { app } = await setUp()
  const phone = cookieOf(await signIn(app, 'ann').set('User-Agent', 'Phone')).pair
  const laptop = cookieOf(await signIn(app, 'ann').set('User-Agent', 'Laptop')).pair
  const bea = cookieOf(await signIn(app, 'bea').set('User-Agent', 'Beas')).pair
  const list = (await request(app).get('/api/auth/sessions').set('Cookie', phone).expect(200)).body
  expect(list.map((row: { userAgent: string; current: boolean; method: string }) => [row.userAgent, row.current, row.method]).sort()).toEqual([
    ['Laptop', false, 'password'],
    ['Phone', true, 'password'],
  ])
  expect(Object.keys(list[0]).sort()).toEqual(['current', 'endsAt', 'id', 'lastUsedAt', 'method', 'signedInAt', 'userAgent'])
  const beas = (await request(app).get('/api/auth/sessions').set('Cookie', bea).expect(200)).body
  expect(beas).toHaveLength(1)
  for (const id of [beas[0].id, 'not-a-uuid', '00000000-0000-4000-8000-000000000000'])
    expect((await request(app).delete(`/api/auth/sessions/${id}`).set('Cookie', phone).set('X-Pumpernickel', '1').expect(404)).body).toEqual({
      error: 'There is no such session.',
    })
  await request(app).get('/api/me').set('Cookie', bea).expect(200)
  const laptops = list.find((row: { userAgent: string }) => row.userAgent === 'Laptop').id
  await request(app).delete(`/api/auth/sessions/${laptops}`).set('Cookie', phone).set('X-Pumpernickel', '1').expect(204)
  await request(app).get('/api/me').set('Cookie', laptop).expect(401)
  const mine = list.find((row: { current: boolean }) => row.current).id
  const out = await request(app).delete(`/api/auth/sessions/${mine}`).set('Cookie', phone).set('X-Pumpernickel', '1').expect(204)
  expect(cookieOf(out).header).toMatch(/Max-Age=0/) // this device's last session: as signing out
  await request(app).get('/api/me').set('Cookie', phone).expect(401)
})

test('the config: what the sign-in page offers, nothing secret', async () => {
  const { app } = await setUp()
  await request(app)
    .get('/api/auth/config')
    .expect(200, { auth: 'accounts', methods: ['password'], setupPending: false })
  const fresh = createApp((await testDatabase()).orm)
  await request(fresh)
    .get('/api/auth/config')
    .expect(200, { auth: 'accounts', methods: ['password'], setupPending: true })
  await request(appWithoutLogin((await testDatabase()).orm))
    .get('/api/auth/config')
    .expect(200, { auth: 'none', methods: [], setupPending: false })
})

test('PASSWORD_LOGIN=false: the sign-in route refuses (a session made otherwise still works)', async () => {
  // (authSettings refuses it without another way in; the settings are made here as a later version would.)
  const settings = { ...authSettings({}), passwordLogin: false }
  const { orm, app, bea } = await setUp({ auth: settings })
  expect((await signIn(app, 'bea').expect(403)).body).toEqual({ error: 'Signing in with a password is switched off on this server.' })
  await request(app)
    .get('/api/me')
    .set('Cookie', await signedInCookie(orm, bea))
    .expect(200)
  // (A password is no way in then: no admin can sign in, so the setup is pending, as it is at a start: setup.ts.)
  await request(app).get('/api/auth/config').expect(200, { auth: 'accounts', methods: [], setupPending: true })
})

test('AUTH=none: every request is the first person’s, without a cookie; the sign-in routes are not there', async () => {
  const { orm } = await testDatabase()
  const app = appWithoutLogin(orm)
  const admin = await firstUserId(orm.em.fork())
  expect((await request(app).get('/api/me').expect(200)).body).toEqual({
    id: admin,
    username: 'admin',
    displayName: 'Admin',
    role: 'admin',
    first: true,
    auth: 'none',
    methods: [],
    hasPassword: false,
    hasPin: false,
  })
  await request(app).put('/api/weights/2026-12-01').send({ kg: 80 }).expect(200)
  const off = { error: 'Nobody signs in on this server: it is open to everyone who can reach it (AUTH=none).' }
  await request(app).post('/api/auth/login').send({ username: 'admin', password }).expect(404, off)
  await request(app).post('/api/auth/logout').set('X-Pumpernickel', '1').expect(404, off)
  await request(app).post('/api/auth/password').send({ current: password, next: 'whatever123' }).expect(404, off)
  await request(app).get('/api/auth/sessions').expect(404, off)
  await request(app).get('/api/auth/setup?token=x').expect(404)
  expect(await orm.em.fork().count(Device, {})).toBe(0)
})

test('a write the offline queue sends again after the session ended is answered 401, not replayed; for another person it is theirs', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-06-01T08:00:00Z') })
  const { orm, app, ann, bea } = await setUp()
  const anns = cookieOf(await signIn(app, 'ann')).pair
  const write = (cookie: string, kg: number) =>
    request(app).put('/api/weights/2026-06-01').set('Cookie', cookie).set('Idempotency-Key', 'queued-1').send({ kg })
  expect((await write(anns, 80).expect(200)).body.kg).toBe(80)
  vi.setSystemTime(new Date('2026-07-02T08:00:00Z')) // 31 days later: the session has ended
  await write(anns, 80).expect(401, { error: 'Please sign in.' })
  // Bea signs in on that device; the same request (the queue's, with Ann's key) is a new write of Bea's, not Ann's answer.
  const beas = cookieOf(await signIn(app, 'bea', password, anns)).pair
  const answer = await write(beas, 61).expect(200)
  expect(answer.headers['idempotent-replay']).toBeUndefined()
  expect(answer.body.kg).toBe(61)
  expect((await userEm(orm, ann).find(IdempotencyKey, {})).map((row) => row.key)).toEqual(['queued-1'])
  expect((await userEm(orm, bea).find(IdempotencyKey, {})).map((row) => row.key)).toEqual(['queued-1'])
})

/** The routes of the app, as Express has them: "GET /api/weights", with a path to ask for each (":x" → "1"). */
function routesOf(app: Express) {
  const stack = (app as unknown as { router: { stack: { route?: { path: unknown; methods: Record<string, boolean> } }[] } }).router.stack
  return stack.flatMap((layer) =>
    layer.route && typeof layer.route.path === 'string'
      ? Object.keys(layer.route.methods).map((method) => ({ method, path: layer.route!.path as string, name: `${method.toUpperCase()} ${layer.route!.path}` }))
      : [],
  )
}

/** The routes anyone may ask, signed in or not: every other /api route answers 401 without a session. */
const publicRoutes = [
  'GET /api/health',
  'GET /api/auth/config',
  'POST /api/auth/login',
  'POST /api/auth/logout',
  'GET /api/auth/setup',
  'POST /api/auth/setup',
  'POST /api/auth/link',
  'GET /api/auth/invite',
  'POST /api/auth/invite',
  'GET /api/auth/reset',
  'POST /api/auth/reset',
  // Signing in with the OIDC provider (oidc.ts): a flow begins before anyone is signed in, and the provider sends the
  // browser back to the callback (oidc.test.ts; the link intent asks for a session itself).
  'POST /api/auth/oidc/start',
  'GET /api/auth/oidc/callback',
  // A passkey's flow (passkeys.ts): signing in with one, or an invite, the setup or a reset link completed with one,
  // begins and ends before anyone is signed in (passkeys.test.ts; the add intent asks for a session itself, at the
  // start and at the finish).
  'POST /api/auth/passkeys/start',
  'POST /api/auth/passkeys/finish',
  // The account switcher (switch.ts): who is signed in on this device, and switching among them or locking, work while
  // nobody is active on it (from the device cookie alone; without it: an empty list, 401; switch.test.ts).
  'GET /api/auth/device',
  'POST /api/auth/switch',
]

test('every route but the public ones answers 401 without a session, also with the path in other letters or a trailing slash', async () => {
  const { orm } = await testDatabase()
  const app = createApp(orm, {}, { rateLimit: { scale: 0 } })
  const routes = routesOf(app)
  expect(
    routes.filter((route) => !route.path.startsWith('/api/')),
    'routes outside /api',
  ).toEqual([])
  expect(
    publicRoutes.filter((name) => !routes.some((route) => route.name === name)),
    'public routes that are no route',
  ).toEqual([])
  const before = await orm.em.fork().count(Device, {})
  for (const route of routes) {
    if (publicRoutes.includes(route.name)) continue
    const path = route.path.replace(/:\w+/g, '1')
    for (const variant of [path, path.toUpperCase(), `${path}/`]) {
      const answer = await request(app)[route.method as 'get'](variant).set('X-Pumpernickel', '1').send({})
      expect(answer.status, `${route.name} as ${variant}`).toBe(401)
      expect(answer.body, route.name).toEqual({ error: 'Please sign in.' })
    }
  }
  expect(await orm.em.fork().count(Device, {})).toBe(before)
})

test('Me.first: only the account that had every row before accounts (whose is what a device kept then), never another', async () => {
  const { orm, app, ann, bea } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { role: 'admin' })
  expect((await signIn(app, 'ann').expect(200)).body.first).toBe(true)
  expect((await signIn(app, 'bea').expect(200)).body.first).toBe(false)
  // That account removed (the purge), the next oldest doesn't become its owner, also after a restart.
  await orm.em.fork().nativeDelete(User, { id: ann })
  await startDatabase(orm)
  expect((await signIn(app, 'bea').expect(200)).body.first).toBe(false)
})
