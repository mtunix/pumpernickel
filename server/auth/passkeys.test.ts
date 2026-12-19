// Passkeys (passkeys.ts), against a software authenticator (fake-authenticator.ts): adding one (user verification,
// origin, RP ID, a recent sign-in or the password, the person still the one at the finish, a credential once, at most
// 20), the flow cookie (signed for passkeys, one intent, 5 minutes, once), signing in with one (discoverable, the user
// handle, the signature, the counter, a disabled account), an invite, the setup and a reset link completed with one,
// the list, renaming, removing (never the last way in), passkeys made for another address, and PASSKEYS=false.
import type { Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import type { Orm } from '../platform/orm.ts'
import { getInstanceSetting } from '../settings/settings.ts'
import { longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { fakeAuthenticator, type FakeAuthenticator, type Knobs } from './fake-authenticator.ts'
import { createInvite, createLink } from './links.ts'
import { hashPassword } from './passwords.ts'
import { maxPasskeys, removable } from './ways-in.ts'
import { instanceKey, sealed } from './sealed.ts'
import { authSettings } from './settings.ts'
import { adminCanSignIn } from './setup.ts'
import { Invite, Passkey, Session } from './entities.ts'

vi.setConfig({ testTimeout: longTest(30_000) }) // (passwords hashed, several ceremonies a test: slow on PGlite)

afterEach(() => {
  vi.useRealTimers()
})

const origin = 'https://pn.example'
const annPassword = 'ann has a long password'

/** The admin ann (with a password), the member bea (none); the app with passkeys at origin (env over that), and its log. */
async function setUp(env: Record<string, string> = {}, options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: await hashPassword(annPassword) })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const logged: string[] = []
  const settings = authSettings({ PUBLIC_URL: origin, ...env })
  const app = createApp(orm, {}, { auth: settings, rateLimit: { scale: 0 }, log: (line) => logged.push(line), ...options })
  return { orm, app, ann, bea, logged, settings }
}

/** The value of the cookie name a response sets ('' when it deletes it), as name=value; and its whole Set-Cookie. */
function cookie(response: request.Response, name: string) {
  const header = ([] as string[]).concat(response.headers['set-cookie'] ?? []).find((value) => value.startsWith(`${name}=`))
  return { pair: header?.split(';')[0] ?? '', header: header ?? '' }
}

const join = (...cookies: (string | undefined)[]) => cookies.filter(Boolean).join('; ')

/** The person using the app on the device of cookie (GET /api/me), whose page sends X-Pumpernickel-Person: their id. */
async function pageOf(app: Express, device?: string) {
  const me = device ? await request(app).get('/api/me').set('Cookie', device) : undefined
  return me?.status === 200 ? { 'X-Pumpernickel-Person': me.body.id as string } : {}
}

/** POST start with body (as the device of cookie, and its person's page): the answer, and the flow's cookie. */
async function start(app: Express, body: object, device?: string) {
  const call = request(app)
    .post('/api/auth/passkeys/start')
    .set(await pageOf(app, device))
  const answer = await (device ? call.set('Cookie', device) : call).send(body)
  return { answer, options: answer.body.options, flow: cookie(answer, 'pn_passkey').pair }
}

/**
 * POST finish with the authenticator's response, the flow's cookie (and the device's, and its person's page). The
 * answer, with expect(status, body?) as supertest's.
 */
function finish(app: Express, response: unknown, flow: string, device?: string, name?: string) {
  const sending = (async () => {
    const call = request(app)
      .post('/api/auth/passkeys/finish')
      .set(await pageOf(app, device))
    const sent = join(flow, device)
    return (sent ? call.set('Cookie', sent) : call).send({ response, ...(name !== undefined && { name }) })
  })()
  const expectAnswer = async (status: number, body?: unknown) => {
    const answer = await sending
    expect(answer.status, JSON.stringify(answer.body)).toBe(status)
    if (body !== undefined) expect(answer.body).toEqual(body)
    return answer
  }
  return Object.assign(sending, { expect: expectAnswer })
}

/** A whole ceremony: start with body, the authenticator answers (create or get, by the intent), finish. */
async function ceremony(
  app: Express,
  authenticator: FakeAuthenticator,
  body: { intent: string; [field: string]: unknown },
  device?: string,
  knobs?: Knobs,
  name?: string,
) {
  const begun = await start(app, body, device)
  expect(begun.answer.status, JSON.stringify(begun.answer.body)).toBe(200)
  const response = body.intent === 'signin' ? authenticator.get(begun.options, knobs) : authenticator.create(begun.options, knobs)
  return finish(app, response, begun.flow, device, name)
}

const handleOf = (id: string) => Buffer.from(id).toString('base64url')
const count = (orm: Orm) => orm.em.fork().count(Passkey, {})
/** How many passkeys a person has, as their own list shows it (GET /api/auth/passkeys, signed in as them). */
const passkeysOf = async (orm: Orm, app: Express, person: string) =>
  (
    await request(app)
      .get('/api/auth/passkeys')
      .set('Cookie', await signedInCookie(orm, person))
      .expect(200)
  ).body.length

/** A passkey row of personId stored directly (for counts and lists): name, RP ID. */
async function storedPasskey(orm: Orm, personId: string, name = 'Stored', rpId = 'pn.example') {
  const id = crypto.randomUUID()
  await orm.em.fork().insert(Passkey, {
    id,
    credentialId: `cred-${id}`,
    personId,
    rpId,
    publicKey: 'pk',
    counter: 0,
    deviceType: 'singleDevice',
    backedUp: false,
    name,
    createdAt: new Date().toISOString(),
  })
  return id
}

test("adding a passkey: the options (RP, the person's id as user handle, user verification, discoverable, no attestation); the flow in a signed cookie of 5 minutes, SameSite=Strict; the passkey listed", async () => {
  const { orm, app, bea, logged } = await setUp()
  const device = await signedInCookie(orm, bea)
  const authenticator = fakeAuthenticator(origin)
  const begun = await start(app, { intent: 'add' }, device)
  expect(begun.answer.status).toBe(200)
  expect(begun.options).toMatchObject({
    rp: { name: 'Pumpernickel', id: 'pn.example' },
    user: { id: handleOf(bea), name: 'bea', displayName: 'Bea' },
    attestation: 'none',
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
    excludeCredentials: [],
    timeout: 300000,
  })
  expect(begun.options.authenticatorSelection.authenticatorAttachment).toBeUndefined() // the device's own or a security key
  expect(begun.options.pubKeyCredParams.map((param: { alg: number }) => param.alg)).toEqual([-7, -8, -257])
  expect(begun.options.challenge).toMatch(/^[\w-]{43}$/)
  expect(cookie(begun.answer, 'pn_passkey').header).toMatch(/^pn_passkey=[\w-]{100,}; Path=\/api\/auth\/passkeys; Max-Age=300; HttpOnly; SameSite=Strict$/)
  const done = await finish(app, authenticator.create(begun.options), begun.flow, device, '  Pixel 9  ')
  expect(done.status, JSON.stringify(done.body)).toBe(201)
  expect(cookie(done, 'pn_passkey').header).toMatch(/^pn_passkey=; Path=\/api\/auth\/passkeys; Max-Age=0;/)
  // (Her only way in, no password: not removable, as the list says.)
  expect(done.body).toEqual({ id: expect.any(String), name: 'Pixel 9', createdAt: expect.any(String), lastUsedAt: null, backedUp: false, removable: false })
  const row = await orm.em.fork().findOneOrFail(Passkey, { personId: bea })
  expect(row).toMatchObject({
    credentialId: authenticator.credentials[0].id,
    rpId: 'pn.example',
    counter: 0,
    deviceType: 'singleDevice',
    backedUp: false,
    transports: '["internal","hybrid"]',
  })
  expect(logged).toEqual(['Passkey: "bea" added a passkey.'])
  // Her only way in now (no password): listed as not removable; the next add excludes it, with its transports.
  expect((await request(app).get('/api/auth/passkeys').set('Cookie', device).expect(200)).body).toEqual([done.body])
  const next = await start(app, { intent: 'add' }, device)
  expect(next.options.excludeCredentials).toEqual([{ id: authenticator.credentials[0].id, type: 'public-key', transports: ['internal', 'hybrid'] }])
  // Synced (backed up), no name given: "Passkey".
  const synced = await finish(app, fakeAuthenticator(origin).create(next.options, { backedUp: true }), next.flow, device)
  expect(synced.body).toMatchObject({ name: 'Passkey', backedUp: true, removable: true }) // (two now: either can go)
  expect(await orm.em.fork().findOneOrFail(Passkey, { id: synced.body.id })).toMatchObject({ deviceType: 'multiDevice', backedUp: true })
  // The key that signs the flows is the instance's, made once; never in an export, never in the log.
  const key = await getInstanceSetting<string>(orm.em.fork(), 'passkey_flow_key')
  expect(key).toMatch(/^[\w-]{43}$/)
  expect(key).not.toBe(await getInstanceSetting<string>(orm.em.fork(), 'oidc_state_key'))
  expect((await request(app).get('/api/export.json').set('Cookie', device).expect(200)).text).not.toContain(key!)
  expect(logged.join('\n')).not.toContain(key!)
})

test('a new passkey is refused without user verification, from another origin, for another RP ID, as another ceremony; nothing written', async () => {
  const { orm, app, bea, logged } = await setUp()
  const device = await signedInCookie(orm, bea)
  const authenticator = fakeAuthenticator(origin)
  for (const knobs of [
    { uv: false },
    { origin: 'https://evil.example' },
    { origin: 'http://pn.example' },
    { rpId: 'evil.example' },
    { type: 'webauthn.get' },
  ] as Knobs[]) {
    const answer = await ceremony(app, authenticator, { intent: 'add' }, device, knobs)
    expect(answer.status, JSON.stringify(knobs)).toBe(400)
    expect(answer.body).toEqual({ error: "The passkey couldn't be checked. Try again.", reason: 'failed' })
  }
  expect(logged).toEqual(
    ['no user verification', 'another origin', 'another origin', 'another RP ID', 'another ceremony'].map(
      (why) => `Passkey: a new passkey was refused (add): ${why}.`,
    ),
  )
  expect(await count(orm)).toBe(0)
})

test("the log hears why a passkey was refused in words of its own: never the library's text (the challenge, an origin or a type the browser sent, new lines)", async () => {
  const { orm, app, bea, logged } = await setUp()
  const device = await signedInCookie(orm, bea)
  const authenticator = fakeAuthenticator(origin)
  const forged = 'https://evil.example\nPasskey: "ann" added a passkey.'
  const challenges: string[] = []
  for (const knobs of [{ origin: forged }, { type: 'webauthn.create\nPasskey: "ann" added a passkey.' }] as Knobs[]) {
    const begun = await start(app, { intent: 'add' }, device)
    challenges.push(begun.options.challenge)
    await finish(app, authenticator.create(begun.options, knobs), begun.flow, device).expect(400)
  }
  expect((await ceremony(app, authenticator, { intent: 'add' }, device)).status).toBe(201)
  const signin = await start(app, { intent: 'signin' })
  challenges.push(signin.options.challenge)
  await finish(app, authenticator.get(signin.options, { origin: forged }), signin.flow).expect(401)
  // An answer to another flow's challenge (the library's text names both).
  const other = await start(app, { intent: 'signin' })
  const mine = await start(app, { intent: 'signin' })
  challenges.push(other.options.challenge, mine.options.challenge)
  await finish(app, authenticator.get(other.options), mine.flow).expect(401)
  expect(logged.filter((line) => line.includes('\n'))).toEqual([])
  for (const challenge of challenges) expect(logged.join(' ')).not.toContain(challenge)
  expect(logged).toEqual([
    'Passkey: a new passkey was refused (add): another origin.',
    'Passkey: a new passkey was refused (add): another ceremony.',
    'Passkey: "bea" added a passkey.',
    'Passkey: a sign-in of "bea" was refused: another origin.',
    'Passkey: a sign-in of "bea" was refused: not the flow\'s challenge.',
  ])
})

test("the flow: a missing, changed, ended, replayed one, another flow's, one signed for OIDC: refused, nothing written", async () => {
  const { orm, app, bea, logged } = await setUp()
  const device = await signedInCookie(orm, bea)
  const authenticator = fakeAuthenticator(origin)
  const refused = { error: 'That took too long, or was sent twice. Try again.', reason: 'flow' }
  // Missing.
  const begun = await start(app, { intent: 'add' }, device)
  const response = authenticator.create(begun.options)
  await finish(app, response, '', device).expect(400, refused)
  // Changed: one character of the payload.
  const value = begun.flow.slice('pn_passkey='.length)
  const changed = `pn_passkey=${value[0] === 'A' ? 'B' : 'A'}${value.slice(1)}`
  await finish(app, response, changed, device).expect(400, refused)
  // A value signed for an OIDC flow, with the passkeys' key or with the OIDC one, never opens as a passkey's.
  const em = orm.em.fork()
  const flow = { intent: 'add', challenge: begun.options.challenge, userId: bea, expires: Date.now() + 60_000 }
  for (const key of [await instanceKey(em, 'passkey_flow_key'), await instanceKey(em, 'oidc_state_key')])
    await finish(app, response, `pn_passkey=${sealed(key, 'oidc', flow)}`, device).expect(400, refused)
  // Another flow's cookie (another challenge): the answer doesn't sign the cookie's challenge.
  const other = await start(app, { intent: 'add' }, device)
  await finish(app, response, other.flow, device).expect(400, { error: "The passkey couldn't be checked. Try again.", reason: 'failed' })
  // Another intent's: a sign-in's flow with a new passkey's answer: no such passkey to sign in with.
  const signin = await start(app, { intent: 'signin' })
  await finish(app, response, signin.flow, device).expect(401)
  expect(await count(orm)).toBe(0)
  // Replayed: the first finish works, the same again is refused.
  expect((await finish(app, response, begun.flow, device)).status).toBe(201)
  await finish(app, response, begun.flow, device).expect(400, refused)
  expect(await count(orm)).toBe(1)
  // Ended: 5 minutes after the start.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  const late = await start(app, { intent: 'add' }, device)
  vi.setSystemTime(Date.now() + 5 * 60_000 + 1)
  await finish(app, fakeAuthenticator(origin).create(late.options), late.flow, device).expect(400, refused)
  expect(await count(orm)).toBe(1)
  expect(logged.filter((line) => line.includes('without its flow'))).toHaveLength(6)
})

test('adding needs a session, a sign-in within 15 minutes or the password; the same person and session at the finish', async () => {
  const { orm, app, ann, bea } = await setUp()
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'add' }).expect(401, { error: 'Please sign in.' })
  // A CSRF-checked JSON request, as every change.
  await request(app).post('/api/auth/passkeys/start').type('form').send('intent=signin').expect(403)
  // Signed in 16 minutes ago, no password: sign in again first.
  const old = new Date(Date.now() - 16 * 60_000)
  const beas = await signedInCookie(orm, bea, old)
  await request(app).post('/api/auth/passkeys/start').set('Cookie', beas).set('X-Pumpernickel-Person', bea).send({ intent: 'add' }).expect(403, {
    error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.',
    reason: 'reauth',
  })
  // Ann has a password: it is asked then (a wrong one, or none, refused), and the right one does it.
  const anns = await signedInCookie(orm, ann, old)
  for (const password of [undefined, 'not her password'])
    await request(app)
      .post('/api/auth/passkeys/start')
      .set('Cookie', anns)
      .set('X-Pumpernickel-Person', ann)
      .send({ intent: 'add', password })
      .expect(403, { error: 'The current password is wrong.' })
  const authenticator = fakeAuthenticator(origin)
  expect((await ceremony(app, authenticator, { intent: 'add', password: annPassword }, anns)).status).toBe(201)
  // Within 15 minutes of signing in, the password isn't needed (the server ignores one sent).
  const fresh = await signedInCookie(orm, bea)
  expect((await ceremony(app, authenticator, { intent: 'add', password: 'anything' }, fresh)).status).toBe(201)

  // Someone else signed in on the device between the start and the finish: refused.
  const cid = await createUser(orm.em.fork(), {
    username: 'cid',
    displayName: 'Cid',
    role: 'member',
    passwordHash: await hashPassword('cid has a long password'),
  })
  const device = await signedInCookie(orm, bea)
  const begun = await start(app, { intent: 'add' }, device)
  const cids = cookie(
    await request(app).post('/api/auth/login').set('Cookie', device).send({ username: 'cid', password: 'cid has a long password' }).expect(200),
    'pn_device',
  ).pair
  const signedOut = { error: 'Someone else is signed in on this device now (or nobody): the passkey was not added.', reason: 'signed-out' }
  await finish(app, authenticator.create(begun.options), begun.flow, cids).expect(401, signedOut)
  expect([await passkeysOf(orm, app, bea), await passkeysOf(orm, app, cid)]).toEqual([1, 0])
  // Signed out meanwhile: refused too; and the same person signed in again (a new session): refused.
  const again = await signedInCookie(orm, bea)
  const second = await start(app, { intent: 'add' }, again)
  await request(app).post('/api/auth/logout').set('Cookie', again).set('X-Pumpernickel', '1').expect(204)
  await finish(app, authenticator.create(second.options), second.flow, again).expect(401, signedOut)
  const third = await start(app, { intent: 'add' }, fresh)
  const renewed = cookie(
    await request(app).post('/api/auth/login').set('Cookie', fresh).send({ username: 'ann', password: annPassword }).expect(200),
    'pn_device',
  ).pair
  await request(app).post('/api/auth/login').set('Cookie', renewed).send({ username: 'cid', password: 'cid has a long password' }).expect(200)
  expect(await orm.em.fork().count(Session, { personId: bea })).toBeGreaterThan(0)
  await finish(app, authenticator.create(third.options), third.flow, renewed).expect(401, signedOut)
  expect(await passkeysOf(orm, app, bea)).toBe(1)
})

test('a page of someone else (X-Pumpernickel-Person: another person than the one using the app, or nobody) adds no passkey: 401 person at the start and at the finish', async () => {
  const { orm, app, ann, bea } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  const beas = await signedInCookie(orm, bea)
  const otherPerson = { error: 'Someone else is signed in on this device now.', reason: 'person' }
  await request(app).post('/api/auth/passkeys/start').set('Cookie', beas).set('X-Pumpernickel-Person', ann).send({ intent: 'add' }).expect(401, otherPerson)
  // Begun by Bea's page, finished by a page of Ann's (the flow's cookie is the browser's): refused, nothing written.
  const call = request(app).post('/api/auth/passkeys/start').set('Cookie', beas).set('X-Pumpernickel-Person', bea)
  const begun = await call.send({ intent: 'add' }).expect(200)
  const flow = cookie(begun, 'pn_passkey').pair
  await request(app)
    .post('/api/auth/passkeys/finish')
    .set('Cookie', join(flow, beas))
    .set('X-Pumpernickel-Person', ann)
    .send({ response: authenticator.create(begun.body.options) })
    .expect(401, otherPerson)
  expect(await count(orm)).toBe(0)
  // A page that names nobody (an old version of the app, a script): the same, at the start and at the finish.
  await request(app).post('/api/auth/passkeys/start').set('Cookie', beas).send({ intent: 'add' }).expect(401, otherPerson)
  const named = await request(app).post('/api/auth/passkeys/start').set('Cookie', beas).set('X-Pumpernickel-Person', bea).send({ intent: 'add' }).expect(200)
  await request(app)
    .post('/api/auth/passkeys/finish')
    .set('Cookie', join(cookie(named, 'pn_passkey').pair, beas))
    .send({ response: authenticator.create(named.body.options) })
    .expect(401, otherPerson)
  expect(await count(orm)).toBe(0)
  // Bea's own page: added.
  const again = await request(app).post('/api/auth/passkeys/start').set('Cookie', beas).set('X-Pumpernickel-Person', bea).send({ intent: 'add' }).expect(200)
  await request(app)
    .post('/api/auth/passkeys/finish')
    .set('Cookie', join(cookie(again, 'pn_passkey').pair, beas))
    .set('X-Pumpernickel-Person', bea)
    .send({ response: authenticator.create(again.body.options) })
    .expect(201)
  expect(await passkeysOf(orm, app, bea)).toBe(1)
})

test("a credential is one person's (409, race-safe by the unique index); at most 20 a person", async () => {
  const { orm, app, ann, bea } = await setUp()
  const anns = await signedInCookie(orm, ann)
  const beas = await signedInCookie(orm, bea)
  const authenticator = fakeAuthenticator(origin)
  expect((await ceremony(app, authenticator, { intent: 'add' }, anns)).status).toBe(201)
  const taken = await ceremony(app, authenticator, { intent: 'add' }, beas, { credentialId: authenticator.credentials[0].id })
  expect([taken.status, taken.body]).toEqual([409, { error: 'This passkey is added already.', reason: 'taken' }])
  expect(await passkeysOf(orm, app, bea)).toBe(0)
  // 20: no 21st, at the start; and at the finish, when the 20th came meanwhile.
  for (let n = 0; n < maxPasskeys - 1; n++) await storedPasskey(orm, bea, `Key ${n}`)
  const begun = await start(app, { intent: 'add' }, beas)
  expect(begun.answer.status).toBe(200)
  await storedPasskey(orm, bea, 'Meanwhile')
  await finish(app, authenticator.create(begun.options), begun.flow, beas).expect(409, {
    error: 'You have 20 passkeys already: remove one first.',
    reason: 'too-many',
  })
  await request(app)
    .post('/api/auth/passkeys/start')
    .set('Cookie', beas)
    .set('X-Pumpernickel-Person', bea)
    .send({ intent: 'add' })
    .expect(409, { error: 'You have 20 passkeys already: remove one first.', reason: 'too-many' })
  expect(await passkeysOf(orm, app, bea)).toBe(maxPasskeys)
})

test("signing in with a passkey: discoverable, the passkey's person (method passkey, a new device token), others on the device kept", async () => {
  const { orm, app, ann, bea } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  await ceremony(app, authenticator, { intent: 'add' }, await signedInCookie(orm, bea))
  const begun = await start(app, { intent: 'signin' })
  expect(begun.options).toMatchObject({ rpId: 'pn.example', userVerification: 'required', timeout: 300000 })
  expect(begun.options.allowCredentials ?? []).toEqual([]) // (no username asked: the authenticator offers its own)
  expect(cookie(begun.answer, 'pn_passkey').header).toMatch(/; Path=\/api\/auth\/passkeys; Max-Age=300; HttpOnly; SameSite=Strict$/)
  // Ann is signed in on this device; Bea signs in with her passkey next to her.
  const anns = await signedInCookie(orm, ann)
  const done = await finish(app, authenticator.get(begun.options), begun.flow, anns)
  expect(done.status, JSON.stringify(done.body)).toBe(200)
  expect(done.body).toMatchObject({ id: bea, username: 'bea', hasPassword: false, hasPin: false, methods: ['password', 'passkey'] })
  const device = cookie(done, 'pn_device').pair
  expect(device).not.toBe(anns) // a new token, as every sign-in
  expect((await request(app).get('/api/me').set('Cookie', device).expect(200)).body.id).toBe(bea)
  expect((await request(app).get('/api/auth/sessions').set('Cookie', device).expect(200)).body[0].method).toBe('passkey')
  const signedInHere = await orm.em.fork().findOneOrFail(Session, { personId: bea, method: 'passkey' })
  expect((await orm.em.fork().find(Session, { deviceId: signedInHere.deviceId })).map((session) => session.personId).sort()).toEqual([ann, bea].sort()) // (one device, both)
  const row = await orm.em.fork().findOneOrFail(Passkey, { personId: bea })
  expect(row.counter).toBe(1)
  expect(row.lastUsedAt).toEqual(expect.any(String))
  // Without a user handle (some authenticators send none) it is found by its id alike.
  expect((await ceremony(app, authenticator, { intent: 'signin' }, undefined, { userHandle: null })).status).toBe(200)
})

test("signing in is refused: an unknown passkey, a wrong signature, no user verification, another origin or RP ID, another person's user handle, a counter that went back", async () => {
  const { orm, app, ann, bea, logged } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  await ceremony(app, authenticator, { intent: 'add' }, await signedInCookie(orm, bea), { counter: 5 })
  const unknown = await ceremony(app, fakeAuthenticator(origin), { intent: 'signin' }, undefined, undefined).catch((error) => error)
  expect(unknown).toBeInstanceOf(Error) // (that authenticator has none for this site)
  const stranger = fakeAuthenticator(origin)
  stranger.create({ challenge: 'x', rp: { id: 'pn.example', name: 'x' }, user: { id: handleOf(ann), name: 'ann', displayName: 'Ann' }, pubKeyCredParams: [] })
  const notKnown = await ceremony(app, stranger, { intent: 'signin' })
  expect([notKnown.status, notKnown.body]).toEqual([
    401,
    { error: "This passkey isn't known here. Sign in another way, then add it in More → Account.", reason: 'unknown' },
  ])
  const failed = { error: "The passkey couldn't be checked. Try again.", reason: 'failed' }
  for (const knobs of [
    { foreignKey: true },
    { uv: false },
    { origin: 'https://evil.example' },
    { rpId: 'evil.example' },
    { userHandle: handleOf(ann) },
    { userHandle: 'not base64url!' },
    { counter: 3 },
    { counter: 5 },
  ] as Knobs[]) {
    const answer = await ceremony(app, authenticator, { intent: 'signin' }, undefined, knobs)
    expect([answer.status, answer.body], JSON.stringify(knobs)).toEqual([401, failed])
    expect(cookie(answer, 'pn_device').pair, JSON.stringify(knobs)).toBe('')
  }
  expect(logged.filter((line) => line.includes('(a cloned passkey, maybe)'))).toHaveLength(2) // 3 and 5: not above 5
  expect(logged).toContain("Passkey: a sign-in was refused: its user handle is not the passkey's person's.")
  expect(await orm.em.fork().count(Session, {})).toBe(1) // (only the one that added it)
  expect((await orm.em.fork().findOneOrFail(Passkey, { personId: bea })).counter).toBe(5)
  // The counter going up: fine.
  expect((await ceremony(app, authenticator, { intent: 'signin' }, undefined, { counter: 9 })).status).toBe(200)
  expect((await orm.em.fork().findOneOrFail(Passkey, { personId: bea })).counter).toBe(9)
})

test('an answer not signed by the passkey is a wrong signature, whatever its counter: never logged as a cloned passkey', async () => {
  const { orm, app, bea, logged } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  await ceremony(app, authenticator, { intent: 'add' }, await signedInCookie(orm, bea), { counter: 5 })
  for (const counter of [0, 3, 5]) expect((await ceremony(app, authenticator, { intent: 'signin' }, undefined, { foreignKey: true, counter })).status).toBe(401)
  expect(logged.filter((line) => line.includes('cloned'))).toEqual([])
  expect(logged.slice(1)).toEqual(Array(3).fill('Passkey: a sign-in was refused: the signature is wrong.'))
  // Signed by it, with a counter that didn't go up: that is a copy of it.
  expect((await ceremony(app, authenticator, { intent: 'signin' }, undefined, { counter: 5 })).status).toBe(401)
  expect(logged.at(-1)).toBe('Passkey: a sign-in of "bea" was refused: the passkey\'s counter did not go up (a cloned passkey, maybe).')
  expect((await orm.em.fork().findOneOrFail(Passkey, { personId: bea })).counter).toBe(5)
})

test('synced passkeys (counter 0 always) sign in again and again; a counter of 2^32 - 1 is kept', async () => {
  const { orm, app, bea } = await setUp()
  const synced = fakeAuthenticator(origin)
  await ceremony(app, synced, { intent: 'add' }, await signedInCookie(orm, bea), { step: 0, backedUp: true })
  for (let n = 0; n < 3; n++) expect((await ceremony(app, synced, { intent: 'signin' })).status).toBe(200)
  expect((await orm.em.fork().findOneOrFail(Passkey, { personId: bea })).counter).toBe(0)
  const high = fakeAuthenticator(origin)
  await ceremony(app, high, { intent: 'add' }, await signedInCookie(orm, bea), { counter: 4294967290, step: 5 })
  expect((await ceremony(app, high, { intent: 'signin' })).status).toBe(200)
  expect((await orm.em.fork().findOneOrFail(Passkey, { credentialId: high.credentials[0].id })).counter).toBe(4294967295)
})

test('a disabled or deleted account: 403 with the reason after the passkey checked out, nothing else', async () => {
  const { orm, app, bea } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  await ceremony(app, authenticator, { intent: 'add' }, await signedInCookie(orm, bea))
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: new Date().toISOString() })
  const disabled = await ceremony(app, authenticator, { intent: 'signin' })
  expect([disabled.status, disabled.body]).toEqual([403, { error: 'This account is disabled. Ask your admin.', reason: 'disabled' }])
  await orm.em.fork().nativeUpdate(User, { id: bea }, { deleteAfter: new Date(Date.now() + 86_400_000).toISOString() })
  const deleted = await ceremony(app, authenticator, { intent: 'signin' })
  expect([deleted.status, deleted.body.reason]).toEqual([403, 'deleted'])
  expect(cookie(deleted, 'pn_device').pair).toBe('')
  // The purge removes the person: their passkeys go with them (ON DELETE CASCADE).
  await orm.em.fork().nativeDelete(User, { id: bea })
  expect(await count(orm)).toBe(0)
})

test('an invite completed with a passkey: the fields checked before the invite is used; the account with its role, its own start; once', async () => {
  const { orm, app, ann, logged } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  const invite = await createInvite(orm.em.fork(), { role: 'admin', note: null, createdBy: ann })
  // Checked at the start: a bad username, a taken one, no display name (the invite not used).
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'invite', token: invite.token, username: 'two words', displayName: 'Cid' }).expect(400)
  await request(app)
    .post('/api/auth/passkeys/start')
    .send({ intent: 'invite', token: invite.token, username: 'Bea', displayName: 'Cid' })
    .expect(400, { error: 'This username is taken already. Pick another one.' })
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'invite', token: invite.token, username: 'cid', displayName: ' ' }).expect(400)
  await request(app)
    .post('/api/auth/passkeys/start')
    .send({ intent: 'invite', token: 'x'.repeat(43), username: 'cid', displayName: 'Cid' })
    .expect(404)
  expect((await orm.em.fork().findOneOrFail(Invite, { kind: 'invite' })).usedAt).toBeNull()
  const begun = await start(app, { intent: 'invite', token: invite.token, username: ' Cid ', displayName: ' Cid C. ' })
  expect(begun.options.user).toEqual({ id: expect.any(String), name: 'cid', displayName: 'Cid C.' })
  const done = await finish(app, authenticator.create(begun.options), begun.flow, undefined, 'Phone')
  expect(done.status, JSON.stringify(done.body)).toBe(200)
  expect(done.body).toMatchObject({ username: 'cid', displayName: 'Cid C.', role: 'admin', first: false, hasPassword: false })
  // The person's id is the user handle the passkey was made with.
  expect(handleOf(done.body.id)).toBe(begun.options.user.id)
  const device = cookie(done, 'pn_device').pair
  expect((await request(app).get('/api/plans').set('Cookie', device).expect(200)).body).toHaveLength(1) // their own start
  expect((await request(app).get('/api/auth/sessions').set('Cookie', device).expect(200)).body[0].method).toBe('passkey')
  expect((await orm.em.fork().findOneOrFail(Invite, { kind: 'invite' })).personId).toBe(done.body.id)
  expect(logged).toEqual(['Invite used: "cid" joined as an admin, with a passkey.'])
  // It signs in with it afterwards.
  expect((await ceremony(app, authenticator, { intent: 'signin' })).body.id).toBe(done.body.id)
  // Once: also when used between the start and the finish (with a password), and the username taken meanwhile.
  await request(app)
    .post('/api/auth/passkeys/start')
    .send({ intent: 'invite', token: invite.token, username: 'dan', displayName: 'Dan' })
    .expect(404, { error: 'This link has been used already. Each link works once.', reason: 'used' })
  const second = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: ann })
  const raced = await start(app, { intent: 'invite', token: second.token, username: 'dan', displayName: 'Dan' })
  await request(app)
    .post('/api/auth/invite')
    .send({ token: second.token, username: 'eve', displayName: 'Eve', password: 'eve has a long password' })
    .expect(200)
  await finish(app, authenticator.create(raced.options), raced.flow).expect(404, {
    error: 'This link has been used already. Each link works once.',
    reason: 'used',
  })
  const third = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: ann })
  const taken = await start(app, { intent: 'invite', token: third.token, username: 'fay', displayName: 'Fay' })
  await createUser(orm.em.fork(), { username: 'fay', displayName: 'Fay', role: 'member' })
  await finish(app, authenticator.create(taken.options), taken.flow).expect(400, { error: 'This username is taken already. Pick another one.' })
  expect(await orm.em.fork().count(User, { username: 'dan' })).toBe(0)
  expect((await orm.em.fork().findOneOrFail(Invite, { tokenHash: third.id })).usedAt).toBeNull() // not spent
  expect(await orm.em.fork().count(Passkey, {})).toBe(1)
})

test("the admin's setup completed with a passkey (also with PASSWORD_LOGIN=false: a passkey-only instance); once, then closed", async () => {
  const { orm, app, ann, settings, logged } = await setUp({ PASSWORD_LOGIN: 'false' })
  // Ann's password is no way in now: no admin can sign in, the setup is pending.
  expect(await adminCanSignIn(orm.em.fork(), settings)).toBe(false)
  expect((await request(app).get('/api/auth/config').expect(200)).body).toEqual({
    auth: 'accounts',
    methods: ['passkey'],
    setupPending: true,
    passkeys: { origin },
  })
  const token = await createLink(orm.em.fork(), 'setup', ann)
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'setup', token, username: 'x y', displayName: 'A' }).expect(400)
  const begun = await start(app, { intent: 'setup', token, username: 'Root', displayName: 'Root R.' })
  expect(begun.options.user).toEqual({ id: handleOf(ann), name: 'root', displayName: 'Root R.' })
  const authenticator = fakeAuthenticator(origin)
  const done = await finish(app, authenticator.create(begun.options), begun.flow)
  expect(done.status, JSON.stringify(done.body)).toBe(200)
  expect(done.body).toMatchObject({ id: ann, username: 'root', displayName: 'Root R.', role: 'admin', first: true, hasPassword: false })
  expect(logged).toEqual(['Setup: the admin "root" was set up with a passkey; the setup is closed.'])
  expect(await adminCanSignIn(orm.em.fork(), settings)).toBe(true)
  expect((await request(app).get('/api/auth/config').expect(200)).body.setupPending).toBe(false)
  const closed = { error: 'The setup is done. Sign in instead.', reason: 'closed' }
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'setup', token, username: 'mallory', displayName: 'M' }).expect(404, closed)
  // Her only way in: it can't be removed.
  const device = cookie(done, 'pn_device').pair
  const [passkey] = (await request(app).get('/api/auth/passkeys').set('Cookie', device).expect(200)).body
  expect(passkey.removable).toBe(false)
  await request(app).delete(`/api/auth/passkeys/${passkey.id}`).set('Cookie', device).set('X-Pumpernickel', '1').expect(409)
})

test('a reset link completed with a passkey: every other session ends, signed in here; her other passkeys stay', async () => {
  const { orm, app, bea, logged } = await setUp()
  const old = fakeAuthenticator(origin)
  await ceremony(app, old, { intent: 'add' }, await signedInCookie(orm, bea))
  const elsewhere = await signedInCookie(orm, bea)
  const token = await createLink(orm.em.fork(), 'reset', bea)
  const begun = await start(app, { intent: 'reset', token })
  expect(begun.options.user).toEqual({ id: handleOf(bea), name: 'bea', displayName: 'Bea' })
  expect(begun.options.excludeCredentials.map((one: { id: string }) => one.id)).toEqual([old.credentials[0].id])
  const done = await finish(app, fakeAuthenticator(origin).create(begun.options), begun.flow)
  expect([done.status, done.body.id]).toEqual([200, bea])
  await request(app).get('/api/me').set('Cookie', elsewhere).expect(401)
  expect(await orm.em.fork().count(Session, { personId: bea })).toBe(1)
  expect(await passkeysOf(orm, app, bea)).toBe(2)
  expect(logged.at(-1)).toBe('Reset link used: "bea" added a passkey.')
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'reset', token }).expect(404)
  // A disabled person's link: refused.
  const later = await createLink(orm.em.fork(), 'reset', bea)
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: new Date().toISOString() })
  await request(app).post('/api/auth/passkeys/start').send({ intent: 'reset', token: later }).expect(404)
})

test("the list, renaming and removing: one's own only (another's is no such passkey), never the last way in", async () => {
  const { orm, app, ann, bea } = await setUp()
  const beas = await signedInCookie(orm, bea)
  const anns = await signedInCookie(orm, ann)
  const authenticator = fakeAuthenticator(origin)
  const first = (await ceremony(app, authenticator, { intent: 'add' }, beas, undefined, 'Phone')).body
  const second = (await ceremony(app, authenticator, { intent: 'add' }, beas, undefined, 'Laptop')).body
  const annsKey = (await ceremony(app, authenticator, { intent: 'add' }, anns, undefined, 'Ann')).body
  const as = (device: string) => ({
    put: (id: string, body: object) => request(app).put(`/api/auth/passkeys/${id}`).set('Cookie', device).send(body),
    delete: (id: string) => request(app).delete(`/api/auth/passkeys/${id}`).set('Cookie', device).set('X-Pumpernickel', '1'),
  })
  expect(
    (await request(app).get('/api/auth/passkeys').set('Cookie', beas).expect(200)).body.map((row: { name: string; removable: boolean }) => [
      row.name,
      row.removable,
    ]),
  ).toEqual([
    ['Phone', true],
    ['Laptop', true],
  ])
  expect((await as(beas).put(first.id, { name: '  Old phone ' }).expect(200)).body).toMatchObject({ id: first.id, name: 'Old phone', removable: true })
  for (const name of ['', '   ', 'x'.repeat(61), 3]) await as(beas).put(first.id, { name }).expect(400)
  const none = { error: 'There is no such passkey.' }
  for (const id of [annsKey.id, 'not-a-uuid', '00000000-0000-4000-8000-000000000000']) {
    await as(beas).put(id, { name: 'Mine' }).expect(404, none)
    await as(beas).delete(id).expect(404, none)
  }
  expect((await orm.em.fork().findOneOrFail(Passkey, { id: annsKey.id })).name).toBe('Ann')
  await as(beas).delete(second.id).expect(204)
  // Her last way in: not removed, and listed so.
  expect((await request(app).get('/api/auth/passkeys').set('Cookie', beas).expect(200)).body).toEqual([
    expect.objectContaining({ id: first.id, removable: false }),
  ])
  await as(beas).delete(first.id).expect(409, {
    error: "This is your last way to sign in: add another one first (a password, a passkey or a linked login). A person can't remove their last way in.",
    reason: 'lastWayIn',
  })
  // Ann has a password: her passkey goes.
  await as(anns).delete(annsKey.id).expect(204)
  expect(await count(orm)).toBe(1)
})

test("removing a passkey ends the sessions signed in with it (a lost phone's), but the one removing it; others stay", async () => {
  const { orm, app, bea } = await setUp()
  const beas = await signedInCookie(orm, bea) // (with her password)
  const phone = fakeAuthenticator(origin)
  const laptop = fakeAuthenticator(origin)
  await ceremony(app, phone, { intent: 'add' }, beas, undefined, 'Phone')
  await ceremony(app, laptop, { intent: 'add' }, beas, undefined, 'Laptop')
  const signedInWith = async (authenticator: FakeAuthenticator) => cookie(await ceremony(app, authenticator, { intent: 'signin' }), 'pn_device').pair
  const [lostPhone, here, onLaptop] = [await signedInWith(phone), await signedInWith(phone), await signedInWith(laptop)]
  const phoneKey = await orm.em.fork().findOneOrFail(Passkey, { credentialId: phone.credentials[0].id })

  await request(app).delete(`/api/auth/passkeys/${phoneKey.id}`).set('Cookie', here).set('X-Pumpernickel', '1').expect(204)
  await request(app).get('/api/me').set('Cookie', lostPhone).expect(401)
  for (const device of [here, onLaptop, beas]) expect((await request(app).get('/api/me').set('Cookie', device).expect(200)).body.id).toBe(bea)
  // A removal refused (her last way in) ends nothing.
  const laptopKey = await orm.em.fork().findOneOrFail(Passkey, { credentialId: laptop.credentials[0].id })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: null })
  await request(app).delete(`/api/auth/passkeys/${laptopKey.id}`).set('Cookie', beas).set('X-Pumpernickel', '1').expect(409)
  await request(app).get('/api/me').set('Cookie', onLaptop).expect(200)
})

test('passkeys made for another address count for nothing; with PASSKEYS=false (or AUTH=header, none) none does, and the routes are not there', async () => {
  const { orm, app, ann, bea, settings } = await setUp({ PASSWORD_LOGIN: 'false' })
  // The admin's only passkey was made for another host (PUBLIC_URL changed): no admin can sign in, the setup is open.
  await storedPasskey(orm, ann, 'Old address', 'old.example')
  expect(await adminCanSignIn(orm.em.fork(), settings)).toBe(false)
  expect(await removable(orm.em.fork(), settings, ann)).toBe(false)
  await storedPasskey(orm, ann, 'Here')
  expect(await adminCanSignIn(orm.em.fork(), settings)).toBe(true)
  expect(await removable(orm.em.fork(), settings, ann)).toBe(false) // (one way in: the old one counts for nothing)
  const anns = await signedInCookie(orm, ann)
  expect((await request(app).get('/api/auth/passkeys').set('Cookie', anns).expect(200)).body.map((row: { name: string }) => row.name)).toEqual(['Here'])
  // Signing in with one made for another host (its row says so): not known here.
  const old = fakeAuthenticator(origin)
  old.create({ challenge: 'x', rp: { id: 'pn.example', name: 'x' }, user: { id: handleOf(bea), name: 'bea', displayName: 'Bea' }, pubKeyCredParams: [] })
  await orm.em.fork().insert(Passkey, {
    id: crypto.randomUUID(),
    credentialId: old.credentials[0].id,
    personId: bea,
    rpId: 'old.example',
    publicKey: 'pk',
    counter: 0,
    deviceType: 'singleDevice',
    backedUp: false,
    name: 'Old',
    createdAt: new Date().toISOString(),
  })
  const answer = await ceremony(app, old, { intent: 'signin' })
  expect([answer.status, answer.body.reason]).toEqual([401, 'unknown'])

  // PASSKEYS=false: the routes answer 404, and no passkey counts.
  const off = authSettings({ PUBLIC_URL: origin, PASSKEYS: 'false' })
  const offApp = createApp(orm, {}, { auth: off, rateLimit: { scale: 0 } })
  const offAnswer = { error: 'Passkeys are not switched on on this server.', reason: 'off' }
  await request(offApp).post('/api/auth/passkeys/start').send({ intent: 'signin' }).expect(404, offAnswer)
  await request(offApp).post('/api/auth/passkeys/finish').send({}).expect(404, offAnswer)
  await request(offApp).get('/api/auth/passkeys').set('Cookie', anns).expect(404, offAnswer)
  await request(offApp).delete('/api/auth/passkeys/00000000-0000-4000-8000-000000000000').set('Cookie', anns).set('X-Pumpernickel', '1').expect(404, offAnswer)
  expect((await request(offApp).get('/api/auth/config').expect(200)).body).toEqual({ auth: 'accounts', methods: ['password'], setupPending: false })
  expect(await removable(orm.em.fork(), { ...off, passwordLogin: false }, ann)).toBe(false)
  expect(await adminCanSignIn(orm.em.fork(), { ...off, passwordLogin: false })).toBe(false)
  // AUTH=none and header: as their other sign-in routes.
  const none = createApp(orm, {}, { auth: authSettings({ AUTH: 'none' }), rateLimit: { scale: 0 } })
  await request(none)
    .post('/api/auth/passkeys/start')
    .send({ intent: 'signin' })
    .expect(404, { error: 'Nobody signs in on this server: it is open to everyone who can reach it (AUTH=none).' })
  await request(none).get('/api/auth/passkeys').expect(404)
  const header = createApp(
    orm,
    {},
    { auth: authSettings({ AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann' }), rateLimit: { scale: 0 } },
  )
  await request(header)
    .post('/api/auth/passkeys/finish')
    .send({})
    .expect(404, { error: 'The proxy in front of this server signs you in and out (AUTH=header).', reason: 'proxy' })
  await request(header)
    .get('/api/auth/passkeys')
    .set('Remote-User', 'ann')
    .expect(404, { error: 'The proxy in front of this server signs you in and out (AUTH=header).', reason: 'proxy' })
})

test("failed passkey sign-ins count per address (the password limit's count), not per name", async () => {
  const { orm, app, bea } = await setUp({}, { rateLimit: { rules: { signIn: { limit: 2, windowMs: 60_000 } } } })
  const authenticator = fakeAuthenticator(origin)
  await ceremony(app, authenticator, { intent: 'add' }, await signedInCookie(orm, bea))
  for (let n = 0; n < 2; n++) expect((await ceremony(app, authenticator, { intent: 'signin' }, undefined, { uv: false })).status).toBe(401)
  const third = await ceremony(app, authenticator, { intent: 'signin' })
  expect(third.status).toBe(429)
  // The password sign-in from that address counts in the same window.
  await request(app).post('/api/auth/login').send({ username: 'ann', password: annPassword }).expect(429)
})

test('adding a passkey begun while fresh is refused at the finish when the switcher switched into the session since (403 reauth); without a switch it is added', async () => {
  const { orm, app, bea } = await setUp()
  const authenticator = fakeAuthenticator(origin)
  const device = await signedInCookie(orm, bea)
  const begun = await start(app, { intent: 'add' }, device)
  expect(begun.answer.status).toBe(200)
  // Someone else on the device switches away and back to Bea (switch.ts sets switchedInAt), then answers with theirs.
  await orm.em.fork().nativeUpdate(Session, { personId: bea }, { switchedInAt: new Date(Date.now() + 1000).toISOString() })
  await finish(app, authenticator.create(begun.options), begun.flow, device).expect(403, {
    error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.',
    reason: 'reauth',
  })
  expect(await count(orm)).toBe(0)
  // Switched into before the flow began, and proven then (here a new sign-in would be): a later finish is the person's.
  const fresh = await signedInCookie(orm, bea)
  expect((await ceremony(app, authenticator, { intent: 'add' }, fresh)).status).toBe(201)
  expect(await count(orm)).toBe(1)
})

test('after a switch into the session, the password proves it: a passkey added with it, begun after the switch, is added', async () => {
  const { orm, app, ann } = await setUp()
  const anns = await signedInCookie(orm, ann)
  await orm.em.fork().nativeUpdate(Session, { personId: ann }, { switchedInAt: new Date(Date.now() - 1000).toISOString() })
  expect((await start(app, { intent: 'add' }, anns)).answer.status).toBe(403) // not fresh any more
  expect((await ceremony(app, fakeAuthenticator(origin), { intent: 'add', password: annPassword }, anns)).status).toBe(201)
})
