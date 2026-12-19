// The account switcher (switch.ts): several people on one device, the device's list, switching with and without a
// PIN, the count of wrong PINs (before the check, race-safe; the fifth ends the session), lock, signing someone else
// out, the active person's header, the PIN routes; the PIN is no way in and never logged; AUTH=header and none.
import type { Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { userEm } from '../platform/owner.ts'
import { appWithoutLogin, longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { Weight } from '../body/entities.ts'
import { hashPassword, scryptRuns, verifyPassword } from './passwords.ts'
import { authSettings } from './settings.ts'
import { startFakeProvider } from './fake-oidc.ts'
import { createLink } from './links.ts'
import { adminCanSignIn } from './setup.ts'
import { countSeam } from './switch.ts'
import { Device, Session } from './entities.ts'
import { removable } from './ways-in.ts'

vi.setConfig({ testTimeout: longTest(30_000) }) // (passwords and PINs hashed: ~80 ms each, more on PGlite)

const password = 'right password 123'
let stored: string
beforeAll(async () => {
  stored = await hashPassword(password)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** ann (admin), bea and cid (members), all with `password`; the app (AUTH=accounts unless env says otherwise), its log. */
async function setUp(env: Record<string, string> = {}, options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: stored })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member', passwordHash: stored })
  const cid = await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'member', passwordHash: stored })
  const logged: string[] = []
  const settings = authSettings(env)
  const app = createApp(orm, {}, { auth: settings, rateLimit: { scale: 0 }, log: (line) => logged.push(line), ...options })
  return { orm, app, ann, bea, cid, logged, settings }
}

/** The pn_device cookie a response sets ('' when it deletes it), as name=value, and its whole Set-Cookie. */
function cookieOf(response: request.Response) {
  const header = ([] as string[]).concat(response.headers['set-cookie'] ?? []).find((value) => value.startsWith('pn_device='))
  return { pair: header?.split(';')[0], header }
}

/** One device on which the people named sign in, one after the other (the last is active): its cookie. */
async function device(app: Express, ...names: string[]) {
  let cookie: string | undefined
  for (const name of names) {
    const call = request(app).post('/api/auth/login')
    const answer = await (cookie ? call.set('Cookie', cookie) : call).send({ username: name, password }).expect(200)
    cookie = cookieOf(answer).pair
  }
  return cookie!
}

const people = async (app: Express, cookie?: string) => {
  const call = request(app).get('/api/auth/device')
  return (await (cookie ? call.set('Cookie', cookie) : call).expect(200)).body.people as {
    id: string
    username: string
    displayName: string
    hasPin: boolean
    active: boolean
  }[]
}
const switchTo = (app: Express, cookie: string, userId: unknown, pin?: unknown) =>
  request(app)
    .post('/api/auth/switch')
    .set('Cookie', cookie)
    .send(pin === undefined ? { userId } : { userId, pin })
const meOf = async (app: Express, cookie: string) => {
  const answer = await request(app).get('/api/me').set('Cookie', cookie)
  return answer.status === 200 ? (answer.body.username as string) : answer.status
}
const setPin = (app: Express, cookie: string, pin: unknown) => request(app).put('/api/me/pin').set('Cookie', cookie).send({ pin })

test('two and three people on one device: its list (this device only, oldest sign-in first, names only); switching without a PIN, no new token', async () => {
  const { orm, app, ann, bea, cid } = await setUp()
  expect(await people(app)).toEqual([]) // no device cookie
  const d = await device(app, 'ann', 'bea')
  expect(await people(app, d)).toEqual([
    { id: ann, username: 'ann', displayName: 'Ann', hasPin: false, active: false },
    { id: bea, username: 'bea', displayName: 'Bea', hasPin: false, active: true },
  ])
  const three = await device(app, 'ann', 'bea', 'cid')
  await device(app, 'ann') // another device: not on these lists
  expect((await people(app, three)).map((person) => [person.username, person.active])).toEqual([
    ['ann', false],
    ['bea', false],
    ['cid', true],
  ])
  expect(await meOf(app, three)).toBe('cid')

  const before = await orm.em.fork().findOneOrFail(Session, { personId: ann, deviceId: { $ne: null } }, { orderBy: { createdAt: 'desc' } })
  const switched = await switchTo(app, three, ann).expect(200)
  expect(switched.body).toMatchObject({ id: ann, username: 'ann', hasPin: false })
  expect(cookieOf(switched).pair).toBeUndefined() // the device keeps its token
  expect(await meOf(app, three)).toBe('ann')
  expect((await people(app, three)).find((person) => person.active)?.username).toBe('ann')
  expect((await switchTo(app, three, ann).expect(200)).body.id).toBe(ann) // already active: fine
  await switchTo(app, three, bea).expect(200)
  expect(await meOf(app, three)).toBe('bea')
  expect(await meOf(app, d)).toBe('bea') // the other device is its own
  await switchTo(app, d, ann).expect(200)
  expect(await meOf(app, three)).toBe('bea')
  expect(before.id).toBeTruthy()
  expect(cid).toBeTruthy()
})

test('switching to someone not (or no longer) signed in on the device: 404 signed-out, what was of them there goes; no device: 401', async () => {
  const { orm, app, bea, cid } = await setUp()
  const d = await device(app, 'ann', 'bea', 'cid')
  const deviceId = (await orm.em.fork().findOneOrFail(Session, { personId: cid }, { orderBy: { createdAt: 'desc' } })).deviceId
  // bea's session ended (unused for longer than SESSION_DAYS), cid disabled: left out of the list.
  await orm.em.fork().nativeUpdate(Session, { personId: bea, deviceId }, { lastUsedAt: '2026-01-01T00:00:00.000Z' })
  await orm.em.fork().nativeUpdate(User, { id: cid }, { disabledAt: new Date().toISOString() })
  expect((await people(app, d)).map((person) => person.username)).toEqual(['ann'])
  for (const id of [bea, cid]) {
    expect((await switchTo(app, d, id).expect(404)).body).toEqual({
      error: "They aren't signed in on this device any more. Sign in again.",
      reason: 'signed-out',
    })
    expect(await orm.em.fork().count(Session, { personId: id, deviceId })).toBe(0)
  }
  const elsewhere = await createUser(orm.em.fork(), { username: 'dan', displayName: 'Dan', role: 'member' })
  await signedInCookie(orm, elsewhere) // signed in, but on another device
  await switchTo(app, d, elsewhere).expect(404)
  await switchTo(app, d, 'not-an-id').expect(404)
  expect((await switchTo(app, d, bea).set('Accept-Language', 'de').expect(404)).body.error).toBe(
    'Diese Person ist auf diesem Gerät nicht mehr angemeldet. Melde dich nochmal an.',
  )
  await switchTo(app, d, undefined).expect(400)
  await switchTo(app, d, 7).expect(400)
  await request(app).post('/api/auth/switch').send({ userId: bea }).expect(401, { error: 'Please sign in.' })
  await request(app).post('/api/auth/switch').send({ userId: null }).expect(401)
})

test('a PIN: none sent is asked for, not counted; a wrong one counted (tries left); the right one switches, the count back to 0; a new sign-in starts at 0', async () => {
  const { orm, app, ann, bea } = await setUp()
  const d = await device(app, 'bea', 'ann')
  await setPin(app, d, '4711').expect(204)
  const { switchPinHash } = await orm.em.fork().findOneOrFail(User, { id: ann })
  expect(switchPinHash).toMatch(/^scrypt\$1024\$8\$1\$/) // as a password is stored (at the tests' cost, server/testing/test-setup.ts)
  expect((await verifyPassword(switchPinHash, '4711')).ok).toBe(true)
  expect((await request(app).get('/api/me').set('Cookie', d).expect(200)).body.hasPin).toBe(true)
  await switchTo(app, d, bea).expect(200) // bea has none
  expect((await people(app, d)).map((person) => [person.username, person.hasPin])).toEqual([
    ['bea', false],
    ['ann', true],
  ])

  const failures = async () => (await orm.em.fork().findOneOrFail(Session, { personId: ann })).pinFailures
  let runs = scryptRuns()
  expect((await switchTo(app, d, ann).expect(403)).body).toEqual({ error: 'Enter the PIN.', reason: 'pin', triesLeft: 5 })
  expect((await switchTo(app, d, ann, '').expect(403)).body.triesLeft).toBe(5)
  expect(scryptRuns() - runs).toBe(0)
  expect(await failures()).toBe(0)
  runs = scryptRuns()
  expect((await switchTo(app, d, ann, '0000').expect(403)).body).toEqual({ error: 'Wrong PIN. 4 tries left.', reason: 'pin', triesLeft: 4 })
  expect((await switchTo(app, d, ann, 4711).expect(403)).body.triesLeft).toBe(3) // (a number is no PIN: a wrong one)
  expect((await switchTo(app, d, ann, '0000').set('Accept-Language', 'de').expect(403)).body.error).toBe('Falsche PIN. Noch 2 Versuche.')
  expect(scryptRuns() - runs).toBe(3)
  expect(await failures()).toBe(3)
  expect(await meOf(app, d)).toBe('bea')
  expect((await switchTo(app, d, ann, '4711').expect(200)).body.id).toBe(ann)
  expect(await failures()).toBe(0)
  expect(await meOf(app, d)).toBe('ann')

  await switchTo(app, d, bea).expect(200)
  expect((await switchTo(app, d, ann, '1111').expect(403)).body.triesLeft).toBe(4) // counted from 0 again
  expect((await switchTo(app, d, ann, '1111').expect(403)).body.error).toBe('Wrong PIN. 3 tries left.')
  // ann signs in with her password on this device again: a new session, the count at 0.
  await request(app).post('/api/auth/login').set('Cookie', d).send({ username: 'ann', password }).expect(200)
  expect(await failures()).toBe(0)
})

test('the fifth wrong PIN ends that session only (logged, without the PIN); with nobody else on the device the cookie goes', async () => {
  const { orm, app, ann, bea, logged } = await setUp()
  const d = await device(app, 'ann', 'bea')
  const elsewhere = await device(app, 'ann') // ann's session on another device stays
  await switchTo(app, d, ann).expect(200)
  await setPin(app, d, '135790').expect(204)
  await switchTo(app, d, bea).expect(200)
  for (const left of [4, 3, 2]) expect((await switchTo(app, d, ann, '000000').expect(403)).body.triesLeft).toBe(left)
  expect((await switchTo(app, d, ann, '000000').expect(403)).body).toEqual({ error: 'Wrong PIN. One try left.', reason: 'pin', triesLeft: 1 })
  const locked = await switchTo(app, d, ann, '000000').expect(403)
  expect(locked.body).toEqual({ error: 'Signed out on this device after 5 wrong PINs: sign in again.', reason: 'pin-locked' })
  expect(cookieOf(locked).pair).toBeUndefined() // bea is still signed in here
  expect((await people(app, d)).map((person) => person.username)).toEqual(['bea'])
  expect(await meOf(app, d)).toBe('bea')
  expect(await meOf(app, elsewhere)).toBe('ann')
  expect(logged.filter((line) => line.startsWith('Switch:'))).toEqual(['Switch: "ann" was signed out on a device after 5 wrong PINs.'])
  // The right PIN now: she isn't signed in here any more.
  await switchTo(app, d, ann, '135790').expect(404)

  // Alone on a device, locked: the fifth wrong PIN ends the last session, and the device and its cookie go.
  const alone = await device(app, 'ann')
  await switchTo(app, alone, null).expect(204)
  for (let i = 0; i < 4; i++) await switchTo(app, alone, ann, '999999').expect(403)
  const last = await switchTo(app, alone, ann, '999999').set('Accept-Language', 'de').expect(403)
  expect(last.body).toEqual({ error: 'Nach 5 falschen PINs auf diesem Gerät abgemeldet: Melde dich nochmal an.', reason: 'pin-locked' })
  expect(cookieOf(last).header).toBe('pn_device=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax')
  expect(await people(app, alone)).toEqual([])
  expect(await orm.em.fork().count(Device, {})).toBe(2) // d and elsewhere
})

test('six wrong PINs at once: at most five are checked (each counted before it is checked), and the session ends', async () => {
  const { orm, app, ann, bea } = await setUp()
  const d = await device(app, 'ann', 'bea')
  await switchTo(app, d, ann).expect(200)
  await setPin(app, d, '2468').expect(204)
  await switchTo(app, d, bea).expect(200)
  // The six read the count before any writes it (held between the read and the write until all six have read): so a
  // count that isn't compare-and-set would give each the same count, and check all six.
  let reads = 0
  let release!: () => void
  const allRead = new Promise<void>((resolve) => (release = resolve))
  setTimeout(release, 5000) // (never stuck, should fewer than six get there)
  vi.spyOn(countSeam, 'read').mockImplementation(async () => {
    if (++reads > 6) return
    if (reads === 6) release()
    await allRead
  })
  const before = scryptRuns()
  const answers = await Promise.all(Array.from({ length: 6 }, () => switchTo(app, d, ann, '1357')))
  expect(reads).toBeGreaterThan(6) // (five read again: their compare-and-set found the count changed)
  expect(scryptRuns() - before).toBeLessThanOrEqual(5)
  // Each answer: a wrong PIN with tries left, the fifth (once), a sixth counted while five were being checked (not
  // checked: wait), or one after her session ended.
  const reasons = answers.map((answer) => `${answer.status} ${answer.body.reason} ${answer.body.triesLeft ?? ''}`.trim())
  expect(reasons.filter((reason) => reason === '403 pin-locked')).toHaveLength(1)
  expect(
    reasons.every((reason) => /^(403 pin [0-4]|403 pin-locked|404 signed-out)$/.test(reason)),
    reasons.join(', '),
  ).toBe(true)
  // Never two tries with the same count: the wrong ones with tries left left each a different number.
  const left = reasons.filter((reason) => /^403 pin [1-4]$/.test(reason))
  expect(new Set(left).size, reasons.join(', ')).toBe(left.length)
  vi.restoreAllMocks()
  expect(await orm.em.fork().count(Session, { personId: ann })).toBe(0)
  expect(await meOf(app, d)).toBe('bea')
  // Two right ones at once (a double tap): both switch, the count back to 0.
  const e = await device(app, 'ann', 'bea')
  expect((await Promise.all([switchTo(app, e, ann, '2468'), switchTo(app, e, ann, '2468')])).map((answer) => answer.status)).toEqual([200, 200])
  expect(await meOf(app, e)).toBe('ann')
  expect((await orm.em.fork().findOneOrFail(Session, { personId: ann })).pinFailures).toBe(0)
})

test('tries sent while five are being checked are not checked (wait); the fifth checked decides', async () => {
  const { orm, app, ann, bea } = await setUp()
  const d = await device(app, 'ann', 'bea')
  await switchTo(app, d, ann).expect(200)
  await setPin(app, d, '2468').expect(204)
  await switchTo(app, d, bea).expect(200)
  // Five counted, none checked yet (as while five are on their way): the next is answered without a check.
  const session = await orm.em.fork().findOneOrFail(Session, { personId: ann })
  await orm.em.fork().nativeUpdate(Session, { id: session.id }, { pinFailures: 5 })
  const before = scryptRuns()
  expect((await switchTo(app, d, ann, '2468').expect(403)).body).toEqual({
    error: 'The PINs sent before are still being checked. Try again in a moment.',
    reason: 'pin',
    triesLeft: 0,
  })
  expect(scryptRuns() - before).toBe(0)
  expect(await meOf(app, d)).toBe('bea')
})

test('lock: nobody active (/api/me 401), the list still lists everyone; switching works from there, with the PIN', async () => {
  const { app, ann, bea } = await setUp()
  const d = await device(app, 'bea', 'ann')
  await setPin(app, d, '8642').expect(204)
  await switchTo(app, d, null).expect(204)
  await request(app).get('/api/me').set('Cookie', d).expect(401, { error: 'Please sign in.' })
  await request(app).put('/api/weights/2026-12-01').set('Cookie', d).send({ kg: 80 }).expect(401)
  expect((await people(app, d)).map((person) => [person.username, person.active])).toEqual([
    ['bea', false],
    ['ann', false],
  ])
  expect((await switchTo(app, d, ann).expect(403)).body.reason).toBe('pin')
  await switchTo(app, d, ann, '8642').expect(200)
  await switchTo(app, d, null).expect(204)
  await switchTo(app, d, bea).expect(200) // no PIN
  expect(await meOf(app, d)).toBe('bea')
})

test("after switching from ann to bea, a request with ann's header gets 401 person and writes nothing, into neither account", async () => {
  const { orm, app, ann, bea } = await setUp()
  const d = await device(app, 'bea', 'ann')
  await request(app).put('/api/weights/2026-12-01').set('Cookie', d).set('X-Pumpernickel-Person', ann).send({ kg: 70 }).expect(200)
  await switchTo(app, d, bea).expect(200)
  // ann's queue, sent late from a tab still showing her: refused, not written as bea.
  expect((await request(app).put('/api/weights/2026-12-02').set('Cookie', d).set('X-Pumpernickel-Person', ann).send({ kg: 71 }).expect(401)).body).toEqual({
    error: 'Someone else is signed in on this device now.',
    reason: 'person',
  })
  await request(app).get('/api/weight/2026-12-01').set('Cookie', d).set('X-Pumpernickel-Person', ann).expect(401)
  const weights = async (id: string) => (await userEm(orm, id).find(Weight, {}, { orderBy: { date: 'asc' } })).map((row) => [row.date, row.kg])
  expect(await weights(ann)).toEqual([['2026-12-01', 70]])
  expect(await weights(bea)).toEqual([])
  // With bea's header (or none), bea's.
  await request(app).put('/api/weights/2026-12-02').set('Cookie', d).set('X-Pumpernickel-Person', bea).send({ kg: 60 }).expect(200)
  expect(await weights(bea)).toEqual([['2026-12-02', 60]])
})

test('logout { userId }: someone else on the device signed out (no PIN asked), the active person stays; the last one takes the cookie', async () => {
  const { app, ann, bea, cid } = await setUp()
  const d = await device(app, 'ann', 'bea')
  await switchTo(app, d, ann).expect(200)
  await setPin(app, d, '1234').expect(204)
  await switchTo(app, d, bea).expect(200)
  const out = await request(app).post('/api/auth/logout').set('Cookie', d).send({ userId: ann }).expect(204)
  expect(cookieOf(out).pair).toBeUndefined()
  expect((await people(app, d)).map((person) => person.username)).toEqual(['bea'])
  expect(await meOf(app, d)).toBe('bea')
  await request(app).post('/api/auth/logout').set('Cookie', d).send({ userId: cid }).expect(204) // not on the device: nothing
  await request(app).post('/api/auth/logout').set('Cookie', d).send({ userId: 'nobody' }).expect(204)
  expect(await meOf(app, d)).toBe('bea')
  // The active person's own id: signing out as before; the cookie goes with the last one.
  const last = await request(app).post('/api/auth/logout').set('Cookie', d).send({ userId: bea.toUpperCase() }).expect(204)
  expect(cookieOf(last).header).toBe('pn_device=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; SameSite=Lax')
  // Locked, then the last person signed out from the list: the cookie goes too.
  const e = await device(app, 'cid')
  await switchTo(app, e, null).expect(204)
  const gone = await request(app).post('/api/auth/logout').set('Cookie', e).send({ userId: cid }).expect(204)
  expect(cookieOf(gone).pair).toBe('pn_device=')
  // A body without userId: the active person, as before.
  const f = await device(app, 'ann', 'cid')
  await request(app).post('/api/auth/logout').set('Cookie', f).set('X-Pumpernickel', '1').expect(204)
  expect((await people(app, f)).map((person) => [person.username, person.active])).toEqual([['ann', false]])
})

test("PIN routes: 4 to 6 ASCII digits (else 400, in the request's language), removed again; CSRF-checked as every change", async () => {
  const { orm, app, ann } = await setUp()
  const d = await device(app, 'ann')
  for (const pin of ['123', '1234567', '12a4', '١٢٣٤', ' 1234', 1234, null, undefined, ''])
    expect((await setPin(app, d, pin).expect(400)).body, String(pin)).toEqual({ error: 'A PIN is 4 to 6 digits.' })
  expect((await setPin(app, d, '12').set('Accept-Language', 'de').expect(400)).body.error).toBe('Eine PIN hat 4 bis 6 Ziffern.')
  expect((await orm.em.fork().findOneOrFail(User, { id: ann })).switchPinHash).toBeNull()
  for (const pin of ['0000', '123456']) await setPin(app, d, pin).expect(204)
  expect((await request(app).get('/api/me').set('Cookie', d).expect(200)).body.hasPin).toBe(true)
  await request(app).delete('/api/me/pin').set('Cookie', d).set('X-Pumpernickel', '1').expect(204)
  expect((await orm.em.fork().findOneOrFail(User, { id: ann })).switchPinHash).toBeNull()
  expect((await request(app).get('/api/me').set('Cookie', d).expect(200)).body.hasPin).toBe(false)
  // Not JSON and no X-Pumpernickel, or from another site: refused before anything is read.
  await request(app).put('/api/me/pin').set('Cookie', d).type('form').send('pin=1234').expect(403)
  await setPin(app, d, '1234').set('Origin', 'https://evil.example').expect(403)
  await request(app).post('/api/auth/switch').set('Cookie', d).type('form').send('userId=').expect(403)
  await switchTo(app, d, null).set('Origin', 'https://evil.example').expect(403)
  expect(await meOf(app, d)).toBe('ann')
  expect((await orm.em.fork().findOneOrFail(User, { id: ann })).switchPinHash).toBeNull()
})

test('the PIN is no way in: not a password at sign-in, re-authentication or deleting; not counted by waysIn or the admin check', async () => {
  const { orm, app, ann, bea, settings } = await setUp({ PUBLIC_URL: 'https://pn.example' })
  const pin = '246813'
  const d = await device(app, 'bea')
  await setPin(app, d, pin).expect(204)
  await request(app).post('/api/auth/login').send({ username: 'bea', password: pin }).expect(401)
  // Signed in 16 minutes ago: adding a passkey asks the password; the PIN isn't it.
  const old = await signedInCookie(orm, bea, new Date(Date.now() - 16 * 60_000))
  await request(app)
    .post('/api/auth/passkeys/start')
    .set('Cookie', old)
    .set('X-Pumpernickel-Person', bea)
    .send({ intent: 'add', password: pin })
    .expect(403, { error: 'The current password is wrong.' })
  await request(app).post('/api/auth/oidc/start').set('Cookie', old).send({ intent: 'link', password: pin }).expect(404) // (no OIDC here)
  await request(app).post('/api/me/delete').set('Cookie', d).send({ password: pin }).expect(403, { error: 'The current password is wrong.' })
  // Without a password (a passkey-only person, say), the PIN is no way in, and no admin could sign in with one.
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: null })
  expect(await removable(orm.em.fork(), settings, bea)).toBe(false)
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: null, switchPinHash: await hashPassword('1234') })
  expect(await adminCanSignIn(orm.em.fork(), settings)).toBe(false)
  expect((await request(app).get('/api/auth/config').expect(200)).body.setupPending).toBe(true)
})

test('the PIN never reaches a log line: setting it, wrong and right tries, the lockout, a refused change', async () => {
  const lines: string[] = []
  const keep = (...args: unknown[]) => void lines.push(args.map(String).join(' '))
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, method).mockImplementation(keep)
  const { app, ann, bea, logged } = await setUp()
  const pin = '918273'
  const d = await device(app, 'ann', 'bea')
  await switchTo(app, d, ann).expect(200)
  await setPin(app, d, pin).expect(204)
  await setPin(app, d, '91827x').expect(400)
  await switchTo(app, d, bea).expect(200)
  await switchTo(app, d, ann, pin).expect(200)
  await switchTo(app, d, bea).expect(200)
  await switchTo(app, d, ann, pin).set('Origin', 'https://evil.example').expect(403) // the CSRF guard logs it
  for (let i = 0; i < 5; i++) await switchTo(app, d, ann, `${pin.slice(0, 5)}0`)
  expect(logged.length).toBeGreaterThanOrEqual(2)
  for (const line of [...logged, ...lines]) {
    expect(line).not.toContain(pin)
    expect(line).not.toContain(pin.slice(0, 5))
  }
})

test("a switch into a session ends its freshness: what needs a recent sign-in (invite, reset link, a passkey, a linked login, a first password, the sign-in link's password) answers 403 then, with or without a PIN; a sign-in is fresh", async () => {
  const provider = await startFakeProvider('pumpernickel', 'client secret')
  try {
    const env = { PUBLIC_URL: 'https://pn.example', OIDC_ISSUER: provider.issuer, OIDC_CLIENT_ID: 'pumpernickel', OIDC_CLIENT_SECRET: 'client secret' }
    const { orm, app, ann, bea } = await setUp(env)
    const post = (cookie: string, path: string, body: object = {}) => request(app).post(path).set('Cookie', cookie).set('X-Pumpernickel-Person', ann).send(body)
    const reauth = { error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.', reason: 'reauth' }
    /** Everything that needs a recent sign-in, as Ann (no password: a passkey or a provider's login only). */
    const fresh = async (cookie: string) => {
      await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: null })
      const answers = [
        (await post(cookie, '/api/admin/invites', { role: 'admin' })).status,
        (await post(cookie, `/api/admin/users/${ann}/reset-link`)).status,
        (await post(cookie, '/api/auth/passkeys/start', { intent: 'add' })).status,
        (await post(cookie, '/api/auth/oidc/start', { intent: 'link' })).status,
        (await post(cookie, '/api/auth/password', { next: 'a first password 123' })).status,
      ]
      await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: stored })
      return answers
    }
    const refused = async (cookie: string) => {
      await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: null })
      for (const [path, body] of [
        ['/api/admin/invites', { role: 'admin' }],
        [`/api/admin/users/${ann}/reset-link`, {}],
        ['/api/auth/passkeys/start', { intent: 'add' }],
        ['/api/auth/oidc/start', { intent: 'link' }],
        ['/api/auth/password', { next: 'a first password 123' }],
      ] as const)
        await post(cookie, path, body).expect(403, reauth)
      // With a password: only the password proves it (the right one works).
      await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: stored })
      await post(cookie, '/api/admin/invites', { role: 'member' }).expect(403, { error: 'The current password is wrong.' })
      await post(cookie, '/api/admin/invites', { role: 'member', password }).expect(201)
    }

    // Ann signs in, then "Add person": Bea signs in next to her, and switches to Ann (no PIN) a minute later.
    const tablet = await device(app, 'ann', 'bea')
    expect((await switchTo(app, tablet, ann).expect(200)).body.username).toBe('ann')
    await refused(tablet)
    // With a PIN, typed by whoever saw it: the same.
    await setPin(app, tablet, '2468').set('X-Pumpernickel-Person', ann).expect(204)
    await switchTo(app, tablet, bea).expect(200)
    await switchTo(app, tablet, ann, '2468').expect(200)
    await refused(tablet)
    // Signing in again (here with the password) makes a new session: fresh.
    const again = cookieOf(await request(app).post('/api/auth/login').set('Cookie', tablet).send({ username: 'ann', password }).expect(200)).pair!
    expect(await fresh(again)).toEqual([201, 200, 200, 200, 200])

    // A sign-in, the last on the device, is fresh: nobody switched into it.
    expect(await fresh(await device(app, 'bea', 'ann'))).toEqual([201, 200, 200, 200, 200])

    // The sign-in link's password without the current one: not after a switch into it.
    const token = await createLink(orm.em.fork(), 'login', ann)
    const linked = cookieOf(
      await request(app)
        .post('/api/auth/link')
        .set('Cookie', await device(app, 'bea'))
        .send({ token })
        .expect(200),
    ).pair!
    await switchTo(app, linked, bea).expect(200)
    await switchTo(app, linked, ann, '2468').expect(200)
    await post(linked, '/api/auth/password', { next: 'a new password 1234' }).expect(403, { error: 'The current password is wrong.' })
    const token2 = await createLink(orm.em.fork(), 'login', ann)
    const linked2 = cookieOf(await request(app).post('/api/auth/link').send({ token: token2 }).expect(200)).pair!
    await post(linked2, '/api/auth/password', { next: 'a new password 1234' }).expect(200)
  } finally {
    provider.close()
  }
})

test('AUTH=header and AUTH=none: the device, switch and PIN routes answer as the other routes of signing in (404); hasPin false', async () => {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { switchPinHash: await hashPassword('1234') })
  const none = appWithoutLogin(orm)
  await request(none).get('/api/auth/device').expect(404)
  await request(none).post('/api/auth/switch').send({ userId: null }).expect(404)
  await request(none).put('/api/me/pin').send({ pin: '1234' }).expect(404)
  await request(none).delete('/api/me/pin').set('X-Pumpernickel', '1').expect(404)
  expect((await request(none).get('/api/me').expect(200)).body.hasPin).toBe(false)

  const proxy = { AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann@example.com' }
  const header = createApp(orm, {}, { auth: authSettings(proxy), rateLimit: { scale: 0 }, log: () => {} })
  const as = (path: string, method: 'get' | 'post' | 'put' | 'delete' = 'get') =>
    request(header)[method](path).set('Remote-User', 'ann@example.com').set('X-Pumpernickel', '1')
  for (const [path, method] of [
    ['/api/auth/device', 'get'],
    ['/api/auth/switch', 'post'],
    ['/api/me/pin', 'put'],
    ['/api/me/pin', 'delete'],
  ] as const)
    expect((await as(path, method).send({ userId: null, pin: '1234' }).expect(404)).body.reason, path).toBe('proxy')
  expect((await as('/api/me').expect(200)).body.hasPin).toBe(false)
})
