// Personal API tokens (api-tokens.ts) at the route seam, AUTH=accounts unless said: a Bearer token is its person's,
// never anyone else's and never the device cookie's; refused (401 token) when wrong, malformed, revoked, expired or its
// person disabled; a read token only reads; only the routes on the allowlist answer a token (a walk of the Express
// app's routes, as routes.test.ts walks them for the 401), never the instance's; last use written at most once a
// minute; AUTH=none and AUTH=header don't look at the header. At the module: requireAdmin, and a token's end as
// makeApiToken stores it and resolveToken reads it.
import { RequestContext } from '@mikro-orm/core'
import type { Express, Request, Response } from 'express'
import request from 'supertest'
import { createApp, type AppOptions } from '../app.ts'
import { userEm } from '../platform/owner.ts'
import { appWithoutLogin, longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { makeApiToken, resolveToken } from './api-tokens.ts'
import { requireAdmin } from './guards.ts'
import { setAuthOf } from './sessions.ts'
import { authSettings } from './settings.ts'
import { ApiToken, Device, Session } from './entities.ts'

// The walk of the routes sends some 600 requests (as routes.test.ts's).
vi.setConfig({ testTimeout: longTest(30_000) })

afterEach(() => {
  vi.useRealTimers()
})

const refused = { error: 'This API token is not valid: it is wrong, revoked or expired.', reason: 'token' }
const outOfScope = { error: "An API token can't do this: use the app for it.", reason: 'token-scope' }
const readOnly = { error: 'This API token can only read.', reason: 'read-only' }
const noSuchFood = 'No such food.'

/** No call to another server in these tests (the food routes' live lookups). */
const offline = (async () => {
  throw new Error('offline')
}) as typeof fetch

/** The admin ann and the member bea, each with a food of their own; the app (AUTH=accounts). */
async function setUp(options: AppOptions = {}) {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann' })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const app = createApp(orm, { fetch: offline }, { rateLimit: { scale: 0 }, ...options })
  const foods: Record<string, number> = {}
  for (const [name, id] of [
    ['Ann’s oats', ann],
    ['Bea’s skyr', bea],
  ]) {
    const answer = await request(app)
      .post('/api/your-foods')
      .set('Cookie', await signedInCookie(orm, id))
      .send({ name, unit: 'g', nutrients: { kcal: 100 } })
      .expect(201)
    foods[name] = answer.body.foodId
  }
  const token = async (personId: string, scope: 'read' | 'write' = 'write', expiresAt?: string) =>
    (await makeApiToken(orm.em.fork(), personId, { name: 'A script', scope, expiresAt })).token
  return { orm, app, ann, bea, foods, token }
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })
const names = (body: { name: string }[]) => body.map((food) => food.name)

test('a token is its person’s: their data, read and written, never another’s', async () => {
  const { app, bea, foods, token } = await setUp()
  const beas = bearer(await token(bea))
  expect((await request(app).get('/api/me').set(beas).expect(200)).body).toMatchObject({ id: bea, username: 'bea' })
  expect(names((await request(app).get('/api/your-foods').set(beas).expect(200)).body)).toEqual(['Bea’s skyr'])
  await request(app).get(`/api/your-foods/${foods['Ann’s oats']}`).set(beas).expect(404)
  await request(app)
    .put(`/api/your-foods/${foods['Ann’s oats']}`)
    .set(beas)
    .send({ name: 'Taken', unit: 'g', nutrients: { kcal: 1 } })
    .expect(404)
  await request(app)
    .post('/api/your-foods')
    .set(beas)
    .send({ name: 'Bea’s oats', unit: 'g', nutrients: { kcal: 370 } })
    .expect(201)
  expect(names((await request(app).get('/api/your-foods').set(beas).expect(200)).body).sort()).toEqual(['Bea’s oats', 'Bea’s skyr'])
})

test('a wrong, malformed, revoked or expired token: 401 token, with or without a cookie (its person’s or another’s); an expired one is deleted', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00.000Z') })
  const { orm, app, ann, bea, token } = await setUp()
  const revoked = await token(bea)
  await orm.em.fork().nativeDelete(ApiToken, {})
  const expired = await token(bea, 'write', '2026-12-20T10:00:00.000Z') // at now: ended
  const live = (await token(bea)).slice(3)
  const headers = [
    `Bearer pn_${'A'.repeat(43)}`, // no such token
    `Bearer ${live}`, // without its prefix
    `Bearer pn_${live}x`,
    `Bearer pn_${live.slice(1)}`,
    `Bearer pn_${live.slice(0, 42)}!`,
    `Bearer xx_${live}`,
    'Bearer',
    'Bearer  ',
    `Bearer ${revoked}`,
    `Bearer ${expired}`,
    `bearer ${revoked}`, // the scheme in any case (RFC 7235)
    `BEARER ${revoked}`,
  ]
  for (const header of headers)
    for (const cookie of [undefined, await signedInCookie(orm, bea), await signedInCookie(orm, ann)]) {
      const call = request(app).get('/api/me').set('Authorization', header)
      expect((await (cookie ? call.set('Cookie', cookie) : call)).body, `${header} ${cookie ? 'with a cookie' : ''}`).toEqual(refused)
      expect((await request(app).get('/api/me').set('Authorization', header)).status).toBe(401)
    }
  // Also where nobody needs to be signed in: a refused token is never the cookie's.
  const cookie = await signedInCookie(orm, ann)
  await request(app).post('/api/auth/logout').set('Cookie', cookie).set('Authorization', `Bearer ${revoked}`).set('X-Pumpernickel', '1').expect(401, refused)
  await request(app).get('/api/me').set('Cookie', cookie).expect(200)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(1) // the expired one went when it was presented; the live one stays
  vi.setSystemTime(new Date('2026-12-20T09:59:59.999Z'))
  const later = await token(bea, 'write', '2026-12-20T10:00:00.000Z')
  await request(app).get('/api/me').set(bearer(later)).expect(200) // a millisecond before its end
})

test('a token wins over a cookie: the request is the token’s person’s, and the cookie’s session is not touched or switched', async () => {
  const { orm, app, ann, bea, token } = await setUp()
  const lastWeek = new Date(Date.now() - 7 * 86_400_000)
  const cookie = await signedInCookie(orm, ann, lastWeek)
  const beas = bearer(await token(bea))
  const before = { sessions: await orm.em.fork().find(Session, {}), devices: await orm.em.fork().find(Device, {}) }
  expect((await request(app).get('/api/me').set('Cookie', cookie).set(beas).expect(200)).body.id).toBe(bea)
  expect(names((await request(app).get('/api/your-foods').set(beas).set('Cookie', cookie).expect(200)).body)).toEqual(['Bea’s skyr'])
  // The routes of the cookie's device are closed to it: no signing out, no switching, no sessions listed.
  await request(app).post('/api/auth/logout').set('Cookie', cookie).set(beas).set('X-Pumpernickel', '1').expect(403, outOfScope)
  await request(app).post('/api/auth/switch').set('Cookie', cookie).set(beas).send({ userId: null }).expect(403, outOfScope)
  await request(app).get('/api/auth/sessions').set('Cookie', cookie).set(beas).expect(403, outOfScope)
  expect(await orm.em.fork().find(Session, {})).toEqual(before.sessions)
  expect(await orm.em.fork().find(Device, {})).toEqual(before.devices)
  // Two Authorization headers, another scheme first: the token still counts (no header order lets the cookie answer).
  const both = request(app)
    .get('/api/me')
    .set('Cookie', cookie)
    .set({ Authorization: ['Basic YW5uOnB3', beas.Authorization] })
  expect((await both.expect(200)).body.id).toBe(bea)
  // Two tokens: refused.
  await request(app)
    .get('/api/me')
    .set({ Authorization: [beas.Authorization, `Bearer ${await token(ann)}`] })
    .expect(401, refused)
})

test('another scheme (Basic, from a proxy in front) is no token: the cookie answers, or nobody', async () => {
  const { orm, app, ann } = await setUp()
  const basic = { Authorization: 'Basic YW5uOnNlY3JldA==' }
  expect(
    (
      await request(app)
        .get('/api/me')
        .set(basic)
        .set('Cookie', await signedInCookie(orm, ann))
        .expect(200)
    ).body.id,
  ).toBe(ann)
  await request(app).get('/api/me').set(basic).expect(401, { error: 'Please sign in.' })
  await request(app).get('/api/me').set('Authorization', 'Bearerpn_x').expect(401, { error: 'Please sign in.' }) // (no scheme of ours)
})

test('a disabled or deleted person’s token: 401 token, and it is deleted', async () => {
  const { orm, app, bea, token } = await setUp()
  const beas = bearer(await token(bea))
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: '2026-12-01T00:00:00.000Z' })
  await request(app).get('/api/me').set(beas).expect(401, refused)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: null })
  await request(app).get('/api/me').set(beas).expect(401, refused) // (enabled again: the token is gone)
  const again = bearer(await token(bea))
  await orm.em.fork().nativeUpdate(User, { id: bea }, { disabledAt: '2026-12-01T00:00:00.000Z', deleteAfter: '2026-12-31T00:00:00.000Z' })
  await request(app).get('/api/your-foods').set(again).expect(401, refused)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
})

test('a read token reads (GET, HEAD) and changes nothing: 403 read-only, on the allowlist and off it', async () => {
  const { app, bea, foods, token } = await setUp()
  const reads = bearer(await token(bea, 'read'))
  const skyr = foods['Bea’s skyr']
  await request(app).get(`/api/your-foods/${skyr}`).set(reads).expect(200)
  await request(app).head('/api/your-foods').set(reads).expect(200)
  await request(app)
    .post('/api/your-foods')
    .set(reads)
    .send({ name: 'New', unit: 'g', nutrients: { kcal: 1 } })
    .expect(403, readOnly)
  await request(app)
    .put(`/api/your-foods/${skyr}`)
    .set(reads)
    .send({ name: 'Renamed', unit: 'g', nutrients: { kcal: 1 } })
    .expect(403, readOnly)
  await request(app).delete(`/api/your-foods/${skyr}`).set(reads).set('X-Pumpernickel', '1').expect(403, readOnly)
  await request(app).put('/api/weights/2026-12-01').set(reads).send({ kg: 60 }).expect(403, readOnly)
  await request(app).options('/api/your-foods').set(reads).expect(403, readOnly)
  await request(app).get('/api/weights').set(reads).expect(403, outOfScope)
  expect(names((await request(app).get('/api/your-foods').set(reads).expect(200)).body)).toEqual(['Bea’s skyr'])
})

test('an admin’s token can’t change the instance: 403', async () => {
  const { app, ann, token } = await setUp()
  const anns = bearer(await token(ann))
  await request(app).put('/api/foods/country').set(anns).send({ country: 'US' }).expect(403)
  await request(app).post('/api/foods/import').set(anns).set('X-Pumpernickel', '1').expect(403)
  await request(app).get('/api/admin/users').set(anns).expect(403)
})

test('requireAdmin refuses a token’s request, its person an admin', async () => {
  const { orm, ann } = await setUp()
  const answered: { status?: number; body?: unknown } = {}
  const res = {
    status: (status: number) => ((answered.status = status), res),
    json: (body: unknown) => void (answered.body = body),
  } as unknown as Response
  const req = {} as Request
  setAuthOf(req, { token: { tokenId: crypto.randomUUID(), userId: ann, scope: 'write' } })
  const next = vi.fn()
  await RequestContext.create(userEm(orm, ann), () => requireAdmin(req, res, next))
  expect(next).not.toHaveBeenCalled()
  expect(answered).toEqual({ status: 403, body: { error: 'Only an admin can change this, as it is the same for everyone here.' } })
})

test('makeApiToken keeps the end as an ISO time in UTC, and refuses one that is no time or not in the years 0 to 9999', async () => {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  const made = await makeApiToken(orm.em.fork(), ann, { name: 'A script', scope: 'read', expiresAt: '2027-06-01T02:00:00+02:00' })
  expect(made.row.expiresAt).toBe('2027-06-01T00:00:00.000Z')
  expect((await orm.em.fork().findOneOrFail(ApiToken, { id: made.row.id })).expiresAt).toBe('2027-06-01T00:00:00.000Z')
  // (Stored so, its text sorts as the time does: the hourly pruning compares the text, sessions.ts pruneSignIns.)
  for (const expiresAt of ['soon', '', '2027-13-01T00:00:00Z', '+010000-01-01T00:00:00.000Z', '-000001-01-01T00:00:00.000Z'])
    await expect(makeApiToken(orm.em.fork(), ann, { name: 'A script', scope: 'read', expiresAt }), expiresAt).rejects.toThrow(/end/)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(1)
})

test('resolveToken refuses a token whose stored end is no time (fails closed) and deletes it', async () => {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  for (const expiresAt of ['soon', '']) {
    const { token, row } = await makeApiToken(orm.em.fork(), ann, { name: 'A script', scope: 'write' })
    await orm.em.fork().nativeUpdate(ApiToken, { id: row.id }, { expiresAt })
    expect(await resolveToken(orm.em.fork(), token), JSON.stringify(expiresAt)).toEqual({ refused: 'token' })
  }
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
})

test('GET /api/me/token: the token asking describes itself; a session’s request 404', async () => {
  const { orm, app, bea } = await setUp()
  const { token, row } = await makeApiToken(orm.em.fork(), bea, { name: 'Claude on the laptop', scope: 'read', expiresAt: '2027-06-01T00:00:00.000Z' })
  expect((await request(app).get('/api/me/token').set(bearer(token)).expect(200)).body).toEqual({
    id: row.id,
    name: 'Claude on the laptop',
    scope: 'read',
    createdAt: row.createdAt,
    expiresAt: '2027-06-01T00:00:00.000Z',
  })
  await request(app)
    .get('/api/me/token')
    .set('Cookie', await signedInCookie(orm, bea))
    .expect(404, { error: 'This request was not made with an API token.' })
})

test('last use is written on first use, then at most once a minute', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-01T10:00:00Z') })
  const { orm, app, bea, token } = await setUp()
  const beas = bearer(await token(bea))
  const lastUsed = async () => (await orm.em.fork().findOneOrFail(ApiToken, { personId: bea })).lastUsedAt
  expect(await lastUsed()).toBeNull()
  vi.setSystemTime(new Date('2026-05-01T10:00:30Z'))
  await request(app).get('/api/me').set(beas).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:00:30.000Z')
  vi.setSystemTime(new Date('2026-05-01T10:01:29Z'))
  await request(app).get('/api/me').set(beas).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:00:30.000Z')
  vi.setSystemTime(new Date('2026-05-01T10:01:30Z'))
  await request(app).get('/api/your-foods').set(beas).expect(200)
  expect(await lastUsed()).toBe('2026-05-01T10:01:30.000Z')
})

test('AUTH=none and AUTH=header: a Bearer header changes nothing', async () => {
  const { orm } = await testDatabase()
  const admin = await firstUserId(orm.em.fork())
  const { token } = await makeApiToken(orm.em.fork(), admin, { name: 'A script', scope: 'read' })
  const open = appWithoutLogin(orm)
  for (const header of [`Bearer ${token}`, `Bearer pn_${'A'.repeat(43)}`, 'Bearer nonsense']) {
    expect((await request(open).get('/api/me').set('Authorization', header).expect(200)).body.id).toBe(admin)
    await request(open).put('/api/weights/2026-12-01').set('Authorization', header).send({ kg: 80 }).expect(200)
    await request(open).get('/api/me/token').set('Authorization', header).expect(404)
  }
  const proxied = createApp(
    orm,
    {},
    {
      auth: authSettings({ AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann@example.com' }),
      rateLimit: { scale: 0 },
      log: () => {},
    },
  )
  for (const header of [`Bearer ${token}`, 'Bearer nonsense']) {
    const answer = await request(proxied).get('/api/me').set('Remote-User', 'ann@example.com').set('Authorization', header).expect(200)
    expect(answer.body.id).toBe(admin) // (the proxy's admin took over the first admin)
    await request(proxied).put('/api/weights/2026-12-01').set('Remote-User', 'ann@example.com').set('Authorization', header).send({ kg: 80 }).expect(200)
    await request(proxied).get('/api/me').set('Authorization', header).expect(401, { error: 'Please sign in.' })
  }
})

/** The routes of the app, as Express has them: "GET /api/weights" (as routes.test.ts reads them). */
function routesOf(app: Express) {
  const stack = (app as unknown as { router: { stack: { route?: { path: unknown; methods: Record<string, boolean> } }[] } }).router.stack
  return stack.flatMap((layer) =>
    layer.route && typeof layer.route.path === 'string'
      ? Object.keys(layer.route.methods).map((method) => ({ method, path: layer.route!.path as string, name: `${method.toUpperCase()} ${layer.route!.path}` }))
      : [],
  )
}

/** The routes a token may reach (docs/reference.md, "API tokens"): every other route answers it 403 token-scope. */
const tokenRoutes = [
  'GET /api/me',
  'GET /api/me/token',
  'GET /api/foods/search',
  'GET /api/foods/ref/:id',
  'GET /api/your-foods',
  'POST /api/your-foods',
  'GET /api/your-foods/:id',
  'PUT /api/your-foods/:id',
  'DELETE /api/your-foods/:id',
  'GET /api/recipes',
  'POST /api/recipes',
  'GET /api/recipes/:id',
  'PUT /api/recipes/:id',
  'GET /api/combos',
  'POST /api/combos',
  'GET /api/combos/suggestions',
  'GET /api/combos/:id',
  'PUT /api/combos/:id',
  'DELETE /api/combos/:id',
  'GET /api/meals',
  'PUT /api/meals',
  'GET /api/days/:date/diary',
  'POST /api/days/:date/diary',
  'POST /api/days/:date/diary/copy',
  'POST /api/days/:date/diary/combo',
  'GET /api/diary/suggestions',
  'PUT /api/diary/:id',
  'DELETE /api/diary/:id',
  'GET /api/days/:date/status',
]

test('a write token reaches only the routes on the allowlist, also with the path in other letters or a trailing slash: every other answers 403 token-scope', async () => {
  const { orm, app, ann, token } = await setUp()
  const anns = bearer(await token(ann)) // (an admin's: the admin's routes are closed too)
  const routes = routesOf(app)
  expect(
    tokenRoutes.filter((name) => !routes.some((route) => route.name === name)),
    'allowed routes that are no route',
  ).toEqual([])
  const sessions = await orm.em.fork().count(Session, {})
  for (const route of routes) {
    const path = route.path.replace(/:\w+/g, '1')
    for (const variant of [path, path.toUpperCase(), `${path}/`]) {
      const answer = await request(app)[route.method as 'get'](variant).set(anns).set('X-Pumpernickel', '1').send({})
      if (tokenRoutes.includes(route.name)) expect(answer.body?.reason, `${route.name} as ${variant}: ${answer.status}`).not.toBe('token-scope')
      else expect({ status: answer.status, body: answer.body }, `${route.name} as ${variant}`).toEqual({ status: 403, body: outOfScope })
    }
  }
  expect(await orm.em.fork().count(Session, {})).toBe(sessions)
})

test('the allowlist matches whole paths, as Express does: no prefix, other method, other segment, encoding or traversal gets past it', async () => {
  const { orm, app, bea, foods, token } = await setUp()
  const beas = bearer(await token(bea))
  const attempts: [method: 'get' | 'put' | 'post' | 'delete', path: string][] = [
    ['get', '/api/me/tokens'],
    ['post', '/api/me/tokens'],
    ['put', '/api/me'],
    ['put', '/api/me/pin'],
    ['delete', '/api/me/pin'],
    ['post', '/api/me/delete'],
    ['post', '/api/me/token'],
    ['delete', '/api/me/token'],
    ['get', '/api/your-foodsx'],
    ['get', '/api/your-foods1'],
    ['get', `/api/your-foods/${foods['Bea’s skyr']}/x`],
    ['get', '/api/your-foods%2F1'],
    ['put', '/api/me%2Fpin'],
    ['put', '/api/your-foods/../me/pin'],
    ['put', '/api/your-foods/1/../../me/pin'],
    ['put', '/api/me/./pin'],
    ['put', '/api/me/pin/'],
    ['put', '/API/ME/PIN'],
    ['get', '/api/me//'],
    ['get', '/api//me'],
    ['get', '/api/%6De'],
    ['get', '/api/me;x'],
    ['get', '/api/weights?x=/api/me'],
    ['get', '/api/export.json'],
    ['get', '/api/health'],
  ]
  for (const [method, path] of attempts) {
    const answer = await request(app)[method](path).set(beas).send({ pin: '1234' })
    expect({ status: answer.status, body: answer.body }, `${method.toUpperCase()} ${path}`).toEqual({ status: 403, body: outOfScope })
  }
  // Outside /api nothing answers a token; a path Express routes to an allowed route is that route (an id, not a path).
  for (const path of ['//api/me/pin', '/./api/me/pin']) expect((await request(app).put(path).set(beas).send({ pin: '1234' })).status, path).toBe(404)
  await request(app).put('/api/your-foods/..%2F..%2Fme%2Fpin').set(beas).send({ pin: '1234' }).expect(404, { error: noSuchFood })
  expect((await request(app).get('/API/ME/').set(beas).expect(200)).body.hasPin).toBe(false)
  expect((await orm.em.fork().findOneOrFail(User, { id: bea })).switchPinHash).toBeNull()
})
