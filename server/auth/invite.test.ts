// An admin's invite and reset link, used (auth.routes.ts): a new person with the invite's role, their own start, signed
// in; a new password that ends every other session. Each link once, until it expires; fields checked before it is
// spent. And what a disabled or deleted person hears when signing in (only after the right password).
import request from 'supertest'
import { createApp } from '../app.ts'
import { userEm } from '../platform/owner.ts'
import { longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { Plan } from '../training/entities.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { createInvite, createLink, linkLifetimeMs } from './links.ts'
import { hashPassword, verifyPassword } from './passwords.ts'
import { authSettings } from './settings.ts'
import { Invite, Session } from './entities.ts'

// Each password hashed or checked is ~80 ms of scrypt on a laptop, several times that on a Raspberry Pi.
vi.setConfig({ testTimeout: longTest(30_000) })

afterEach(() => {
  vi.useRealTimers()
})

const password = 'right password 123'

/** The admin ann (password `password`), the app on the database (AUTH=accounts), and its log. */
async function setUp() {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: await hashPassword(password) })
  const logged: string[] = []
  const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: (line) => logged.push(line) })
  return { orm, app, ann, logged }
}

const cookieOf = (answer: request.Response) =>
  ([] as string[])
    .concat(answer.headers['set-cookie'] ?? [])
    .find((value) => value.startsWith('pn_device='))
    ?.split(';')[0] ?? ''

const bea = { username: ' Bea ', displayName: ' Bea ', password: 'beas password 1' }

test('an invite: GET says its role; POST makes the person with it, signed in, with their own first plan; once', async () => {
  const { orm, app, ann, logged } = await setUp()
  const { token } = await createInvite(orm.em.fork(), { role: 'member', note: 'For Bea', createdBy: ann })
  expect((await request(app).get(`/api/auth/invite?token=${token}`).expect(200)).body).toEqual({ role: 'member' })

  const answer = await request(app)
    .post('/api/auth/invite')
    .send({ token, ...bea })
    .expect(200)
  const id = answer.body.id
  expect(answer.body).toEqual({
    id,
    username: 'bea',
    displayName: 'Bea',
    role: 'member',
    first: false,
    auth: 'accounts',
    methods: ['password'],
    hasPassword: true,
    hasPin: false,
  })
  const cookie = cookieOf(answer)
  expect((await request(app).get('/api/me').set('Cookie', cookie).expect(200)).body.username).toBe('bea')
  const row = await orm.em.fork().findOneOrFail(User, { id })
  expect((await verifyPassword(row.passwordHash, bea.password)).ok).toBe(true)
  expect(row.lastSignInAt).toEqual(expect.any(String))
  expect((await orm.em.fork().findOneOrFail(Session, { personId: id })).method).toBe('invite')
  expect((await orm.em.fork().findOneOrFail(Invite, { kind: 'invite' })).personId).toBe(id) // who it made
  expect(await userEm(orm, id).count(Plan, {})).toBe(1) // what every person starts with (db.ts startUser)
  // Her setup is still to come; her data is her own (empty).
  expect((await request(app).get('/api/setup').set('Cookie', cookie).expect(200)).body.needed).toBe(true)
  expect(logged).toEqual(['Invite used: "bea" joined as a member.'])
  for (const line of logged) expect(line).not.toContain(token)

  await request(app).get(`/api/auth/invite?token=${token}`).expect(404, { error: 'This link has been used already. Each link works once.', reason: 'used' })
  await request(app)
    .post('/api/auth/invite')
    .send({ token, ...bea, username: 'bea2' })
    .expect(404)
  expect(await orm.em.fork().count(User, {})).toBe(2)
})

test('an admin’s invite makes an admin; two people with one invite at the same time: one of them', async () => {
  const { orm, app, ann } = await setUp()
  const { token } = await createInvite(orm.em.fork(), { role: 'admin', note: null, createdBy: ann })
  const [one, two] = await Promise.all([
    request(app)
      .post('/api/auth/invite')
      .send({ token, ...bea, username: 'bea' }),
    request(app)
      .post('/api/auth/invite')
      .send({ token, ...bea, username: 'cid' }),
  ])
  expect([one.status, two.status].sort()).toEqual([200, 404])
  expect((one.status === 200 ? one : two).body.role).toBe('admin')
  expect(await orm.em.fork().count(User, {})).toBe(2)
})

test('an invite: a field wrong, or a username taken (in the request’s language), leaves it usable; expired, withdrawn, unknown: 404', async () => {
  const { orm, app, ann } = await setUp()
  const { token } = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: ann })
  const post = (fields: object) =>
    request(app)
      .post('/api/auth/invite')
      .send({ token, ...bea, ...fields })
  expect((await post({ password: 'short' }).expect(400)).body.error).toBe('The password must be at least 10 characters long.')
  expect((await post({ username: 'B e a' }).expect(400)).body.error).toMatch(/^The username can have only/)
  expect((await post({ displayName: '' }).expect(400)).body.error).toBe('Enter a name to show, at most 100 characters.')
  expect((await post({ username: 'ANN' }).expect(400)).body).toEqual({ error: 'This username is taken already. Pick another one.' })
  expect((await post({ username: 'ann' }).set('Accept-Language', 'de').expect(400)).body.error).toBe(
    'Diesen Benutzernamen hat schon jemand. Wähl einen anderen.',
  )
  expect(await orm.em.fork().count(Invite, { usedAt: null })).toBe(1)
  // Only someone with an invite learns whether a username is taken: without one, the link is refused first.
  await request(app)
    .post('/api/auth/invite')
    .send({ ...bea, username: 'ann', token: 'x'.repeat(43) })
    .expect(404, { error: 'This link is not valid. Check that it was copied whole.', reason: 'unknown' })
  await request(app)
    .post('/api/auth/invite')
    .send({ ...bea, username: 'ann' })
    .expect(404)

  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + linkLifetimeMs.invite })
  await post({}).expect(404, { error: 'This link has expired. Ask for a new one.', reason: 'expired' })
  vi.useRealTimers()
  await post({}).expect(200)
})

test('a reset link: GET says whose; POST sets the password, every other session ends, signed in here; once', async () => {
  const { orm, app, ann, logged } = await setUp()
  const beaId = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member', passwordHash: await hashPassword('forgotten password') })
  const devices = [await signedInCookie(orm, beaId), await signedInCookie(orm, beaId)]
  const old = await createLink(orm.em.fork(), 'login', beaId) // (an unused sign-in link: ends too)
  const token = await createLink(orm.em.fork(), 'reset', beaId, new Date(), ann)
  expect((await request(app).get(`/api/auth/reset?token=${token}`).expect(200)).body).toEqual({ username: 'bea', displayName: 'Bea' })

  expect((await request(app).post('/api/auth/reset').send({ token, password: 'short' }).expect(400)).body.error).toBe(
    'The password must be at least 10 characters long.',
  )
  const answer = await request(app).post('/api/auth/reset').send({ token, password: 'beas new password' }).expect(200)
  expect(answer.body).toMatchObject({ id: beaId, username: 'bea' })
  for (const cookie of devices) await request(app).get('/api/me').set('Cookie', cookie).expect(401)
  await request(app).get('/api/me').set('Cookie', cookieOf(answer)).expect(200)
  expect((await orm.em.fork().find(Session, { personId: beaId })).map((row) => row.method)).toEqual(['reset'])
  expect(await orm.em.fork().count(Invite, { personId: beaId, usedAt: null })).toBe(0)
  await request(app).post('/api/auth/link').send({ token: old }).expect(404)
  await request(app).post('/api/auth/login').send({ username: 'bea', password: 'forgotten password' }).expect(401)
  await request(app).post('/api/auth/login').send({ username: 'bea', password: 'beas new password' }).expect(200)
  expect(logged).toEqual(['Reset link used: "bea" set a new password.'])

  await request(app)
    .post('/api/auth/reset')
    .send({ token, password: 'another new one' })
    .expect(404, { error: 'This link has been used already. Each link works once.', reason: 'used' })
})

test('a reset link: expired, or its person disabled since: 404, nothing changed', async () => {
  const { orm, app, ann } = await setUp()
  const beaId = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const token = await createLink(orm.em.fork(), 'reset', beaId, new Date(), ann)
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + linkLifetimeMs.reset })
  await request(app)
    .post('/api/auth/reset')
    .send({ token, password: 'beas new password' })
    .expect(404, { error: 'This link has expired. Ask for a new one.', reason: 'expired' })
  vi.useRealTimers()
  await orm.em.fork().nativeUpdate(User, { id: beaId }, { disabledAt: new Date().toISOString() })
  await request(app).get(`/api/auth/reset?token=${token}`).expect(404, { error: 'This link is not valid. Check that it was copied whole.', reason: 'unknown' })
  await request(app).post('/api/auth/reset').send({ token, password: 'beas new password' }).expect(404)
  expect((await orm.em.fork().findOneOrFail(User, { id: beaId })).passwordHash).toBeNull()
})

test('signing in disabled or deleted: said so only after the right password; a wrong one gets the usual answer', async () => {
  const { orm, app } = await setUp()
  const beaId = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member', passwordHash: await hashPassword(password) })
  await orm.em.fork().nativeUpdate(User, { id: beaId }, { disabledAt: new Date().toISOString() })
  const login = (secret: string) => request(app).post('/api/auth/login').send({ username: 'bea', password: secret })
  await login('wrong password').expect(401, { error: 'Wrong username or password.' })
  expect((await login(password).expect(403)).body).toEqual({ error: 'This account is disabled. Ask your admin.', reason: 'disabled' })
  await orm.em.fork().nativeUpdate(User, { id: beaId }, { deleteAfter: new Date(Date.now() + 86_400_000).toISOString() })
  await login('wrong password').expect(401, { error: 'Wrong username or password.' })
  expect((await login(password).expect(403)).body).toEqual({
    error: 'This account has been deleted: it is removed 30 days after that. Ask your admin if you want it back.',
    reason: 'deleted',
  })
  expect((await login(password).set('Accept-Language', 'de').expect(403)).body.error).toBe(
    'Dieses Konto wurde gelöscht: Es wird 30 Tage danach entfernt. Frag deinen Admin, wenn du es zurückhaben willst.',
  )
  expect(await orm.em.fork().count(Session, {})).toBe(0)
})

test('the invite and reset routes: 404 with AUTH=none (nobody signs in)', async () => {
  const { orm } = await setUp()
  const none = createApp(orm, {}, { auth: authSettings({ AUTH: 'none' }), rateLimit: { scale: 0 } })
  for (const path of ['/api/auth/invite', '/api/auth/reset']) {
    await request(none).get(`${path}?token=x`).expect(404)
    await request(none).post(path).send({}).expect(404)
  }
})
