// The admin's management of people (people.ts): admins only, nothing of anyone's data, the last-admin rule, invites,
// reset links, disabling, deleting and undoing it; sessions ended at once.
import type { Express } from 'express'
import request, { type Response } from 'supertest'
import { createApp } from '../app.ts'
import type { Orm } from '../platform/orm.ts'
import { signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User, type UserRow } from '../platform/users.ts'
import { makeApiToken } from './api-tokens.ts'
import { checkInvite, checkLink } from './links.ts'
import { hashPassword } from './passwords.ts'
import { keepDeletedMs } from './ending.ts'
import { changeAccounts, LastAdmin, oneAtATime } from './setup.ts'
import { authSettings } from './settings.ts'
import { ApiToken, Device, Invite, Session } from './entities.ts'

afterEach(() => {
  vi.useRealTimers()
})

/** The admin ann (with a password: she can sign in), the member bea; signed in each; the app, and its log. */
async function setUp(env: Record<string, string> = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: 'scrypt$stand-in' })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: 'scrypt$stand-in' })
  const logged: string[] = []
  const app = createApp(orm, {}, { auth: authSettings(env), rateLimit: { scale: 0 }, log: (line) => logged.push(line) })
  const cookies = { ann: await signedIn(orm, ann), bea: await signedIn(orm, bea) }
  return { orm, app, ann, bea, cookies, logged }
}

/** Whose each cookie of signedIn is: the person its page names. */
const whose = new Map<string, string>()

/** A session of userId (signedInCookie), remembered as theirs for as(). */
async function signedIn(orm: Orm, userId: string, now?: Date) {
  const cookie = await signedInCookie(orm, userId, now)
  whose.set(cookie, userId)
  return cookie
}

/**
 * A request as the person whose cookie it carries, from their page (X-Pumpernickel-Person, as the app sends it; writes
 * say X-Pumpernickel: 1, bodiless ones too).
 */
function as(app: Express, cookie: string) {
  const page = whose.has(cookie) ? { 'X-Pumpernickel-Person': whose.get(cookie)! } : {}
  return {
    get: (path: string) => request(app).get(path).set('Cookie', cookie).set(page),
    post: (path: string, body?: object) => request(app).post(path).set('Cookie', cookie).set(page).set('X-Pumpernickel', '1').send(body),
    put: (path: string, body?: object) => request(app).put(path).set('Cookie', cookie).set(page).set('X-Pumpernickel', '1').send(body),
    delete: (path: string) => request(app).delete(path).set('Cookie', cookie).set(page).set('X-Pumpernickel', '1'),
  }
}

/** The routes of the app under /api/admin, read from its router: "PUT /api/admin/users/:id/role". */
function adminRoutes(app: Express) {
  const stack = (app as unknown as { router: { stack: { route?: { path: unknown; methods: Record<string, boolean> } }[] } }).router.stack
  return stack.flatMap((layer) =>
    layer.route && String(layer.route.path).startsWith('/api/admin')
      ? Object.keys(layer.route.methods).map((method) => ({ method: method as 'get' | 'put' | 'post' | 'delete', path: String(layer.route!.path) }))
      : [],
  )
}

const user = (orm: Orm, id: string) => orm.em.fork().findOneOrFail(User, { id })

test('every route under /api/admin: a member gets 403 and changes nothing; with AUTH=none none is there (404)', async () => {
  const { orm, app, ann, bea, cookies } = await setUp()
  const routes = adminRoutes(app)
  expect(routes.map((route) => `${route.method.toUpperCase()} ${route.path}`).sort()).toEqual([
    'DELETE /api/admin/invites/:id',
    'GET /api/admin/invites',
    'GET /api/admin/users',
    'POST /api/admin/invites',
    'POST /api/admin/users/:id/delete',
    'POST /api/admin/users/:id/disable',
    'POST /api/admin/users/:id/enable',
    'POST /api/admin/users/:id/reset-link',
    'POST /api/admin/users/:id/restore',
    'PUT /api/admin/users/:id/role',
  ])
  const invite = (await as(app, cookies.ann).post('/api/admin/invites', { role: 'member' }).expect(201)).body.invite.id
  const before = { users: await orm.em.fork().find(User, {}, { orderBy: { username: 'asc' } }), invites: await orm.em.fork().count(Invite, {}) }
  for (const route of routes) {
    // The member's own id and the admin's, an open invite: what each route could act on.
    for (const id of [bea, ann, invite]) {
      const path = route.path.replace(':id', id)
      const answer = await as(app, cookies.bea)[route.method](path, { role: 'admin' })
      expect(answer.status, `${route.method} ${path}`).toBe(403)
      expect(answer.body).toEqual({ error: 'Only an admin can manage the people here.' })
    }
    // In other letters, with a trailing slash: the same check (it is on the prefix, as Express matches it).
    const odd = `${route.path.replace(':id', bea).replace('/api/admin', '/API/Admin')}/`
    expect((await as(app, cookies.bea)[route.method](odd, { role: 'admin' })).status, odd).toBe(403)
  }
  expect(await orm.em.fork().find(User, {}, { orderBy: { username: 'asc' } })).toEqual(before.users)
  expect(await orm.em.fork().count(Invite, {})).toBe(before.invites)
  await as(app, cookies.bea).put('/api/settings', { language: 'de-DE' }).expect(200)
  expect((await as(app, cookies.bea).get('/api/admin/users').expect(403)).body.error).toBe('Nur ein Admin kann die Personen hier verwalten.')

  const none = createApp(orm, {}, { auth: authSettings({ AUTH: 'none' }), rateLimit: { scale: 0 } })
  for (const route of routes) expect((await request(none)[route.method](route.path.replace(':id', bea)).set('X-Pumpernickel', '1')).status).toBe(404)
})

test('the list of people: their accounts only (no data, no counts), the admin asking marked', async () => {
  const { orm, app, ann, bea, cookies } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { lastSignInAt: '2026-12-16T20:00:00.000Z' })
  await as(app, cookies.bea).put('/api/weights/2026-12-01', { kg: 70 }).expect(200) // data of bea's: never in the list
  const list = (await as(app, cookies.ann).get('/api/admin/users').expect(200)).body
  const created = (id: string) => user(orm, id).then((row) => row.createdAt)
  expect(list).toEqual([
    {
      id: ann,
      username: 'ann',
      displayName: 'Ann',
      role: 'admin',
      createdAt: await created(ann),
      lastSignInAt: null,
      disabledAt: null,
      deleteAfter: null,
      you: true,
    },
    {
      id: bea,
      username: 'bea',
      displayName: 'Bea',
      role: 'member',
      createdAt: await created(bea),
      lastSignInAt: '2026-12-16T20:00:00.000Z',
      disabledAt: null,
      deleteAfter: null,
      you: false,
    },
  ])
})

test('invites: made with a role and a note, listed while open (never the link), withdrawn; the token never in the log', async () => {
  const { orm, app, cookies, logged } = await setUp({ PUBLIC_URL: 'https://pumpernickel.example' })
  const admin = as(app, cookies.ann)
  await admin.post('/api/admin/invites', { role: 'owner' }).expect(400, { error: 'role is admin or member.' })
  expect((await admin.post('/api/admin/invites', { role: 'member', note: 'x'.repeat(101) }).expect(400)).body.error).toBe(
    'The note can be at most 100 characters long.',
  )
  const made = (await admin.post('/api/admin/invites', { role: 'member', note: '  For Bea  ' }).expect(201)).body
  const token = made.link.match(/^https:\/\/pumpernickel\.example\/invite\?token=([\w-]{43})$/)?.[1]
  expect(token).toBeDefined()
  expect(made.invite).toEqual({
    id: expect.stringMatching(/^[0-9a-f]{64}$/),
    role: 'member',
    note: 'For Bea',
    createdAt: expect.any(String),
    expiresAt: expect.any(String),
    createdBy: 'ann',
  })
  expect(Date.parse(made.invite.expiresAt) - Date.parse(made.invite.createdAt)).toBe(7 * 86_400_000)
  const second = (await admin.post('/api/admin/invites', { role: 'admin' }).expect(201)).body.invite
  const open = (await admin.get('/api/admin/invites').expect(200)).body
  expect(open.map((invite: { role: string }) => invite.role).sort()).toEqual(['admin', 'member'])
  expect(JSON.stringify(open)).not.toContain(token)

  await admin.delete(`/api/admin/invites/${made.invite.id}`).expect(204)
  expect(await checkInvite(orm.em.fork(), token)).toEqual({ ok: false, problem: 'unknown' })
  await admin.delete(`/api/admin/invites/${made.invite.id}`).expect(404, { error: 'There is no such invite: it was used or withdrawn, or it has expired.' })
  await admin.delete('/api/admin/invites/not-an-id').expect(404)
  expect((await admin.get('/api/admin/invites').expect(200)).body).toEqual([second])
  // Expired: no longer listed.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse(second.expiresAt) })
  expect((await admin.get('/api/admin/invites').expect(200)).body).toEqual([])
  vi.useRealTimers()

  expect(logged).toEqual(['People: "ann" made an invite (member).', 'People: "ann" made an invite (admin).', 'People: "ann" withdrew an invite.'])
  for (const line of logged) expect(line).not.toContain(token)
})

test('the list of invites has only those that work: none of an admin who no longer is one', async () => {
  const { orm, app, bea, cookies } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { role: 'admin' })
  await as(app, cookies.ann).post('/api/admin/invites', { role: 'member', note: 'for dee' }).expect(201)
  const { link } = (await as(app, cookies.bea).post('/api/admin/invites', { role: 'member', note: 'for eli' }).expect(201)).body
  const listed = async () =>
    (await as(app, cookies.ann).get('/api/admin/invites').expect(200)).body.map((invite: { note: string; createdBy: string }) => [
      invite.note,
      invite.createdBy,
    ])
  expect((await listed()).sort()).toEqual([
    ['for dee', 'ann'],
    ['for eli', 'bea'],
  ])
  await as(app, cookies.ann).put(`/api/admin/users/${bea}/role`, { role: 'member' }).expect(200)
  await request(app)
    .get(`/api/auth/invite?token=${link.split('token=')[1]}`)
    .expect(404)
  expect(await listed()).toEqual([['for dee', 'ann']])
})

test('a reset link: for a person, a day, once; not for a disabled one, nor without password sign-in or passkeys', async () => {
  const { orm, app, bea, cookies, logged } = await setUp()
  const admin = as(app, cookies.ann)
  const made = (await admin.post(`/api/admin/users/${bea}/reset-link`).expect(200)).body
  const token = made.link.match(/^\/reset\?token=([\w-]{43})$/)?.[1] // (no PUBLIC_URL: the page adds its own address)
  expect(await checkLink(orm.em.fork(), 'reset', token)).toEqual({ ok: true, personId: bea })
  expect(Date.parse(made.expiresAt) - Date.now()).toBeGreaterThan(86_400_000 - 60_000)
  expect(Date.parse(made.expiresAt) - Date.now()).toBeLessThanOrEqual(86_400_000)
  expect(logged).toEqual(['People: "ann" made a reset link for "bea".'])
  await admin.post('/api/admin/users/00000000-0000-4000-8000-000000000000/reset-link').expect(404, { error: 'There is no such person.' })
  await admin.post('/api/admin/users/bea/reset-link').expect(404)

  await admin.post(`/api/admin/users/${bea}/disable`).expect(200)
  expect(await checkLink(orm.em.fork(), 'reset', token)).toEqual({ ok: false, problem: 'unknown' }) // ended with the sessions
  await admin.post(`/api/admin/users/${bea}/reset-link`).expect(409, { error: 'This account is disabled: enable it first.' })

  // (PASSWORD_LOGIN=false without another way in can't start: the settings made here as if it could.)
  const off = createApp(orm, {}, { auth: { ...authSettings({}), passwordLogin: false }, rateLimit: { scale: 0 } })
  await as(off, cookies.ann).post(`/api/admin/users/${bea}/reset-link`).expect(403)
  await as(off, cookies.ann).post('/api/admin/invites', { role: 'member' }).expect(403)
  // PASSWORD_LOGIN=false with passkeys: invites and reset links (completed with a passkey: passkeys.test.ts).
  const passkeys = createApp(orm, {}, { auth: authSettings({ PASSWORD_LOGIN: 'false', PUBLIC_URL: 'https://pn.example' }), rateLimit: { scale: 0 } })
  await admin.post(`/api/admin/users/${bea}/enable`).expect(200)
  const anns = await signedIn(orm, (await orm.em.fork().findOneOrFail(User, { username: 'ann' })).id)
  expect((await as(passkeys, anns).post(`/api/admin/users/${bea}/reset-link`).expect(200)).body.link).toMatch(/^https:\/\/pn\.example\/reset\?token=[\w-]{43}$/)
  expect((await as(passkeys, anns).post('/api/admin/invites', { role: 'member' }).expect(201)).body.link).toMatch(
    /^https:\/\/pn\.example\/invite\?token=[\w-]{43}$/,
  )
})

test("a reset link (for anyone, oneself too) and an invite need a sign-in within 15 minutes, or the admin's password where it is a way in; else 403 reauth", async () => {
  const { orm, app, ann, bea, logged } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: await hashPassword('ann has a long password') })
  const old = as(app, await signedIn(orm, ann, new Date(Date.now() - 16 * 60_000)))
  const wrong = { error: 'The current password is wrong.' }
  for (const password of [undefined, 'not her password']) {
    await old.post('/api/admin/invites', { role: 'member', password }).expect(403, wrong)
    await old.post(`/api/admin/users/${bea}/reset-link`, { password }).expect(403, wrong)
    await old.post(`/api/admin/users/${ann}/reset-link`, { password }).expect(403, wrong)
  }
  expect(await orm.em.fork().count(Invite, {})).toBe(0)
  expect(logged).toEqual([])
  await old.post('/api/admin/invites', { role: 'member', password: 'ann has a long password' }).expect(201)
  await old.post(`/api/admin/users/${bea}/reset-link`, { password: 'ann has a long password' }).expect(200)
  // No password that is a way in (a passkey or a login of the provider only): sign in again first.
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: null })
  const reauth = { error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.', reason: 'reauth' }
  await old.post('/api/admin/invites', { role: 'member' }).expect(403, reauth)
  await old.post(`/api/admin/users/${bea}/reset-link`).expect(403, reauth)
  // Signed in just now: nothing asked.
  const fresh = as(app, await signedIn(orm, ann))
  await fresh.post('/api/admin/invites', { role: 'member' }).expect(201)
  await fresh.post(`/api/admin/users/${bea}/reset-link`).expect(200)
})

test("a reset link and an invite only from the admin's own page (as adding a passkey): a request naming nobody is 401 person", async () => {
  const { orm, app, ann, bea, logged } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: await hashPassword('ann has a long password') })
  const fresh = await signedInCookie(orm, ann)
  const post = (path: string, body: object) => request(app).post(path).set('Cookie', fresh).set('X-Pumpernickel', '1').send(body)
  for (const [path, body] of [
    ['/api/admin/invites', { role: 'member' }],
    [`/api/admin/users/${bea}/reset-link`, {}],
    [`/api/admin/users/${bea}/reset-link`, { password: 'not her password' }], // (no password checked: nothing counted)
  ] as const)
    expect((await post(path, body).expect(401)).body).toEqual({ error: expect.any(String), reason: 'person' })
  expect(await orm.em.fork().count(Invite, {})).toBe(0)
  expect(logged).toEqual([])
  await post('/api/admin/invites', { role: 'member' }).set('X-Pumpernickel-Person', ann).expect(201)
})

test('roles: make admin, make member; never no admin who can sign in (also not oneself, the last)', async () => {
  const { orm, app, ann, bea, cookies, logged } = await setUp()
  const admin = as(app, cookies.ann)
  const lastAdmin = { error: 'Then nobody could sign in as an admin. Make someone else an admin first.' }
  await admin.put(`/api/admin/users/${ann}/role`, { role: 'member' }).expect(409, lastAdmin)
  await admin.put(`/api/admin/users/${bea}/role`, { role: 'owner' }).expect(400)
  expect((await admin.put(`/api/admin/users/${bea}/role`, { role: 'admin' }).expect(200)).body).toMatchObject({ id: bea, role: 'admin', you: false })
  expect(logged).toEqual(['People: "ann" made "bea" an admin.'])
  // Bea can sign in (a password): Ann may step down; then Bea is the last.
  expect((await admin.put(`/api/admin/users/${ann}/role`, { role: 'member' }).expect(200)).body).toMatchObject({ role: 'member', you: true })
  await admin.get('/api/admin/users').expect(403) // a member now
  const beaAdmin = as(app, cookies.bea)
  await beaAdmin.put(`/api/admin/users/${bea}/role`, { role: 'member' }).expect(409, lastAdmin)
  // An admin without a password can't sign in: no help.
  const cid = await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'admin' })
  await beaAdmin.put(`/api/admin/users/${bea}/role`, { role: 'member' }).expect(409, lastAdmin)
  // Nor a disabled one.
  await orm.em.fork().nativeUpdate(User, { id: cid }, { passwordHash: 'scrypt$stand-in', disabledAt: '2026-12-01T00:00:00.000Z' })
  await beaAdmin.put(`/api/admin/users/${bea}/role`, { role: 'member' }).expect(409, lastAdmin)
  expect((await user(orm, bea)).role).toBe('admin')
})

test('two admins demoting each other at the same time: one of them is left', async () => {
  const { orm, app, ann, bea, cookies } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { role: 'admin' })
  const [one, two] = await Promise.all([
    as(app, cookies.ann).put(`/api/admin/users/${bea}/role`, { role: 'member' }),
    as(app, cookies.bea).put(`/api/admin/users/${ann}/role`, { role: 'member' }),
  ])
  // The second is refused by the rule (409), or, once the first is done, as a member (403).
  expect([
    [200, 403],
    [200, 409],
  ]).toContainEqual([one.status, two.status].sort())
  expect((await orm.em.fork().find(User, { role: 'admin' })).length).toBe(1)
})

test('disabling: signed out everywhere at once, API tokens deleted, can’t sign in; enabling again (the tokens stay gone); never oneself, never the last admin', async () => {
  const { orm, app, ann, bea, cookies, logged } = await setUp()
  const admin = as(app, cookies.ann)
  const phone = await signedIn(orm, bea)
  await as(app, phone).get('/api/me').expect(200)
  const script = { Authorization: `Bearer ${(await makeApiToken(orm.em.fork(), bea, { name: 'A script', scope: 'write' })).token}` }
  const anns = await makeApiToken(orm.em.fork(), ann, { name: 'Ann’s', scope: 'read' })
  await request(app).get('/api/me').set(script).expect(200)
  const disabled = (await admin.post(`/api/admin/users/${bea}/disable`).expect(200)).body
  expect(disabled.disabledAt).toEqual(expect.any(String))
  expect(disabled.deleteAfter).toBeNull()
  expect(await orm.em.fork().count(Session, { personId: bea })).toBe(0)
  expect((await orm.em.fork().find(ApiToken, {})).map((token) => token.id)).toEqual([anns.row.id]) // hers at once; not another's
  // Both of her devices: nobody active on them from their next request.
  for (const cookie of [cookies.bea, phone]) await as(app, cookie).get('/api/me').expect(401)
  expect((await orm.em.fork().find(Device, { activePersonId: bea })).length).toBe(0)
  // Disabling again keeps the first moment.
  expect((await admin.post(`/api/admin/users/${bea}/disable`).expect(200)).body.disabledAt).toBe(disabled.disabledAt)

  await admin.post(`/api/admin/users/${ann}/disable`).expect(409, { error: 'Not your own account here: you delete it under More → Account.' })
  // Another admin can't disable the last one either.
  const cid = await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'admin' })
  await as(app, await signedIn(orm, cid))
    .post(`/api/admin/users/${ann}/disable`)
    .expect(409, { error: 'Then nobody could sign in as an admin. Make someone else an admin first.' })
  expect((await user(orm, ann)).disabledAt).toBeNull()

  expect((await admin.post(`/api/admin/users/${bea}/enable`).expect(200)).body).toMatchObject({ disabledAt: null, deleteAfter: null })
  await request(app).get('/api/me').set(script).expect(401) // enabled again: her token doesn't come back
  expect(logged).toEqual(['People: "ann" disabled "bea".', 'People: "ann" disabled "bea".', 'People: "ann" enabled "bea".'])
})

test('deleting: disabled now, removed after 30 days, signed out everywhere, API tokens deleted; undoing it within them; enable is not undo', async () => {
  const { orm, app, ann, bea, cookies, logged } = await setUp()
  const admin = as(app, cookies.ann)
  const script = { Authorization: `Bearer ${(await makeApiToken(orm.em.fork(), bea, { name: 'A script', scope: 'write' })).token}` }
  const deleted = (await admin.post(`/api/admin/users/${bea}/delete`).expect(200)).body
  expect(Date.parse(deleted.deleteAfter) - Date.parse(deleted.disabledAt)).toBe(keepDeletedMs)
  expect(keepDeletedMs).toBe(30 * 86_400_000)
  await as(app, cookies.bea).get('/api/me').expect(401)
  expect(await orm.em.fork().count(ApiToken, { personId: bea })).toBe(0)
  // A second delete keeps the first date; enable is refused (undo is restore).
  expect((await admin.post(`/api/admin/users/${bea}/delete`).expect(200)).body.deleteAfter).toBe(deleted.deleteAfter)
  await admin.post(`/api/admin/users/${bea}/enable`).expect(409, { error: 'This account is deleted: undo the delete instead.' })
  await admin.post(`/api/admin/users/${ann}/delete`).expect(409)
  expect((await admin.post(`/api/admin/users/${bea}/restore`).expect(200)).body).toMatchObject({ disabledAt: null, deleteAfter: null })
  await request(app).get('/api/me').set(script).expect(401) // undone: her token doesn't come back
  await admin.post(`/api/admin/users/${bea}/restore`).expect(409, { error: 'This account is not deleted.' })
  // A disabled person deleted: the moment they were disabled stays.
  await admin.post(`/api/admin/users/${bea}/disable`).expect(200)
  const before = (await user(orm, bea)).disabledAt
  expect((await admin.post(`/api/admin/users/${bea}/delete`).expect(200)).body.disabledAt).toBe(before)
  // Undone: as before the delete, disabled still (since then).
  expect((await admin.post(`/api/admin/users/${bea}/restore`).expect(200)).body).toMatchObject({ disabledAt: before, deleteAfter: null })
  await admin.post(`/api/admin/users/${bea}/delete`).expect(200)
  expect(logged).toEqual([
    'People: "ann" deleted "bea" (removed in 30 days).',
    'People: "ann" deleted "bea" (removed in 30 days).',
    'People: "ann" undid the delete of "bea".',
    'People: "ann" disabled "bea".',
    'People: "ann" deleted "bea" (removed in 30 days).',
    'People: "ann" undid the delete of "bea".',
    'People: "ann" deleted "bea" (removed in 30 days).',
  ])
})

test('a change that waited for another one acts on the person as they are then', async () => {
  const { orm, app, bea, cookies } = await setUp()
  /** Sends change while another holds the turn; once it had time to load bea, meanwhile happens, and it goes on. */
  async function after(meanwhile: Partial<UserRow>, change: () => PromiseLike<Response>) {
    let go = () => {}
    const turn = oneAtATime(() => new Promise<void>((resolve) => (go = resolve)))
    const answer = Promise.resolve(change())
    await new Promise((resolve) => setTimeout(resolve, 200))
    await orm.em.fork().nativeUpdate(User, { id: bea }, meanwhile)
    go()
    await turn
    return answer
  }
  const [hourAgo, inAMonth] = [new Date(Date.now() - 3_600_000).toISOString(), new Date(Date.now() + keepDeletedMs).toISOString()]

  // An admin deletes the disabled bea, another enables her: not enabled with a day of removal, but refused.
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: hourAgo })
  const enabled = await after({ deleteAfter: inAMonth }, () => as(app, cookies.ann).post(`/api/admin/users/${bea}/enable`))
  expect(enabled.status).toBe(409)
  expect((await user(orm, bea)).disabledAt).toBe(hourAgo)

  // An admin disables bea as she deletes her account: undoing the delete leaves her disabled.
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: null, deleteAfter: null, passwordHash: await hashPassword('right password 123') })
  const deleted = await after({ disabledAt: hourAgo }, () => as(app, cookies.bea).post('/api/me/delete', { password: 'right password 123' }))
  expect(deleted.status).toBe(200)
  await as(app, cookies.ann).post(`/api/admin/users/${bea}/restore`).expect(200)
  expect(await user(orm, bea)).toMatchObject({ disabledAt: hourAgo, deleteAfter: null })
})

test('account changes run one at a time: two that each leave the other admin, at once, can’t both be done', async () => {
  const { orm, ann, bea } = await setUp()
  await orm.em.fork().nativeUpdate(User, { id: bea }, { role: 'admin' })
  const demote = (id: string) => changeAccounts(orm.em.fork(), authSettings({}), (tx) => tx.nativeUpdate(User, { id }, { role: 'member' }))
  const results = await Promise.allSettled([demote(ann), demote(bea)])
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected'])
  expect(results.find((result) => result.status === 'rejected')?.reason).toBeInstanceOf(LastAdmin)
  expect((await orm.em.fork().find(User, { role: 'admin' })).length).toBe(1)
})
