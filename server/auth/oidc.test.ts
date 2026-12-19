// Signing in with an OpenID Connect provider (oidc.ts), against a small stand-in provider (fake-oidc.ts): the flow
// (PKCE, state, nonce, the ID token's issuer, audience and expiry), invited only, an invite used once also this way,
// linking (a session, never someone else's identity), the last way in, a provider down at start, PASSWORD_LOGIN=false,
// and the admin's setup completed with the provider.
import type { Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import type { Orm } from '../platform/orm.ts'
import { getInstanceSetting } from '../settings/settings.ts'
import { signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { startFakeProvider, type FakeProvider, type ProviderUser } from './fake-oidc.ts'
import { createInvite } from './links.ts'
import { appPath, errorKind } from './oidc.ts'
import { hashPassword } from './passwords.ts'
import { authSettings } from './settings.ts'
import { prepareAdmin } from './setup.ts'
import { Identity, Invite, Session } from './entities.ts'

let provider: FakeProvider
beforeAll(async () => {
  provider = await startFakeProvider('pumpernickel', 'client secret')
})
afterAll(() => provider.close())
beforeEach(() => {
  Object.assign(provider.behave, {
    user: undefined,
    down: false,
    reuseCodes: false,
    alg: 'RS256',
    iss: undefined,
    aud: undefined,
    nonce: undefined,
    exp: undefined,
    foreignKey: undefined,
    userinfoEmail: undefined,
    signedInAt: undefined,
    ignoresPrompt: undefined,
    noAuthTime: undefined,
  })
})
afterEach(() => {
  vi.useRealTimers()
})

const oidc = () => ({
  OIDC_ISSUER: provider.issuer,
  OIDC_CLIENT_ID: 'pumpernickel',
  OIDC_CLIENT_SECRET: 'client secret',
  OIDC_NAME: 'Example ID',
  PUBLIC_URL: 'https://pn.example',
})

/** The admin ann (with a password) and the member bea (none); the app with OIDC (env over oidc()'s), and its log. */
async function setUp(env: Record<string, string> = {}, options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: 'scrypt$stand-in' })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const logged: string[] = []
  const app = createApp(orm, {}, { auth: authSettings({ ...oidc(), ...env }), rateLimit: { scale: 0 }, log: (line) => logged.push(line), ...options })
  return { orm, app, ann, bea, logged }
}

/** The value of the cookie name a response sets ('' when it deletes it), as name=value; and its whole Set-Cookie. */
function cookie(response: request.Response, name: string) {
  const header = ([] as string[]).concat(response.headers['set-cookie'] ?? []).find((value) => value.startsWith(`${name}=`))
  return { pair: header?.split(';')[0] ?? '', header: header ?? '' }
}

/** A flow begun: the answer of start, the flow's cookie, and the provider's answer (where it sends the browser back). */
async function begin(app: Express, body: object, device?: string) {
  // (As the page of the person using the app on the device: its X-Pumpernickel-Person.)
  const me = device ? await request(app).get('/api/me').set('Cookie', device) : undefined
  const call = request(app)
    .post('/api/auth/oidc/start')
    .set(me?.status === 200 ? { 'X-Pumpernickel-Person': me.body.id as string } : {})
  const start = await (device ? call.set('Cookie', device) : call).send(body)
  if (start.status !== 200) return { start, flow: '', callback: '' }
  const authorize = await fetch(start.body.url, { redirect: 'manual' })
  const back = new URL(authorize.headers.get('location')!)
  return { start, flow: cookie(start, 'pn_oidc').pair, callback: `${back.pathname}${back.search}`, back }
}

/** The callback as the browser comes back to it, with cookies. */
const callback = (app: Express, path: string, ...cookies: (string | undefined)[]) => {
  const call = request(app).get(path)
  const sent = cookies.filter(Boolean).join('; ')
  return sent ? call.set('Cookie', sent) : call
}

/** A whole flow as user at the provider: begin, the provider, the callback. Answers the callback's answer. */
async function flow(app: Express, user: ProviderUser | undefined, body: object = { intent: 'signin' }, device?: string) {
  provider.behave.user = user
  const begun = await begin(app, body, device)
  expect(begun.start.status, JSON.stringify(begun.start.body)).toBe(200)
  return callback(app, begun.callback, begun.flow, device)
}

const ann = { sub: 'sub-ann', email: 'ann@example.com', name: 'Ann A.', preferred_username: 'ann' }
const cid = { sub: 'sub-cid', email: 'cid@example.com', name: 'Cid C.', preferred_username: 'Cid' }

async function linkAnn(orm: Orm, annId: string) {
  await orm.em.fork().insert(Identity, {
    id: crypto.randomUUID(),
    provider: provider.issuer,
    subject: ann.sub,
    personId: annId,
    email: ann.email,
    createdAt: new Date().toISOString(),
  })
}

test('the flow: the code with PKCE (S256), a state and a nonce, the scopes; the flow in a signed cookie of 10 minutes; the config shows the button', async () => {
  const { orm, app, ann: annId } = await setUp()
  expect((await request(app).get('/api/auth/config').expect(200)).body).toEqual({
    auth: 'accounts',
    methods: ['password', 'oidc', 'passkey'],
    setupPending: false,
    oidc: { name: 'Example ID', available: true },
    passkeys: { origin: 'https://pn.example' },
  })
  await linkAnn(orm, annId)
  provider.behave.user = ann
  const begun = await begin(app, { intent: 'signin', returnTo: '/history' })
  const sent = provider.seen.authorize.at(-1)!
  expect(Object.fromEntries([...sent].filter(([key]) => !['state', 'nonce', 'code_challenge'].includes(key)))).toEqual({
    client_id: 'pumpernickel',
    redirect_uri: 'https://pn.example/api/auth/oidc/callback',
    response_type: 'code',
    scope: 'openid profile email',
    code_challenge_method: 'S256',
  })
  for (const key of ['state', 'nonce', 'code_challenge']) expect(sent.get(key), key).toMatch(/^[\w-]{43}$/)
  expect(cookie(begun.start, 'pn_oidc').header).toMatch(/^pn_oidc=[\w-]{100,}; Path=\/api\/auth\/oidc; Max-Age=600; HttpOnly; SameSite=Lax$/)
  const done = await callback(app, begun.callback, begun.flow).expect(302)
  expect(done.headers.location).toBe('/history')
  expect(done.headers['cache-control']).toBe('no-store')
  expect(cookie(done, 'pn_oidc').header).toMatch(/^pn_oidc=; Path=\/api\/auth\/oidc; Max-Age=0;/)
  // The token request had the verifier whose S256 is the challenge (the provider checks it, and answered).
  expect(provider.seen.token.at(-1)!.get('code_verifier')).toMatch(/^[\w-]{43}$/)
  const device = cookie(done, 'pn_device').pair
  expect((await request(app).get('/api/me').set('Cookie', device).expect(200)).body).toMatchObject({
    id: annId,
    auth: 'accounts',
    methods: ['password', 'oidc', 'passkey'],
  })
  expect((await request(app).get('/api/auth/sessions').set('Cookie', device).expect(200)).body[0].method).toBe('oidc')
  // The key that signs the flows is the instance's, made once; never in an export.
  const key = await getInstanceSetting<string>(orm.em.fork(), 'oidc_state_key')
  expect(key).toMatch(/^[\w-]{43}$/)
  expect((await request(app).get('/api/export.json').set('Cookie', device).expect(200)).text).not.toContain(key!)
  expect(await flow(app, ann).then((answer) => answer.status)).toBe(302)
  expect(await getInstanceSetting<string>(orm.em.fork(), 'oidc_state_key')).toBe(key)
  // An ID token signed with ES256 is taken as well; returnTo only a path of the app.
  provider.behave.alg = 'ES256'
  expect((await flow(app, ann, { intent: 'signin', returnTo: '//evil.example' })).headers.location).toBe('/')
  expect((await flow(app, ann, { intent: 'signin', returnTo: '/api/export.json' })).headers.location).toBe('/')
})

test('invited only: a login no account has is refused, and nothing is made', async () => {
  const { orm, app, logged } = await setUp()
  const before = await orm.em.fork().count(User, {})
  const answer = await flow(app, cid)
  expect(answer.headers.location).toBe('/?oidc=not-invited')
  expect(cookie(answer, 'pn_device').pair).toBe('')
  expect(await orm.em.fork().count(User, {})).toBe(before)
  expect(await orm.em.fork().count(Identity, {})).toBe(0)
  expect(await orm.em.fork().count(Session, {})).toBe(0)
  expect(logged.at(-1)).toBe('OIDC: a Example ID login that no account here has was refused (invited only).')
  // Cancelled at the provider: said so.
  expect((await flow(app, undefined)).headers.location).toBe('/?oidc=cancelled')
})

test('an invite completed with the provider: the account with its role, its own start, the login linked; the invite works once, also this way', async () => {
  const { orm, app, ann: annId, logged } = await setUp()
  const invite = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: annId })
  const done = await flow(app, cid, { intent: 'invite', token: invite.token })
  expect(done.headers.location).toBe('/')
  const device = cookie(done, 'pn_device').pair
  const me = (await request(app).get('/api/me').set('Cookie', device).expect(200)).body
  expect(me).toMatchObject({ username: 'cid', displayName: 'Cid C.', role: 'member', first: false })
  expect((await request(app).get('/api/plans').set('Cookie', device).expect(200)).body).toHaveLength(1) // their own start
  expect(await orm.em.fork().find(Identity, {}, { fields: ['provider', 'subject', 'personId', 'email'] })).toMatchObject([
    { provider: provider.issuer, subject: 'sub-cid', personId: me.id, email: 'cid@example.com' },
  ])
  const used = await orm.em.fork().findOneOrFail(Invite, { tokenHash: invite.id })
  expect([used.personId, typeof used.usedAt]).toEqual([me.id, 'string'])
  expect(logged.at(-1)).toBe('Invite used: "cid" joined as a member, with Example ID.')
  // Used: neither the provider (someone else) nor a password can use it again; the page is told before the flow.
  const dan = { sub: 'sub-dan', preferred_username: 'dan' }
  provider.behave.user = dan
  expect((await begin(app, { intent: 'invite', token: invite.token })).start.status).toBe(404)
  await request(app).post('/api/auth/invite').send({ token: invite.token, username: 'dan', displayName: 'Dan', password: 'long enough password' }).expect(404)
  // Used between the start and the callback (two tabs): refused at the callback, nothing made.
  const second = await createInvite(orm.em.fork(), { role: 'admin', note: null, createdBy: annId })
  const begun = await begin(app, { intent: 'invite', token: second.token })
  await request(app).post('/api/auth/invite').send({ token: second.token, username: 'eve', displayName: 'Eve', password: 'long enough password' }).expect(200)
  expect((await callback(app, begun.callback, begun.flow)).headers.location).toBe('/?oidc=invite-used')
  expect(await orm.em.fork().count(Identity, { subject: 'sub-dan' })).toBe(0)
  // Cid signs in with the provider from now on; an invite's flow of someone who has an account signs them in.
  const third = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: annId })
  const again = await flow(app, cid, { intent: 'invite', token: third.token })
  expect(again.headers.location).toBe('/')
  expect((await request(app).get('/api/me').set('Cookie', cookie(again, 'pn_device').pair).expect(200)).body.id).toBe(me.id)
  expect((await orm.em.fork().findOneOrFail(Invite, { tokenHash: third.id })).usedAt).toBeNull()
})

test('the state, the nonce and the ID token are checked: a changed, missing or used flow, another nonce, issuer or audience, an expired token or a key not the provider’s: refused, nobody signed in', async () => {
  const { orm, app, ann: annId, logged } = await setUp()
  await linkAnn(orm, annId)
  const refused = async (answer: request.Response, label: string) => {
    expect(answer.status, label).toBe(302)
    expect(answer.headers.location, label).toBe('/?oidc=failed')
    expect(cookie(answer, 'pn_device').pair, label).toBe('')
  }
  provider.behave.user = ann
  // The state in the address changed: not the cookie's.
  let begun = await begin(app, { intent: 'signin' })
  await refused(await callback(app, begun.callback.replace(/state=[\w-]+/, `state=${'x'.repeat(43)}`), begun.flow), 'another state')
  // No cookie (another browser: a login CSRF), or a changed one, or another flow's.
  begun = await begin(app, { intent: 'signin' })
  await refused(await callback(app, begun.callback), 'no cookie')
  const changed = begun.flow.replace(/pn_oidc=(.)/, (_all, first: string) => `pn_oidc=${first === 'A' ? 'B' : 'A'}`)
  await refused(await callback(app, begun.callback, changed), 'a changed cookie')
  const other = await begin(app, { intent: 'signin' })
  await refused(await callback(app, begun.callback, other.flow), "another flow's cookie")
  // The same callback twice, even where the provider would take its code again: once.
  provider.behave.reuseCodes = true
  begun = await begin(app, { intent: 'signin' })
  expect((await callback(app, begun.callback, begun.flow)).headers.location).toBe('/')
  await refused(await callback(app, begun.callback, begun.flow), 'replayed')
  provider.behave.reuseCodes = false
  // The ID token wrong.
  for (const [label, wrong] of [
    ['another nonce', { nonce: 'not-the-flows' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['another audience', { aud: 'someone-else' }],
    ['expired', { exp: Math.floor(Date.now() / 1000) - 600 }],
    ['a key not in the JWKS', { foreignKey: true }],
  ] as const) {
    Object.assign(provider.behave, wrong)
    await refused(await flow(app, ann), label)
    Object.assign(provider.behave, { nonce: undefined, iss: undefined, aud: undefined, exp: undefined, foreignKey: undefined })
  }
  // A flow ended (10 minutes): refused.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  begun = await begin(app, { intent: 'signin' })
  vi.setSystemTime(Date.now() + 10 * 60_000 + 1)
  await refused(await callback(app, begun.callback, begun.flow), 'ended')
  vi.useRealTimers()
  expect(await orm.em.fork().count(Session, {})).toBe(1) // (the one right flow)
  const lines = logged.filter((line) => line.startsWith('OIDC: a sign-in with Example ID'))
  expect(lines).toHaveLength(11)
  // In words of the log's own, with the error's kind: never the library's message (what the provider sent).
  const failed = lines.filter((line) => line.includes(' failed'))
  expect(failed.length).toBeGreaterThanOrEqual(5) // (the ID token's five)
  for (const line of failed) expect(line).toMatch(/^OIDC: a sign-in with Example ID failed: its answer was refused \([A-Za-z_]{1,40}( [A-Za-z_]{1,40})?\)\.$/)
})

test('the log\'s words for an error: its name and code where they are plain words, never its message, never "undefined"', () => {
  expect(errorKind(Object.assign(new TypeError('fetch failed: https://evil.example'), { code: 'ECONNREFUSED' }))).toBe('TypeError ECONNREFUSED')
  expect(errorKind(new Error('a\nnew line'))).toBe('Error')
  for (const thrown of ['a text thrown', undefined, null, 42, { name: 'two\nlines', code: 'x'.repeat(41) }, {}])
    expect(errorKind(thrown)).toBe('of an unknown kind')
})

test('linking: only signed in, only for the one who began it, never a login linked to someone else; the list, and unlinking', async () => {
  const { orm, app, ann: annId, bea } = await setUp()
  await linkAnn(orm, annId)
  provider.behave.user = cid
  // Without a session: refused before the provider.
  expect((await begin(app, { intent: 'link' })).start.status).toBe(401)
  const beas = await signedInCookie(orm, bea)
  // Ann's login can't become Bea's too.
  expect((await flow(app, ann, { intent: 'link' }, beas)).headers.location).toBe('/more/account?oidc=taken')
  expect(await orm.em.fork().count(Identity, { personId: bea })).toBe(0)
  // Begun by Bea, but at the callback someone else is signed in on the device: refused.
  const begun = await begin(app, { intent: 'link' }, beas)
  const anns = await signedInCookie(orm, annId)
  expect((await callback(app, begun.callback, begun.flow, anns)).headers.location).toBe('/more/account?oidc=signed-out')
  expect(await orm.em.fork().count(Identity, { subject: cid.sub })).toBe(0)
  // Bea links Cid's login (her own at the provider): then signs in with it.
  expect((await flow(app, cid, { intent: 'link' }, beas)).headers.location).toBe('/more/account?oidc=linked')
  expect((await flow(app, { sub: 'sub-other' }, { intent: 'link' }, beas)).headers.location).toBe('/more/account?oidc=already')
  const list = (await request(app).get('/api/auth/identities').set('Cookie', beas).expect(200)).body
  expect(list).toEqual([{ id: list[0].id, provider: 'Example ID', email: 'cid@example.com', createdAt: list[0].createdAt, removable: false }])
  const signedIn = await flow(app, cid)
  expect((await request(app).get('/api/me').set('Cookie', cookie(signedIn, 'pn_device').pair).expect(200)).body.id).toBe(bea)
  // Her last way in (no password): not unlinked. Another's login: no such one.
  await request(app).delete(`/api/auth/identities/${list[0].id}`).set('Cookie', beas).set('X-Pumpernickel', '1').expect(409, {
    error: "This is your last way to sign in: add another one first (a password, a passkey or a linked login). A person can't remove their last way in.",
    reason: 'lastWayIn',
  })
  const annsLogin = (await request(app).get('/api/auth/identities').set('Cookie', anns).expect(200)).body[0]
  expect(annsLogin.removable).toBe(true) // (Ann has a password)
  await request(app).delete(`/api/auth/identities/${annsLogin.id}`).set('Cookie', beas).set('X-Pumpernickel', '1').expect(404)
  // With a password, she may.
  await request(app).post('/api/auth/password').set('Cookie', beas).set('X-Pumpernickel-Person', bea).send({ next: 'a long new password' }).expect(200)
  await request(app).delete(`/api/auth/identities/${list[0].id}`).set('Cookie', beas).set('X-Pumpernickel', '1').expect(204)
  expect(await orm.em.fork().count(Identity, { personId: bea })).toBe(0)
  expect((await flow(app, cid)).headers.location).toBe('/?oidc=not-invited')
})

test('unlinking a login ends the sessions signed in with it, but the one unlinking it; others stay', async () => {
  const { orm, app, ann: annId } = await setUp()
  await linkAnn(orm, annId)
  const withPassword = await signedInCookie(orm, annId)
  const [lostPhone, here] = [cookie(await flow(app, ann), 'pn_device').pair, cookie(await flow(app, ann), 'pn_device').pair]
  const login = (await request(app).get('/api/auth/identities').set('Cookie', here).expect(200)).body[0]
  await request(app).delete(`/api/auth/identities/${login.id}`).set('Cookie', here).set('X-Pumpernickel', '1').expect(204)
  await request(app).get('/api/me').set('Cookie', lostPhone).expect(401)
  for (const device of [here, withPassword]) expect((await request(app).get('/api/me').set('Cookie', device).expect(200)).body.id).toBe(annId)
})

test('unlinking while no admin can sign in (the setup pending) is refused as every change of accounts is: 409 lastAdmin', async () => {
  const { orm, app, ann: annId, bea } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: annId }, { passwordHash: null })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: await hashPassword('a long password') })
  const beas = await signedInCookie(orm, bea)
  expect((await flow(app, cid, { intent: 'link' }, beas)).headers.location).toBe('/more/account?oidc=linked')
  const login = (await request(app).get('/api/auth/identities').set('Cookie', beas).expect(200)).body[0]
  await request(app)
    .delete(`/api/auth/identities/${login.id}`)
    .set('Cookie', beas)
    .set('X-Pumpernickel', '1')
    .expect(409, { error: 'Then nobody could sign in as an admin. Make someone else an admin first.', reason: 'lastAdmin' })
  expect(await orm.em.fork().count(Identity, { personId: bea })).toBe(1)
})

test('linking needs a sign-in within 15 minutes, or the password where it is a way in (as adding a passkey)', async () => {
  const { orm, app, bea } = await setUp()
  const old = new Date(Date.now() - 16 * 60_000)
  // Bea (no password), signed in 16 minutes ago: sign in again first.
  await request(app)
    .post('/api/auth/oidc/start')
    .set('Cookie', await signedInCookie(orm, bea, old))
    .set('X-Pumpernickel-Person', bea)
    .send({ intent: 'link' })
    .expect(403, {
      error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.',
      reason: 'reauth',
    })
  // Cid has a password: a wrong one (or none) is refused, the right one starts the flow.
  const cid = await createUser(orm.em.fork(), {
    username: 'cid',
    displayName: 'Cid',
    role: 'member',
    passwordHash: await hashPassword('cid has a long password'),
  })
  const cids = await signedInCookie(orm, cid, old)
  for (const password of [undefined, 'not his password'])
    await request(app)
      .post('/api/auth/oidc/start')
      .set('Cookie', cids)
      .set('X-Pumpernickel-Person', cid)
      .send({ intent: 'link', password })
      .expect(403, { error: 'The current password is wrong.' })
  expect((await flow(app, { sub: 'sub-cid' }, { intent: 'link', password: 'cid has a long password' }, cids)).headers.location).toBe(
    '/more/account?oidc=linked',
  )
  // Signed in just now: no password needed.
  expect((await flow(app, { sub: 'sub-bea' }, { intent: 'link' }, await signedInCookie(orm, bea))).headers.location).toBe('/more/account?oidc=linked')
})

test('a page of someone else (X-Pumpernickel-Person: not the one using the app, or nobody) links no login: 401 person', async () => {
  const { orm, app, ann: annId, bea } = await setUp()
  const beas = await signedInCookie(orm, bea)
  await request(app).post('/api/auth/oidc/start').set('Cookie', beas).set('X-Pumpernickel-Person', annId).send({ intent: 'link' }).expect(401, {
    error: 'Someone else is signed in on this device now.',
    reason: 'person',
  })
  // A page that names nobody (an old version of the app, a script): the same.
  await request(app)
    .post('/api/auth/oidc/start')
    .set('Cookie', beas)
    .send({ intent: 'link' })
    .expect(401, { error: 'Someone else is signed in on this device now.', reason: 'person' })
  await request(app).post('/api/auth/oidc/start').set('Cookie', beas).set('X-Pumpernickel-Person', bea).send({ intent: 'link' }).expect(200)
})

test("signing in again (reauth): the provider asked to ask anew (prompt=login, max_age=0); its auth_time must be after the start, the login the person's own; then adding works without the password", async () => {
  const { orm, app, ann: annId, bea, logged } = await setUp()
  await linkAnn(orm, annId)
  const old = await signedInCookie(orm, annId, new Date(Date.now() - 16 * 60_000))
  const addStart = (device: string) =>
    request(app).post('/api/auth/passkeys/start').set('Cookie', device).set('X-Pumpernickel-Person', annId).send({ intent: 'add' })
  await addStart(old).expect(403) // (her password is asked: signed in 16 minutes ago)
  await request(app).post('/api/auth/oidc/start').send({ intent: 'reauth' }).expect(401)
  await request(app)
    .post('/api/auth/oidc/start')
    .set('Cookie', old)
    .set('X-Pumpernickel-Person', bea)
    .send({ intent: 'reauth' })
    .expect(401, { error: 'Someone else is signed in on this device now.', reason: 'person' })
  // A provider that keeps its session of before (auth_time an hour ago) despite being asked: refused as stale.
  provider.behave.ignoresPrompt = true
  const stale = await flow(app, ann, { intent: 'reauth', returnTo: '/more/users' }, old)
  expect(stale.headers.location).toBe('/more/users?oidc=stale')
  expect(Object.fromEntries(provider.seen.authorize.at(-1)!)).toMatchObject({ prompt: 'login', max_age: '0' })
  expect(cookie(stale, 'pn_device').pair).toBe('')
  expect(logged.at(-1)).toBe('OIDC: a sign-in again with Example ID was refused: the provider did not ask anew (auth_time before the start).')
  provider.behave.noAuthTime = true
  expect((await flow(app, ann, { intent: 'reauth' }, old)).headers.location).toBe('/more/account?oidc=stale')
  expect(logged.at(-1)).toMatch(/auth_time missing/)
  await addStart(old).expect(403)
  // Another person's login: not a sign-in again of Ann's.
  Object.assign(provider.behave, { ignoresPrompt: undefined, noAuthTime: undefined })
  await orm.em
    .fork()
    .insert(Identity, { id: crypto.randomUUID(), provider: provider.issuer, subject: cid.sub, personId: bea, email: null, createdAt: new Date().toISOString() })
  expect((await flow(app, cid, { intent: 'reauth' }, old)).headers.location).toBe('/more/account?oidc=reauth-other')
  // The provider asked her anew: signed in again here (a new session), back to the page; adding works now.
  const done = await flow(app, ann, { intent: 'reauth', returnTo: '/more/account' }, old)
  expect(done.headers.location).toBe('/more/account')
  const renewed = cookie(done, 'pn_device').pair
  expect(renewed).not.toBe('')
  await addStart(renewed).expect(200)
  // An ordinary sign-in asks nothing of the kind.
  await begin(app, { intent: 'signin' })
  expect(provider.seen.authorize.at(-1)!.has('prompt')).toBe(false)
  expect(provider.seen.authorize.at(-1)!.has('max_age')).toBe(false)
})

test('PASSWORD_LOGIN=false with OIDC: only the provider’s button; a password is no way in (nor for the last-way-in rule); invites work', async () => {
  expect(() => authSettings({ PASSWORD_LOGIN: 'false' })).toThrow('PASSWORD_LOGIN=false leaves no way to sign in')
  const { orm, app, ann: annId } = await setUp({ PASSWORD_LOGIN: 'false' })
  // No admin can sign in yet (Ann's password doesn't count): the setup is pending.
  expect((await request(app).get('/api/auth/config').expect(200)).body).toEqual({
    auth: 'accounts',
    methods: ['oidc', 'passkey'],
    setupPending: true,
    oidc: { name: 'Example ID', available: true },
    passkeys: { origin: 'https://pn.example' },
  })
  await linkAnn(orm, annId)
  expect((await request(app).get('/api/auth/config').expect(200)).body.setupPending).toBe(false)
  await request(app).post('/api/auth/login').send({ username: 'ann', password: 'whatever, long' }).expect(403)
  const anns = cookie(await flow(app, ann), 'pn_device').pair
  // Ann has a password, but it is no way in now: her login is her last.
  const [login] = (await request(app).get('/api/auth/identities').set('Cookie', anns).expect(200)).body
  expect(login.removable).toBe(false)
  await request(app).delete(`/api/auth/identities/${login.id}`).set('Cookie', anns).set('X-Pumpernickel', '1').expect(409)
  await request(app).post('/api/auth/password').set('Cookie', anns).send({ next: 'a long new password' }).expect(403)
  // Invites (accepted with the provider); reset links not (nothing to set).
  const made = await request(app).post('/api/admin/invites').set('Cookie', anns).set('X-Pumpernickel-Person', annId).send({ role: 'member' }).expect(201)
  const token = new URL(made.body.link).searchParams.get('token')!
  await request(app).post('/api/auth/invite').send({ token, username: 'cid', displayName: 'Cid', password: 'long enough password' }).expect(403)
  const cids = cookie(await flow(app, cid, { intent: 'invite', token }), 'pn_device').pair
  expect(cids).not.toBe('')
  // Deleting one's account: the password not asked (it is no way in), even when there is one.
  await orm.em.fork().nativeUpdate(User, { username: 'cid' }, { passwordHash: 'scrypt$stand-in' })
  await request(app).post('/api/me/delete').set('Cookie', cids).send({}).expect(200)
  await request(app).get('/api/me').set('Cookie', cids).expect(401)
})

test('the admin’s setup link completed with the provider (PASSWORD_LOGIN=false): the first admin, with the login linked; the setup closed', async () => {
  const { orm, app, ann: annId, logged } = await setUp({ PASSWORD_LOGIN: 'false' })
  const lines: string[] = []
  await prepareAdmin(orm, authSettings({ ...oidc(), PASSWORD_LOGIN: 'false' }), (line) => lines.push(line))
  const token = /token=([\w-]{43})/.exec(lines[0])![1]
  await request(app).post('/api/auth/setup').send({ token, username: 'ann', displayName: 'Ann', password: 'long enough password' }).expect(403)
  const done = await flow(app, cid, { intent: 'setup', token })
  expect(done.headers.location).toBe('/')
  const me = (await request(app).get('/api/me').set('Cookie', cookie(done, 'pn_device').pair).expect(200)).body
  expect(me).toMatchObject({ id: annId, username: 'cid', displayName: 'Cid C.', role: 'admin', first: true })
  expect(logged.at(-1)).toBe('Setup: the admin "cid" was set up with Example ID; the setup is closed.')
  expect((await request(app).get('/api/auth/config').expect(200)).body.setupPending).toBe(false)
  expect((await begin(app, { intent: 'setup', token })).start.status).toBe(404)
})

test('the setup closed between the start and the callback (an admin can sign in meanwhile): ?oidc=setup-closed, the claimed admin unchanged', async () => {
  const { orm, app, ann: annId } = await setUp({ PASSWORD_LOGIN: 'false' })
  const lines: string[] = []
  await prepareAdmin(orm, authSettings({ ...oidc(), PASSWORD_LOGIN: 'false' }), (line) => lines.push(line))
  const token = /token=([\w-]{43})/.exec(lines[0])![1]
  provider.behave.user = cid
  const begun = await begin(app, { intent: 'setup', token })
  expect(begun.start.status).toBe(200)
  await linkAnn(orm, annId) // the setup done in another tab: the admin signs in with their own login
  const before = await orm.em.fork().findOneOrFail(User, { id: annId })
  expect((await callback(app, begun.callback, begun.flow)).headers.location).toBe('/?oidc=setup-closed')
  expect(await orm.em.fork().findOneOrFail(User, { id: annId })).toMatchObject({ username: before.username, displayName: before.displayName })
  expect(await orm.em.fork().count(Identity, { subject: cid.sub })).toBe(0)
})

test('a disabled or deleted account is refused with its reason, as a sign-in with the password', async () => {
  const { orm, app, bea } = await setUp()
  await orm.em
    .fork()
    .insert(Identity, { id: crypto.randomUUID(), provider: provider.issuer, subject: cid.sub, personId: bea, createdAt: new Date().toISOString() })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: new Date().toISOString() })
  expect((await flow(app, cid)).headers.location).toBe('/?oidc=disabled')
  await orm.em.fork().nativeUpdate(User, { id: bea }, { deleteAfter: new Date(Date.now() + 86_400_000).toISOString() })
  expect((await flow(app, cid)).headers.location).toBe('/?oidc=deleted')
  expect(await orm.em.fork().count(Session, {})).toBe(0)
})

test('a provider down at the start: the server starts, the button is hidden; after the wait, it is back', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date() })
  provider.behave.down = true
  const { app, logged } = await setUp()
  const down = {
    auth: 'accounts',
    methods: ['password', 'passkey'],
    setupPending: false,
    oidc: { name: 'Example ID', available: false },
    passkeys: { origin: 'https://pn.example' },
  }
  expect((await request(app).get('/api/auth/config').expect(200)).body).toEqual(down)
  expect(logged).toEqual([
    expect.stringMatching(/^OIDC: Example ID \(http:\/\/127\.0\.0\.1:\d+\) could not be reached \(.+\); its button is hidden, tried again in 30 s\.$/),
  ])
  await request(app)
    .post('/api/auth/oidc/start')
    .send({ intent: 'signin' })
    .expect(503, { error: "Example ID can't be reached right now. Try again in a while.", reason: 'unavailable' })
  provider.behave.down = false
  expect((await request(app).get('/api/auth/config').expect(200)).body).toEqual(down) // (not before the wait)
  vi.setSystemTime(Date.now() + 30_001)
  expect((await request(app).get('/api/auth/config').expect(200)).body).toMatchObject({ methods: ['password', 'oidc', 'passkey'], oidc: { available: true } })
  expect(logged.at(-1)).toMatch(/^OIDC: Example ID .* is ready for signing in\.$/)
})

test('without OIDC settings the routes are not there; the e-mail address may come from userinfo', async () => {
  const { orm } = await testDatabase()
  const plain = createApp(orm, {}, { rateLimit: { scale: 0 } })
  await request(plain)
    .post('/api/auth/oidc/start')
    .send({ intent: 'signin' })
    .expect(404, { error: 'Signing in with an OpenID Connect provider is not set up on this server.', reason: 'off' })
  await request(plain).get('/api/auth/oidc/callback?code=x&state=y').expect(404)
  expect((await request(plain).get('/api/auth/config').expect(200)).body).toEqual({ auth: 'accounts', methods: ['password'], setupPending: true })
  // An ID token without an e-mail address: userinfo's, for display (and the username made from it).
  provider.behave.userinfoEmail = 'from-userinfo@example.com'
  const { orm: withOidc, app, ann: annId } = await setUp()
  const { token } = await createInvite(withOidc.em.fork(), { role: 'member', note: null, createdBy: annId })
  expect((await flow(app, { sub: 'sub-mail' }, { intent: 'invite', token })).headers.location).toBe('/')
  expect((await withOidc.em.fork().findOneOrFail(Identity, { subject: 'sub-mail' })).email).toBe('from-userinfo@example.com')
  expect((await withOidc.em.fork().findOneOrFail(User, { username: 'from-userinfo' })).displayName).toBe('from-userinfo')
})

test('linking a login begun while fresh is refused at the callback when the switcher switched into the session since (?oidc=reauth)', async () => {
  const { orm, app, bea } = await setUp()
  provider.behave.user = cid
  const beas = await signedInCookie(orm, bea)
  const begun = await begin(app, { intent: 'link' }, beas)
  expect(begun.start.status).toBe(200)
  await orm.em.fork().nativeUpdate(Session, { personId: bea }, { switchedInAt: new Date(Date.now() + 1000).toISOString() })
  expect((await callback(app, begun.callback, begun.flow, beas)).headers.location).toBe('/more/account?oidc=reauth')
  expect(await orm.em.fork().count(Identity, { personId: bea })).toBe(0)
})

test('a page to return to is a path of this app as it stands: no other site, also not through dot segments', () => {
  expect(appPath('/history?tab=week')).toBe('/history?tab=week')
  expect(appPath('/more/account')).toBe('/more/account')
  for (const elsewhere of [
    '//evil.example/x',
    '/\\evil.example',
    '/.//evil.example/x',
    '/a/..//evil.example/x',
    '/%2e//evil.example',
    'https://evil.example',
    '/api/me',
  ])
    expect(appPath(elsewhere), elsewhere).toBeUndefined()
})

test('unlinking a login by an id that is no UUID (36 hex digits without dashes, dashes only): 404 on every database', async () => {
  const { orm, app, bea } = await setUp()
  const beas = await signedInCookie(orm, bea)
  for (const id of ['0'.repeat(36), '-'.repeat(36)])
    await request(app).delete(`/api/auth/identities/${id}`).set('Cookie', beas).set('X-Pumpernickel', '1').set('X-Pumpernickel-Person', bea).expect(404)
})

test('after a switch into the session, the password proves it: a login linked with it, begun after the switch, is linked', async () => {
  const { orm, app, ann } = await setUp()
  const password = 'ann has a long password'
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: await hashPassword(password) })
  const anns = await signedInCookie(orm, ann)
  await orm.em.fork().nativeUpdate(Session, { personId: ann }, { switchedInAt: new Date(Date.now() - 1000).toISOString() })
  provider.behave.user = cid
  expect((await begin(app, { intent: 'link' }, anns)).start.status).toBe(403) // not fresh any more
  expect((await flow(app, cid, { intent: 'link', password }, anns)).headers.location).toBe('/more/account?oidc=linked')
})
