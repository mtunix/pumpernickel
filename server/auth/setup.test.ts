// The first admin: the setup link printed at start, or ADMIN_USERNAME + ADMIN_PASSWORD (setup.ts, auth.routes.ts).
import request from 'supertest'
import { createApp } from '../app.ts'
import { longTest, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { createLink } from './links.ts'
import { useLink } from './redeem.ts'
import { verifyPassword } from './passwords.ts'
import { prepareAdmin } from './setup.ts'
import { authSettings } from './settings.ts'
import { Invite } from './entities.ts'

// Each password hashed or checked is ~80 ms of scrypt on a laptop, several times that on a Raspberry Pi.
vi.setConfig({ testTimeout: longTest(30_000) })

afterEach(() => {
  vi.useRealTimers()
})

/** A new database (its admin without a password), the app on it, and what start-up logs. */
async function fresh(env: Record<string, string> = {}) {
  const { orm } = await testDatabase()
  const settings = authSettings(env)
  const logged: string[] = []
  const app = createApp(orm, {}, { auth: settings, rateLimit: { scale: 0 }, log: (message) => logged.push(message) })
  const start = async () => {
    const lines: string[] = []
    await prepareAdmin(orm, settings, (message) => lines.push(message))
    return lines
  }
  return { orm, app, settings, logged, start }
}

const tokenIn = (line: string) => /token=([\w-]{43})\b/.exec(line)?.[1]
const claim = { username: 'Ann', displayName: '  Ann B.  ', password: 'a good long password' }

test('at start, while no admin can sign in: a setup link in the log, PUBLIC_URL in it; it claims the admin once, then setup is closed', async () => {
  const { orm, app, logged, start } = await fresh({ PUBLIC_URL: 'https://pumpernickel.example.com' })
  const [line] = await start()
  expect(line).toMatch(
    /^Setup: open https:\/\/pumpernickel\.example\.com\/setup\/admin\?token=[\w-]{43} to choose the admin's username and a password or a passkey \(valid 24 hours, once; a restart makes a new link\)\. The data already here becomes theirs\.$/,
  )
  const token = tokenIn(line)!
  expect(await orm.em.fork().count(Invite, { tokenHash: token })).toBe(0) // only its hash is stored
  const passkeys = { origin: 'https://pumpernickel.example.com' } // (PUBLIC_URL is https: passkeys are on)
  await request(app)
    .get('/api/auth/config')
    .expect(200, { auth: 'accounts', methods: ['password', 'passkey'], setupPending: true, passkeys })
  await request(app).get(`/api/auth/setup?token=${token}`).expect(200, { username: 'admin', displayName: 'Admin' })

  const admin = await firstUserId(orm.em.fork())
  const answer = await request(app)
    .post('/api/auth/setup')
    .send({ token, ...claim })
    .expect(200)
  expect(answer.body).toEqual({
    id: admin,
    username: 'ann',
    displayName: 'Ann B.',
    role: 'admin',
    first: true,
    auth: 'accounts',
    methods: ['password', 'passkey'],
    hasPassword: true,
    hasPin: false,
  })
  const cookie = String(answer.headers['set-cookie']).split(';')[0]
  expect((await request(app).get('/api/me').set('Cookie', cookie).expect(200)).body.username).toBe('ann')
  const user = await orm.em.fork().findOneOrFail(User, { id: admin })
  expect((await verifyPassword(user.passwordHash, claim.password)).ok).toBe(true)
  expect(logged).toEqual(['Setup: the admin "ann" was set up; the setup is closed.'])

  // Closed for good: the link, a new start, the routes.
  const closed = { error: 'The setup is done. Sign in instead.', reason: 'closed' }
  await request(app).get(`/api/auth/setup?token=${token}`).expect(404, closed)
  await request(app)
    .post('/api/auth/setup')
    .send({ token, ...claim, username: 'mallory' })
    .expect(404, closed)
  await request(app)
    .get('/api/auth/config')
    .expect(200, { auth: 'accounts', methods: ['password', 'passkey'], setupPending: false, passkeys })
  expect(await start()).toEqual([])
  expect(await orm.em.fork().count(Invite, {})).toBe(0)
  await request(app).post('/api/auth/login').send({ username: 'ann', password: claim.password }).expect(200)
})

test('a second start makes a new link: the one before stops working; without PUBLIC_URL the link says where the address goes', async () => {
  const { app, start } = await fresh()
  const [first] = await start()
  expect(first).toMatch(/^Setup: open http:\/\/<this server>\/setup\/admin\?token=/)
  const [second] = await start()
  expect(tokenIn(second)).not.toBe(tokenIn(first))
  await request(app)
    .get(`/api/auth/setup?token=${tokenIn(first)}`)
    .expect(404, { error: 'This link is not valid. Check that it was copied whole.', reason: 'unknown' })
  await request(app)
    .post('/api/auth/setup')
    .send({ token: tokenIn(first), ...claim })
    .expect(404)
  await request(app)
    .post('/api/auth/setup')
    .send({ token: tokenIn(second), ...claim })
    .expect(200)
})

test('the link works 24 hours', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T10:00:00Z') })
  const { app, start } = await fresh()
  const token = tokenIn((await start())[0])
  vi.setSystemTime(new Date('2026-12-18T09:59:00Z'))
  await request(app).get(`/api/auth/setup?token=${token}`).expect(200)
  vi.setSystemTime(new Date('2026-12-18T10:00:00Z'))
  await request(app).get(`/api/auth/setup?token=${token}`).expect(404, { error: 'This link has expired. Ask for a new one.', reason: 'expired' })
  await request(app)
    .post('/api/auth/setup')
    .send({ token, ...claim })
    .expect(404, { error: 'This link has expired. Ask for a new one.', reason: 'expired' })
})

test('what is typed is checked before the link is used: a mistake does not spend it; a taken username neither', async () => {
  const { orm, app, start } = await fresh()
  const token = tokenIn((await start())[0])
  const post = (body: object) =>
    request(app)
      .post('/api/auth/setup')
      .send({ token, ...claim, ...body })
  expect((await post({ password: 'too short' }).expect(400)).body).toEqual({ error: 'The password must be at least 10 characters long.' })
  expect((await post({ username: 'ann b' }).expect(400)).body.error).toMatch(/^The username can have only/)
  expect((await post({ username: '' }).expect(400)).body.error).toBe('The username must be 1 to 64 characters long.')
  expect((await post({ displayName: '   ' }).expect(400)).body.error).toBe('Enter a name to show, at most 100 characters.')
  expect((await post({ displayName: 'x'.repeat(101) }).expect(400)).body.error).toBe('Enter a name to show, at most 100 characters.')
  expect((await post({ password: 'zu kurz' }).set('Accept-Language', 'de').expect(400)).body.error).toBe('Das Passwort muss mindestens 10 Zeichen lang sein.')
  await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  expect((await post({ username: 'bea' }).expect(400)).body).toEqual({ error: 'This username is taken already. Pick another one.' })
  expect(await orm.em.fork().count(Invite, { usedAt: null })).toBe(1)
  await post({}).expect(200)
  await request(app)
    .post('/api/auth/setup')
    .send({ token: 'x', ...claim })
    .expect(404)
})

test('a link works once, also for two requests at the same time', async () => {
  const { orm } = await testDatabase()
  const admin = await firstUserId(orm.em.fork())
  const token = await createLink(orm.em.fork(), 'login', admin)
  const [one, two] = await Promise.all([useLink(orm.em.fork(), 'login', token), useLink(orm.em.fork(), 'login', token)])
  expect([one.ok, two.ok].sort()).toEqual([false, true])
  expect(await useLink(orm.em.fork(), 'login', token)).toEqual({ ok: false, problem: 'used' })
  expect(await useLink(orm.em.fork(), 'setup', token)).toEqual({ ok: false, problem: 'unknown' }) // a link of another kind
})

test('ADMIN_USERNAME + ADMIN_PASSWORD: the admin’s name and password at start, while it has none; never over one', async () => {
  const { orm, app, start } = await fresh({ ADMIN_USERNAME: 'Ann', ADMIN_PASSWORD: 'from the environment' })
  expect(await start()).toEqual(['The admin "ann" can sign in now, with ADMIN_PASSWORD (set because no admin had a password).'])
  expect(await orm.em.fork().count(Invite, {})).toBe(0) // no setup link
  await request(app).post('/api/auth/login').send({ username: 'ann', password: 'from the environment' }).expect(200)
  await request(app)
    .get('/api/auth/config')
    .expect(200, { auth: 'accounts', methods: ['password'], setupPending: false })

  // The next start with other values: the password stays.
  const lines: string[] = []
  await prepareAdmin(orm, authSettings({ ADMIN_USERNAME: 'ann', ADMIN_PASSWORD: 'another password here' }), (line) => lines.push(line))
  expect(lines).toEqual(['ADMIN_USERNAME and ADMIN_PASSWORD are not used: an admin can sign in already (a password set is never overwritten).'])
  await request(app).post('/api/auth/login').send({ username: 'ann', password: 'from the environment' }).expect(200)
  await request(app).post('/api/auth/login').send({ username: 'ann', password: 'another password here' }).expect(401)
})

test("ADMIN_USERNAME that is another person's name stops the start; nothing is changed", async () => {
  const { orm, start } = await fresh({ ADMIN_USERNAME: 'bea', ADMIN_PASSWORD: 'from the environment' })
  await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  await expect(start()).rejects.toThrow('ADMIN_USERNAME "bea" is another person\'s username already.')
  expect((await orm.em.fork().find(User, { passwordHash: { $ne: null } })).length).toBe(0)
})

test('AUTH=none: no setup link, nothing changed', async () => {
  const { orm, start } = await fresh({ AUTH: 'none' })
  expect(await start()).toEqual([])
  expect(await orm.em.fork().count(Invite, {})).toBe(0)
})
