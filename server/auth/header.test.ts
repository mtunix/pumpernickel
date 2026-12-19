// AUTH=header (header.ts): the trusted proxy's header, believed from its addresses only (never X-Forwarded-For's), new
// names made accounts, AUTH_ADMINS (also taking back an admin, never the last who came), the first admin taken over,
// disabled and deleted accounts refused, the routes of passwords and sessions not there, CSRF as everywhere.
import type { Express } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { runCli } from '../cli.ts'
import type { Orm } from '../platform/orm.ts'
import { userEm } from '../platform/owner.ts'
import { testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { putWeighIn } from '../body/weight.ts'
import { authSettings } from './settings.ts'
import { Device, Identity, Session } from './entities.ts'

afterEach(() => {
  vi.useRealTimers()
})

const proxy = { AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann@example.com' }

/** The app in header mode (env over proxy's), on a new database, and its log. */
async function setUp(env: Record<string, string> = {}, options: AppOptions = {}, database?: { orm: Orm }) {
  const { orm } = database ?? (await testDatabase())
  const logged: string[] = []
  const app = createApp(orm, {}, { auth: authSettings({ ...proxy, ...env }), rateLimit: { scale: 0 }, log: (line) => logged.push(line), ...options })
  return { orm, app, logged }
}

/** Requests through the proxy, as the person it names (writes are JSON, as the app's). */
function as(app: Express, name: string) {
  return {
    get: (path: string) => request(app).get(path).set('Remote-User', name),
    put: (path: string, body: object) => request(app).put(path).set('Remote-User', name).send(body),
    post: (path: string, body?: object) => request(app).post(path).set('Remote-User', name).set('X-Pumpernickel', '1').send(body),
  }
}

const users = async (orm: Orm) =>
  (await orm.em.fork().find(User, {}, { orderBy: { createdAt: 'asc', id: 'asc' } })).map((user) => `${user.username}:${user.role}`)

test('from an address not in AUTH_TRUSTED_PROXIES the header is ignored (X-Forwarded-For can’t say otherwise): 401, nothing made, one log line per address', async () => {
  // The proxy is 10.0.0.1; the test's requests come from 127.0.0.1. Even believing X-Forwarded-For (TRUST_PROXY), the
  // peer is the connection's.
  const { orm, app, logged } = await setUp({ AUTH_TRUSTED_PROXIES: '10.0.0.1' }, { trustProxy: true })
  await as(app, 'ann@example.com').get('/api/me').set('X-Forwarded-For', '10.0.0.1').expect(401, { error: 'Please sign in.' })
  await as(app, 'ann@example.com').get('/api/weight/2026-12-01').expect(401)
  await as(app, 'ann@example.com').put('/api/weights/2026-12-01', { kg: 80 }).set('X-Forwarded-For', '10.0.0.1').expect(401)
  expect(await users(orm)).toEqual(['admin:admin']) // (the first admin, as the migrations made it)
  expect(await orm.em.fork().count(Identity, {})).toBe(0)
  expect(logged).toHaveLength(1)
  expect(logged[0]).toMatch(
    /^AUTH=header: a request from 127\.0\.0\.1 did not come through a proxy in AUTH_TRUSTED_PROXIES, so its Remote-User header was ignored/,
  )
  expect(logged[0]).not.toContain('ann')
  // Pages and the healthcheck don't ask for anyone.
  await request(app).get('/api/health').expect(200)
  expect(logged).toHaveLength(1)
})

test('from the proxy: a new name gets an account (a member, its own start), the same one at every request; no cookie, no session', async () => {
  const { orm, app, logged } = await setUp()
  // No header from the proxy: nobody (and it says so once).
  await request(app).get('/api/me').expect(401)
  await request(app).get('/api/me').set('Remote-User', 'two, names').expect(401) // (a header sent twice)
  expect(logged).toEqual([expect.stringMatching(/^AUTH=header: the proxy at 127\.0\.0\.1 sent no Remote-User header; nobody is signed in/)])
  const first = await as(app, ' Bea ').get('/api/me').expect(200)
  expect(first.headers['set-cookie']).toBeUndefined()
  expect(first.body).toEqual({
    id: first.body.id,
    username: 'bea',
    displayName: 'bea',
    role: 'member',
    first: false,
    auth: 'header',
    methods: [],
    hasPassword: false,
    hasPin: false,
  })
  expect(logged[1]).toBe('AUTH=header: the proxy\'s "bea" came for the first time: a new account "bea" (a member).')
  expect((await as(app, 'BEA').get('/api/me').expect(200)).body.id).toBe(first.body.id)
  expect(await orm.em.fork().count(Session, {})).toBe(0)
  expect(await orm.em.fork().count(Device, {})).toBe(0)
  expect(await orm.em.fork().find(Identity, {}, { fields: ['provider', 'subject', 'personId', 'email'] })).toMatchObject([
    { provider: 'header', subject: 'bea', personId: first.body.id, email: null },
  ])
  expect(Date.now() - Date.parse((await orm.em.fork().findOneOrFail(User, { id: first.body.id })).lastSignInAt!)).toBeLessThan(60_000)
  // Their own start, and their own data.
  expect((await as(app, 'bea').get('/api/plans').expect(200)).body).toHaveLength(1)
  await as(app, 'bea').put('/api/weights/2026-12-01', { kg: 70 }).expect(200)
  expect((await as(app, 'cid').get('/api/weight/2026-12-01').expect(200)).body).toBeNull()
  expect((await as(app, 'bea').get('/api/weight/2026-12-01').expect(200)).body.weighIn).toBe(70)
  // Two first requests of a new name at once: one account.
  await Promise.all([as(app, 'dan').get('/api/me').expect(200), as(app, 'dan').get('/api/me').expect(200)])
  expect(await users(orm)).toEqual(['admin:admin', 'bea:member', 'cid:member', 'dan:member'])
})

test('names that are no username (e-mail addresses) get one made from them; one name is never another’s account', async () => {
  const { orm, app } = await setUp()
  const ann = (await as(app, 'Ann.B@Example.com').get('/api/me').expect(200)).body
  expect(ann.username).toBe('ann.b')
  // The name "ann.b" itself is someone else (the proxy says so): a username of its own, never Ann's account.
  const other = (await as(app, 'ann.b').get('/api/me').expect(200)).body
  expect(other.id).not.toBe(ann.id)
  expect(other.username).toBe('ann.b-2')
  const third = (await as(app, 'ann.b@example.org').get('/api/me').expect(200)).body
  expect(third.username).toBe('ann.b-3')
  expect((await as(app, 'ANN.B@example.COM').get('/api/me').expect(200)).body.id).toBe(ann.id)
  expect((await as(app, '+++@example.net').get('/api/me').expect(200)).body.username).toBe('person')
  const identities = await orm.em.fork().find(Identity, {}, { orderBy: { createdAt: 'asc' } })
  expect(identities.map((row) => [row.subject, row.email])).toEqual([
    ['ann.b@example.com', 'ann.b@example.com'],
    ['ann.b', null],
    ['ann.b@example.org', 'ann.b@example.org'],
    ['+++@example.net', '+++@example.net'],
  ])
})

test('the first admin (never claimed) becomes the first name of AUTH_ADMINS to come, with the data there was; not anyone else', async () => {
  const { orm } = await testDatabase()
  const first = await firstUserId(orm.em.fork())
  await putWeighIn(userEm(orm, first), '2026-12-01', 81) // the data of the install before
  const { app, logged } = await setUp({}, {}, { orm })
  // Someone not in AUTH_ADMINS first, also one whose name is the first admin's username: members of their own.
  expect((await as(app, 'cid').get('/api/me').expect(200)).body.role).toBe('member')
  const admin = (await as(app, 'admin').get('/api/me').expect(200)).body
  expect(admin).toMatchObject({ username: 'admin-2', role: 'member', first: false })
  expect((await as(app, 'admin').get('/api/weight/2026-12-01').expect(200)).body).toBeNull()
  // Then Ann (named in AUTH_ADMINS): the first admin, the same account, its data, and what the device kept (first).
  const ann = (await as(app, 'ann@example.com').get('/api/me').expect(200)).body
  expect(ann).toEqual({
    id: first,
    username: 'ann',
    displayName: 'Admin',
    role: 'admin',
    first: true,
    auth: 'header',
    methods: [],
    hasPassword: false,
    hasPin: false,
  })
  expect((await as(app, 'ann@example.com').get('/api/weight/2026-12-01').expect(200)).body.weighIn).toBe(81)
  expect(logged).toContain(
    'AUTH=header: the proxy\'s "ann@example.com" came for the first time: they are the first admin now ("ann", with the data there was).',
  )
  expect(await users(orm)).toEqual(['ann:admin', 'cid:member', 'admin-2:member'])
})

test('an account of before (AUTH=accounts) whose username is the name is theirs; a claimed first admin is not taken over', async () => {
  const { orm } = await testDatabase()
  const first = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: first }, { username: 'ann', passwordHash: 'scrypt$stand-in' }) // claimed
  const dan = await createUser(orm.em.fork(), { username: 'dan', displayName: 'Dan', role: 'member' })
  const { app } = await setUp({ AUTH_ADMINS: 'ann@example.com' }, {}, { orm })
  expect((await as(app, 'Dan').get('/api/me').expect(200)).body).toMatchObject({ id: dan, username: 'dan', displayName: 'Dan' })
  // Ann's account of before has the username "ann": the proxy's "ann" is it (and, not in AUTH_ADMINS but the only
  // admin who came, stays an admin for now); "ann@example.com" (named in AUTH_ADMINS) is not (no e-mail address is
  // matched to a username), and the first admin was claimed: a new admin.
  expect((await as(app, 'ann').get('/api/me').expect(200)).body).toMatchObject({ id: first, role: 'admin', first: true })
  const mail = (await as(app, 'ann@example.com').get('/api/me').expect(200)).body
  expect(mail).toMatchObject({ username: 'ann-2', role: 'admin', first: false })
})

test('AUTH_ADMINS at every request: named → admin, no longer named → member, but never while they are the last admin who came', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-17T10:00:00Z') })
  const { orm } = await testDatabase()
  // The first admin (Ann's, below) was made by the migrations at the real time, which may be later than this test's
  // clock: made an hour before it, so that the list's order (by creation) doesn't depend on when the test runs.
  await orm.em.fork().nativeUpdate(User, { id: await firstUserId(orm.em.fork()) }, { createdAt: '2026-12-17T09:00:00.000Z' })
  const before = await setUp({ AUTH_ADMINS: 'ann' }, {}, { orm })
  await as(before.app, 'ann').get('/api/me').expect(200) // the first admin
  vi.setSystemTime(new Date('2026-12-17T10:00:01Z')) // (Bea's account a second later: the list's order, by creation, is certain)
  await as(before.app, 'bea').get('/api/me').expect(200)
  // AUTH_ADMINS changed (a restart): Bea is named, Ann not; Ann is the only admin who came, so she stays one, for now.
  const { app, logged } = await setUp({ AUTH_ADMINS: 'bea, cid' }, {}, { orm })
  expect((await as(app, 'ann').get('/api/me').expect(200)).body.role).toBe('admin')
  expect((await as(app, 'ann').get('/api/me').expect(200)).body.role).toBe('admin')
  expect(logged.filter((line) => line.includes('stays an admin'))).toEqual([
    'AUTH=header: "ann" is not named in AUTH_ADMINS but stays an admin until another admin named there has come through the proxy (never no admin).',
  ])
  expect((await as(app, 'bea').get('/api/me').expect(200)).body.role).toBe('admin')
  expect(logged).toContain('AUTH=header: "bea" is an admin now (named in AUTH_ADMINS).')
  // Ann is tried again a minute later: a member now.
  expect((await as(app, 'ann').get('/api/me').expect(200)).body.role).toBe('admin')
  vi.setSystemTime(new Date('2026-12-17T10:01:01Z'))
  expect((await as(app, 'ann').get('/api/me').expect(200)).body.role).toBe('member')
  expect(logged).toContain('AUTH=header: "ann" is a member now (not named in AUTH_ADMINS).')
  // A role can't be changed in the app (AUTH_ADMINS decides); nor are there invites or reset links.
  const annId = (await as(app, 'ann').get('/api/me')).body.id
  const proxyRoles = { error: 'Who is an admin is set by AUTH_ADMINS on this server (AUTH=header), not here.' }
  await as(app, 'bea').put(`/api/admin/users/${annId}/role`, { role: 'admin' }).expect(409, proxyRoles)
  const proxyLinks = { error: 'The proxy in front of this server lets people in (AUTH=header): there are no invites or reset links.' }
  await as(app, 'bea').post('/api/admin/invites', { role: 'member' }).expect(409, proxyLinks)
  await as(app, 'bea').post(`/api/admin/users/${annId}/reset-link`).expect(409, proxyLinks)
  // The list of people, as in accounts mode; last sign-in = last request through the proxy (at most once a minute).
  const people = (await as(app, 'bea').get('/api/admin/users').expect(200)).body
  expect(people.map((person: { username: string; role: string; lastSignInAt: string }) => [person.username, person.role, person.lastSignInAt])).toEqual([
    ['ann', 'member', '2026-12-17T10:01:01.000Z'],
    ['bea', 'admin', '2026-12-17T10:01:01.000Z'],
  ])
})

test('a disabled or deleted account is refused whatever the header (403 with the reason), and gets no new account', async () => {
  const { orm, app } = await setUp({ AUTH_ADMINS: 'ann' })
  await as(app, 'ann').get('/api/me').expect(200)
  const bea = (await as(app, 'bea').get('/api/me').expect(200)).body.id
  await as(app, 'ann').post(`/api/admin/users/${bea}/disable`).expect(200)
  const disabled = { error: 'This account is disabled. Ask your admin.', reason: 'disabled' }
  await as(app, 'bea').get('/api/me').expect(403, disabled)
  await as(app, 'bea').put('/api/weights/2026-12-01', { kg: 70 }).expect(403, disabled)
  expect((await as(app, 'bea').get('/api/me').set('Accept-Language', 'de').expect(403)).body.error).toBe('Dieses Konto ist gesperrt. Frag deinen Admin.')
  await request(app).get('/api/auth/config').set('Remote-User', 'bea').expect(200, { auth: 'header', methods: [], setupPending: false })
  await as(app, 'ann').post(`/api/admin/users/${bea}/delete`).expect(200)
  await as(app, 'bea')
    .get('/api/me')
    .expect(403, { error: 'This account has been deleted: it is removed 30 days after that. Ask your admin if you want it back.', reason: 'deleted' })
  expect(await users(orm)).toEqual(['ann:admin', 'bea:member'])
  // The admin can't disable or delete themselves (as in accounts mode), and is the last admin who came.
  const ann = (await as(app, 'ann').get('/api/me')).body.id
  await as(app, 'ann').post(`/api/admin/users/${ann}/disable`).expect(409)
  // Deleting one's own account works (no password to give): refused from the next request on.
  await as(app, 'ann').post(`/api/admin/users/${bea}/restore`).expect(200)
  await as(app, 'ann').post(`/api/admin/users/${bea}/enable`).expect(200) // (disabled before the delete: still after the undo)
  await as(app, 'bea').post('/api/me/delete', {}).expect(200)
  await as(app, 'bea').get('/api/me').expect(403)
})

test('no sign-in, password, link or session routes (404, the proxy does that); the CLI makes no links', async () => {
  const { orm, app } = await setUp({ AUTH_ADMINS: 'ann' })
  await as(app, 'ann').get('/api/me').expect(200)
  const proxyOff = { error: 'The proxy in front of this server signs you in and out (AUTH=header).', reason: 'proxy' }
  await as(app, 'ann').post('/api/auth/login', { username: 'ann', password: 'whatever long' }).expect(404, proxyOff)
  await as(app, 'ann').post('/api/auth/logout').expect(404, proxyOff)
  await as(app, 'ann').post('/api/auth/link', { token: 'x' }).expect(404, proxyOff)
  await as(app, 'ann').get('/api/auth/invite?token=x').expect(404, proxyOff)
  await as(app, 'ann').post('/api/auth/invite', { token: 'x' }).expect(404, proxyOff)
  await as(app, 'ann').get('/api/auth/reset?token=x').expect(404, proxyOff)
  await as(app, 'ann').post('/api/auth/reset', { token: 'x' }).expect(404, proxyOff)
  await as(app, 'ann').post('/api/auth/password', { next: 'a new password' }).expect(404, proxyOff)
  await as(app, 'ann').get('/api/auth/sessions').expect(404, proxyOff)
  await as(app, 'ann').get('/api/auth/setup?token=x').expect(404)
  await as(app, 'ann').post('/api/auth/setup', { token: 'x' }).expect(404)
  expect(await orm.em.fork().count(Session, {})).toBe(0)
  expect(await runCli(['login-link', 'ann'], { ...proxy, DATABASE_URL: 'sqlite:///nonexistent/never-opened.db' })).toEqual({
    out: 'AUTH=header: the proxy in front signs people in, so there are no sign-in links.',
    code: 1,
  })
})

test('CSRF as in every mode: a change through the proxy is JSON (or says X-Pumpernickel: 1) and from this server’s pages', async () => {
  const { app } = await setUp({ AUTH_ADMINS: 'ann' })
  await as(app, 'ann').get('/api/me').expect(200)
  const form = request(app).put('/api/weights/2026-12-01').set('Remote-User', 'ann').set('Content-Type', 'text/plain').send('{"kg":80}')
  await form.expect(403, { error: 'A change needs Content-Type: application/json or the header X-Pumpernickel: 1.' })
  await as(app, 'ann').put('/api/weights/2026-12-01', { kg: 80 }).set('Origin', 'https://evil.example').expect(403)
  await as(app, 'ann').put('/api/weights/2026-12-01', { kg: 80 }).set('Host', 'pn.example').set('Origin', 'http://pn.example').expect(200)
  // The app's own header naming someone else (another person's page in a tab): 401, as in accounts mode.
  await as(app, 'ann').put('/api/weights/2026-12-02', { kg: 80 }).set('X-Pumpernickel-Person', 'someone-else').expect(401)
})
