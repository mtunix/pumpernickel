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
import { startUser } from '../start.ts'
import { IdempotencyKey } from '../platform/idempotency.ts'
import { userEm } from '../platform/owner.ts'
import { appWithoutLogin, longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { makeApiToken, resolveToken } from './api-tokens.ts'
import { hashPassword } from './passwords.ts'
import { requireAdmin } from './guards.ts'
import { setAuthOf } from './request-auth.ts'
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

/**
 * Training, on Wednesday 23 December: Bea's first plan, her exercise Dips (made in the app: a token can't make one)
 * and Ann's holiday from today; Bea's write and read tokens.
 */
async function training() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00') })
  const set = await setUp()
  const { orm, app, ann, bea, token } = set
  await startUser(userEm(orm, bea)) // her first plan, as accepting an invite makes it
  const dips = (
    await request(app)
      .post('/api/exercises')
      .set('Cookie', await signedInCookie(orm, bea))
      .send({ name: 'Dips', groupIds: [] })
      .expect(201)
  ).body.id as number
  const annsHoliday = (
    await request(app)
      .post('/api/holidays')
      .set('Cookie', await signedInCookie(orm, ann))
      .send({ startsOn: '2026-12-23', endsOn: '2026-12-30' })
      .expect(201)
  ).body.id as number
  return { ...set, dips, annsHoliday, writes: bearer(await token(bea)), reads: bearer(await token(bea, 'read')) }
}

test('a write token logs its person’s training and plans their holiday; another’s holiday is none of its (404)', async () => {
  const { app, dips, annsHoliday, writes } = await training()
  const day = '/api/days/2026-12-23'
  await request(app).put(`${day}/exercises/${dips}`).set(writes).send({ setsDone: 1 }).expect(204)
  await request(app).put(`${day}/exercises/${dips}/sets/1`).set(writes).send({ reps: 15 }).expect(204)
  const holiday = (await request(app).post('/api/holidays').set(writes).send({ startsOn: '2026-12-23', endsOn: '2026-12-30' }).expect(201)).body
  await request(app).put(`/api/holidays/${holiday.id}/apart/${dips}`).set(writes).set('X-Pumpernickel', '1').expect(204)
  expect((await request(app).get(day).set(writes).expect(200)).body).toMatchObject({
    holiday: { id: holiday.id, apart: [dips] },
    entries: [{ exerciseId: dips, setsDone: 1, extra: true, apart: true, details: [{ setNumber: 1, reps: 15 }] }],
  })
  for (const method of ['put', 'delete'] as const)
    await request(app)[method](`/api/holidays/${annsHoliday}/apart/${dips}`).set(writes).set('X-Pumpernickel', '1').expect(404)
  await request(app).put(`/api/holidays/${annsHoliday}`).set(writes).send({ startsOn: '2027-01-01', endsOn: '2027-01-02' }).expect(404)
  await request(app).delete(`/api/holidays/${annsHoliday}`).set(writes).set('X-Pumpernickel', '1').expect(404)
})

test('a token reaches none of another person’s training: their plan, its entries and order, their exercise in a day', async () => {
  const { orm, app, ann, dips, writes } = await training()
  const anns = await signedInCookie(orm, ann)
  const pistols = (await request(app).post('/api/exercises').set('Cookie', anns).send({ name: 'Pistols', groupIds: [] }).expect(201)).body.id
  const [annsPlan] = (await request(app).get('/api/plans').set('Cookie', anns).expect(200)).body
  const entry = { weekday: 3, sets: '3', reps: '5', notes: '' }
  const annsEntry = (
    await request(app)
      .post('/api/plan')
      .set('Cookie', anns)
      .send({ ...entry, planId: annsPlan.id, exerciseId: pistols })
      .expect(201)
  ).body
  const annsWeek = async () => (await request(app).get(`/api/plan?plan=${annsPlan.id}`).set('Cookie', anns).expect(200)).body
  const before = await annsWeek()
  const noPlan = { error: 'There is no such plan.' }
  const noExercise = { error: 'There is no such exercise.' }
  // Her plan is none of Bea's.
  await request(app).get(`/api/plan?plan=${annsPlan.id}`).set(writes).expect(404, noPlan)
  await request(app)
    .post('/api/plan')
    .set(writes)
    .send({ ...entry, planId: annsPlan.id, exerciseId: dips })
    .expect(404, noPlan)
  await request(app)
    .put(`/api/plans/${annsPlan.id}/days/3/order`)
    .set(writes)
    .send({ entryIds: [annsEntry.id] })
    .expect(404, noPlan)
  // Her entry: changed and deleted as none (404; a delete is 204 either way).
  await request(app)
    .put(`/api/plan/${annsEntry.id}`)
    .set(writes)
    .send({ ...entry, exerciseId: dips })
    .expect(404, { error: 'There is no such plan entry.' })
  await request(app).delete(`/api/plan/${annsEntry.id}`).set(writes).set('X-Pumpernickel', '1').expect(204)
  expect(await annsWeek()).toEqual(before)
  // Her exercise copied, her group in a new one: none of Bea's, nothing made.
  const hamstrings = (await request(app).post('/api/groups').set('Cookie', anns).send({ name: 'Hamstrings' }).expect(201)).body.id
  await request(app).post(`/api/exercises/${pistols}/copy`).set(writes).send({ name: 'Pistols' }).expect(404, { error: 'There is no such exercise.' })
  await request(app)
    .post('/api/exercises')
    .set(writes)
    .send({ name: 'Nordic curls', groupIds: [hamstrings] })
    .expect(400, { error: 'There is no such muscle group.' })
  expect((await request(app).get('/api/exercises').set(writes).expect(200)).body.map((exercise: { name: string }) => exercise.name)).toEqual(['Dips'])
  // Her exercise in Bea's day, or in Bea's plan: no exercise of Bea's, or nothing written.
  const day = '/api/days/2026-12-23'
  await request(app).put(`${day}/exercises/${pistols}`).set(writes).send({ setsDone: 1 }).expect(400, noExercise)
  await request(app).put(`${day}/exercises/${pistols}/skip`).set(writes).set('X-Pumpernickel', '1').expect(400, noExercise)
  await request(app).put(`${day}/efforts/${pistols}`).set(writes).send({ rpe: 5 }).expect(400, { error: 'There is no such exercise.' })
  await request(app).put(`${day}/exercises/${pistols}/sets/1`).set(writes).send({ reps: 5 }).expect(204)
  await request(app)
    .post('/api/plan')
    .set(writes)
    .send({ ...entry, exerciseId: pistols })
    .expect(400, noExercise)
  const holiday = (await request(app).post('/api/holidays').set(writes).send({ startsOn: '2027-02-01', endsOn: '2027-02-07' }).expect(201)).body
  await request(app)
    .put(`/api/holidays/${holiday.id}/apart/${pistols}`)
    .set(writes)
    .set('X-Pumpernickel', '1')
    .expect(404, { error: 'There is no such exercise.' })
  expect((await request(app).get('/api/holidays').set(writes).expect(200)).body).toMatchObject([{ id: holiday.id, apart: [] }])
  expect((await request(app).get(`/api/exercises/${pistols}/sessions`).set(writes).expect(200)).body).toEqual([])
  expect((await request(app).get(day).set(writes).expect(200)).body.entries).toEqual([])
  expect((await request(app).get(`/api/exercises/${pistols}/sessions`).set('Cookie', anns).expect(200)).body).toEqual([]) // nothing of hers written
})

test('a write token changes and links none of another person’s exercises, nor their gym (404), and changes its own person’s settings only', async () => {
  const { orm, app, ann, dips, writes } = await training()
  const anns = await signedInCookie(orm, ann)
  const pistols = (await request(app).post('/api/exercises').set('Cookie', anns).send({ name: 'Pistols', groupIds: [] }).expect(201)).body
  const gym = (
    await request(app)
      .post('/api/gyms')
      .set('Cookie', anns)
      .send({ name: 'Boulder hall', colours: [{ name: 'Yellow', swatch: 'yellow' }] })
      .expect(201)
  ).body
  const settings = (await request(app).get('/api/settings').set('Cookie', anns).expect(200)).body
  const change = { name: 'Mine now', groupIds: [], measure: 'reps', archived: true }
  await request(app).put(`/api/exercises/${pistols.id}`).set(writes).send(change).expect(404)
  await request(app).put(`/api/exercises/${pistols.id}/library`).set(writes).send({ libraryId: 'pistol-squat' }).expect(404)
  await request(app)
    .put(`/api/gyms/${gym.id}`)
    .set(writes)
    .send({ ...gym, name: 'Mine now' })
    .expect(404)
  await request(app)
    .put('/api/settings')
    .set(writes)
    .send({ equipment: ['bands'] })
    .expect(200)
  expect((await request(app).get('/api/exercises').set('Cookie', anns).expect(200)).body).toEqual([pistols])
  expect((await request(app).get('/api/gyms').set('Cookie', anns).expect(200)).body).toEqual([gym])
  expect((await request(app).get('/api/settings').set('Cookie', anns).expect(200)).body).toEqual(settings)
  // Its own person's: changed. Deleting one stays closed.
  await request(app).put(`/api/exercises/${dips}`).set(writes).send({ name: 'Ring dips', groupIds: [], measure: 'reps', archived: false }).expect(200)
  await request(app).delete(`/api/exercises/${dips}`).set(writes).set('X-Pumpernickel', '1').expect(403, outOfScope)
})

test('a write token follows a skill and moves its step in its own person’s plan, and starts, moves and deletes no plan otherwise; a read token does neither', async () => {
  const { orm, app, ann, writes, reads } = await training()
  const anns = await signedInCookie(orm, ann)
  const seenByAnn = async () => {
    const answers = []
    for (const path of ['/api/skills', '/api/plans', '/api/exercises']) answers.push((await request(app).get(path).set('Cookie', anns).expect(200)).body)
    return answers
  }
  const before = await seenByAnn()
  const skill = '/api/skills/front-lever'
  const step = { to: 'tuck-front-lever', weekdays: [3] }
  await request(app).put(`${skill}/followed`).set(reads).set('X-Pumpernickel', '1').expect(403, readOnly)
  await request(app).post(`${skill}/step`).set(reads).send(step).expect(403, readOnly)
  await request(app).put(`${skill}/followed`).set(writes).set('X-Pumpernickel', '1').expect(204)
  const { planId } = (await request(app).post(`${skill}/step`).set(writes).send(step).expect(200)).body
  expect((await request(app).get(skill).set(reads).expect(200)).body).toMatchObject({
    followed: true,
    step: 'tuck-front-lever',
    steps: [{ planned: [3] }, {}, {}, {}, {}],
  })
  expect(await seenByAnn()).toEqual(before)
  await request(app).post('/api/plans').set(writes).send({ startsOn: '2027-01-04', note: '' }).expect(403, outOfScope)
  await request(app).put(`/api/plans/${planId}`).set(writes).send({ note: 'Mine now' }).expect(403, outOfScope)
  await request(app).delete(`/api/plans/${planId}`).set(writes).set('X-Pumpernickel', '1').expect(403, outOfScope)
})

test('a read token reaches every training read; a training write is read-only to it as any change is (403)', async () => {
  const { app, dips, reads, writes } = await training()
  const day = '/api/days/2026-12-23'
  await request(app).put(`${day}/exercises/${dips}`).set(writes).send({ setsDone: 1 }).expect(204)
  for (const path of [
    day,
    '/api/exercises',
    `/api/exercises/${dips}/sessions`,
    '/api/groups',
    '/api/bands',
    '/api/gyms',
    '/api/records',
    '/api/plans',
    '/api/plan',
    '/api/holidays',
    '/api/skills',
    '/api/skills/front-lever',
    '/api/weeks/2026-12-23',
    '/api/check-in/2026-12-23',
    '/api/settings',
  ])
    await request(app).get(path).set(reads).expect(200)
  // (Read-only is checked before the routes on the list: these writes show it holds for them too.)
  await request(app).put(`${day}/exercises/${dips}`).set(reads).send({ setsDone: 3 }).expect(403, readOnly)
  await request(app).post('/api/exercises').set(reads).send({ name: 'Nordic curls', groupIds: [] }).expect(403, readOnly)
  await request(app).post(`/api/exercises/${dips}/copy`).set(reads).send({ name: 'Ring dips' }).expect(403, readOnly)
  expect((await request(app).get('/api/exercises').set(reads)).body.map((exercise: { name: string }) => exercise.name)).toEqual(['Dips'])
  expect((await request(app).get(day).set(reads)).body.entries).toMatchObject([{ exerciseId: dips, setsDone: 1 }])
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

/**
 * The routes a token may reach (docs/reference/api-tokens.md, "API tokens"): every other route answers it 403
 * token-scope.
 */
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
  'GET /api/days/:date',
  'PUT /api/days/:date/exercises/:exerciseId',
  'PUT /api/days/:date/exercises/:exerciseId/sets/:setNumber',
  'PUT /api/days/:date/exercises/:exerciseId/climbs/:colourId',
  'PUT /api/days/:date/exercises/:exerciseId/skip',
  'DELETE /api/days/:date/exercises/:exerciseId/skip',
  'PUT /api/days/:date/exercises/:exerciseId/instead/:insteadId',
  'DELETE /api/days/:date/exercises/:exerciseId/instead/:insteadId',
  'PUT /api/days/:date/efforts/:exerciseId',
  'DELETE /api/days/:date/efforts/:exerciseId',
  'PUT /api/days/:date/note',
  'DELETE /api/days/:date/exercises/:exerciseId',
  'PUT /api/days/:date/extras/:exerciseId',
  'GET /api/exercises',
  'POST /api/exercises',
  'POST /api/exercises/:id/copy',
  'PUT /api/exercises/:id',
  'PUT /api/exercises/:id/library',
  'POST /api/setup/starter',
  'GET /api/exercises/:id/sessions',
  'GET /api/weeks/:date',
  'GET /api/check-in/:date',
  'GET /api/groups',
  'GET /api/bands',
  'GET /api/gyms',
  'POST /api/gyms',
  'PUT /api/gyms/:id',
  'GET /api/settings',
  'PUT /api/settings',
  'GET /api/records',
  'GET /api/plans',
  'GET /api/plan',
  'POST /api/plan',
  'PUT /api/plan/:id',
  'DELETE /api/plan/:id',
  'PUT /api/plans/:id/days/:weekday/order',
  'GET /api/holidays',
  'POST /api/holidays',
  'PUT /api/holidays/:id',
  'DELETE /api/holidays/:id',
  'PUT /api/holidays/:id/apart/:exerciseId',
  'DELETE /api/holidays/:id/apart/:exerciseId',
  'GET /api/skills',
  'GET /api/skills/:id',
  'PUT /api/skills/:id/followed',
  'DELETE /api/skills/:id/followed',
  'POST /api/skills/:id/step',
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

// Making, listing and revoking (GET, POST /api/me/tokens, DELETE /api/me/tokens/:id), with a session: a token's
// request is refused there (403 token-scope: the walk above).

const otherPerson = { error: 'Someone else is signed in on this device now.', reason: 'person' }

/** A request of the person's own page (X-Pumpernickel-Person) to the token routes, with cookie. */
const own = (app: Express, cookie: string, person: string) => ({
  list: () => request(app).get('/api/me/tokens').set('Cookie', cookie).set('X-Pumpernickel-Person', person),
  make: (body: object) => request(app).post('/api/me/tokens').set('Cookie', cookie).set('X-Pumpernickel-Person', person).send(body),
  revoke: (id: string) => request(app).delete(`/api/me/tokens/${id}`).set('Cookie', cookie).set('X-Pumpernickel-Person', person).set('X-Pumpernickel', '1'),
})

test('POST /api/me/tokens makes a token: 201 shows it this once, the list never (newest first); it signs in with its name and scope; the log says who made which', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00.000Z') })
  const logged: string[] = []
  const { orm, app, bea } = await setUp({ log: (line) => logged.push(line) })
  const beas = own(app, await signedInCookie(orm, bea), bea)
  const first = (await beas.make({ name: '  Claude on the laptop ', scope: 'write' }).expect(201)).body
  expect(first).toEqual({
    id: expect.any(String),
    name: 'Claude on the laptop',
    scope: 'write',
    token: expect.stringMatching(/^pn_[\w-]{43}$/),
    createdAt: '2026-12-20T10:00:00.000Z',
    expiresAt: null,
  })
  vi.setSystemTime(new Date('2026-12-20T10:05:00.000Z'))
  const second = (await beas.make({ name: 'A script', scope: 'read', expiresAt: '2027-06-01T02:00:00+02:00', password: 'ignored' }).expect(201)).body
  expect(second).toMatchObject({ name: 'A script', scope: 'read', createdAt: '2026-12-20T10:05:00.000Z', expiresAt: '2027-06-01T00:00:00.000Z' })
  // Each is Bea's at once, with its name and scope.
  expect((await request(app).get('/api/me/token').set(bearer(first.token)).expect(200)).body).toEqual({
    id: first.id,
    name: 'Claude on the laptop',
    scope: 'write',
    createdAt: '2026-12-20T10:00:00.000Z',
    expiresAt: null,
  })
  expect((await request(app).get('/api/me').set(bearer(second.token)).expect(200)).body.id).toBe(bea)
  await request(app).put('/api/weights/2026-12-01').set(bearer(second.token)).send({ kg: 60 }).expect(403, readOnly)
  const list = await beas.list().expect(200)
  expect(list.body).toEqual([
    {
      id: second.id,
      name: 'A script',
      scope: 'read',
      createdAt: '2026-12-20T10:05:00.000Z',
      lastUsedAt: '2026-12-20T10:05:00.000Z',
      expiresAt: '2027-06-01T00:00:00.000Z',
    },
    {
      id: first.id,
      name: 'Claude on the laptop',
      scope: 'write',
      createdAt: '2026-12-20T10:00:00.000Z',
      lastUsedAt: '2026-12-20T10:05:00.000Z',
      expiresAt: null,
    },
  ])
  const hashes = (await orm.em.fork().find(ApiToken, {})).map((row) => row.tokenHash)
  for (const secret of [first.token.slice(3), second.token.slice(3), ...hashes]) expect(list.text).not.toContain(secret)
  expect(logged).toEqual(['API token: "bea" made a write token "Claude on the laptop".', 'API token: "bea" made a read token "A script".'])
})

test('POST /api/me/tokens with an Idempotency-Key is never answered from the stored answers: none is kept (a live token), and the same again makes another token', async () => {
  const { orm, app, bea } = await setUp()
  const cookie = await signedInCookie(orm, bea)
  const make = () =>
    request(app)
      .post('/api/me/tokens')
      .set('Cookie', cookie)
      .set('X-Pumpernickel-Person', bea)
      .set('Idempotency-Key', 'make-1')
      .send({ name: 'Claude on the laptop', scope: 'write' })
      .expect(201)
  const first = (await make()).body
  expect(await userEm(orm, bea).count(IdempotencyKey, {})).toBe(0)
  const again = (await make()).body
  expect(again.id).not.toBe(first.id)
  expect(again.token).not.toBe(first.token)
  expect(await userEm(orm, bea).count(IdempotencyKey, {})).toBe(0)
  expect(await orm.em.fork().count(ApiToken, { personId: bea })).toBe(2)
})

test('POST /api/me/tokens refuses a name, scope or end that isn’t right (400, in the request’s language) and makes nothing', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00.000Z') })
  const { orm, app, bea } = await setUp()
  const beas = own(app, await signedInCookie(orm, bea), bea)
  const nameError = { error: 'Enter a name for the API token, at most 60 characters.' }
  for (const name of [undefined, null, '', '   ', 'x'.repeat(61), 42]) await beas.make({ name, scope: 'write' }).expect(400, nameError)
  expect((await beas.make({ name: '', scope: 'write' }).set('Accept-Language', 'de').expect(400)).body.error).toBe(
    'Gib dem API-Token einen Namen, höchstens 60 Zeichen.',
  )
  for (const scope of [undefined, '', 'admin', 'READ', ['read']]) await beas.make({ name: 'A script', scope }).expect(400, { error: 'scope is read or write.' })
  const timeError = { error: 'expiresAt is a time with its zone, e.g. 2027-06-01T00:00:00Z, or null.' }
  for (const expiresAt of [
    'soon',
    '',
    '2027-06-01',
    '2027-06-01T00:00:00',
    '2027-02-30T00:00:00Z',
    '2027-06-01T25:00:00Z',
    '+010000-01-01T00:00:00Z',
    1811808000000,
    true,
  ])
    await beas.make({ name: 'A script', scope: 'write', expiresAt }).expect(400, timeError)
  const pastError = { error: 'The end of an API token must be in the future.' }
  for (const expiresAt of ['2026-12-20T10:00:00.000Z', '2026-12-20T11:59:59+02:00'])
    await beas.make({ name: 'A script', scope: 'write', expiresAt }).expect(400, pastError)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
  // 60 characters (once trimmed), no end (null), an end a millisecond away: made.
  await beas.make({ name: ` ${'x'.repeat(60)} `, scope: 'read', expiresAt: null }).expect(201)
  await beas.make({ name: 'A script', scope: 'read', expiresAt: '2026-12-20T10:00:00.001Z' }).expect(201)
})

test('making a token asks re-authentication, as adding a way in: the person’s own page (401 person), a recent sign-in (403 reauth) or the password', async () => {
  const { orm, app, ann, bea } = await setUp()
  const annPassword = 'ann has a long password'
  await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: await hashPassword(annPassword) })
  const body = { name: 'A script', scope: 'write' }
  const fresh = await signedInCookie(orm, bea)
  // A page of someone else, or one that names nobody.
  await own(app, fresh, ann).make(body).expect(401, otherPerson)
  await request(app).post('/api/me/tokens').set('Cookie', fresh).send(body).expect(401, otherPerson)
  // Signed in 16 minutes ago, no password: sign in again first.
  const old = new Date(Date.now() - 16 * 60_000)
  await own(app, await signedInCookie(orm, bea, old), bea)
    .make({ ...body, password: 'anything' })
    .expect(403, { error: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.', reason: 'reauth' })
  // Ann has a password: it is asked then (none, or a wrong one, refused), and the right one does it.
  const anns = own(app, await signedInCookie(orm, ann, old), ann)
  for (const password of [undefined, 'not her password']) await anns.make({ ...body, password }).expect(403, { error: 'The current password is wrong.' })
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
  await anns.make({ ...body, password: annPassword }).expect(201)
  // Within 15 minutes of signing in, no password.
  await own(app, fresh, bea).make(body).expect(201)
})

test('at most 10 tokens a person (409); ended ones count for nothing and aren’t listed; revoking one makes room', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T10:00:00.000Z') })
  const { orm, app, ann, bea, token } = await setUp()
  for (let n = 0; n < 9; n++) await token(bea)
  await token(bea, 'read', '2026-12-20T11:00:00.000Z')
  const beas = own(app, await signedInCookie(orm, bea), bea)
  const tooMany = { error: 'You have 10 API tokens already: revoke one first.', reason: 'too-many' }
  await beas.make({ name: 'The eleventh', scope: 'write' }).expect(409, tooMany)
  await own(app, await signedInCookie(orm, ann), ann)
    .make({ name: 'Ann’s', scope: 'write' })
    .expect(201) // (per person)
  vi.setSystemTime(new Date('2026-12-20T11:00:00.000Z')) // the read one has ended
  const fresh = own(app, await signedInCookie(orm, bea), bea)
  expect((await fresh.list().expect(200)).body.map((row: { scope: string }) => row.scope)).toEqual(Array(9).fill('write'))
  await fresh.make({ name: 'The tenth', scope: 'write' }).expect(201)
  await fresh.make({ name: 'The eleventh', scope: 'write' }).expect(409, tooMany)
  await fresh.revoke((await fresh.list()).body[0].id).expect(204)
  await fresh.make({ name: 'The eleventh', scope: 'write' }).expect(201)
})

test('DELETE /api/me/tokens/:id revokes the person’s own token (204; it is refused from then on); another’s or none is 404 alike, and nobody lists another’s', async () => {
  const logged: string[] = []
  const { orm, app, ann, bea, token } = await setUp({ log: (line) => logged.push(line) })
  const annsToken = await token(ann)
  const beasToken = await token(bea, 'read')
  const [annsRow, beasRow] = [await orm.em.fork().findOneOrFail(ApiToken, { personId: ann }), await orm.em.fork().findOneOrFail(ApiToken, { personId: bea })]
  const anns = own(app, await signedInCookie(orm, ann), ann)
  const beas = own(app, await signedInCookie(orm, bea), bea)
  expect((await anns.list().expect(200)).body.map((row: { id: string }) => row.id)).toEqual([annsRow.id])
  const none = { error: 'There is no such API token.' }
  for (const id of [beasRow.id, beasRow.id.toUpperCase(), crypto.randomUUID(), 'not-an-id']) await anns.revoke(id).expect(404, none)
  await request(app).get('/api/me').set(bearer(beasToken)).expect(200)
  await beas.revoke(beasRow.id.toUpperCase()).expect(204)
  await request(app).get('/api/me').set(bearer(beasToken)).expect(401, refused)
  await beas.revoke(beasRow.id).expect(404, none)
  expect((await beas.list().expect(200)).body).toEqual([])
  await request(app).get('/api/me').set(bearer(annsToken)).expect(200)
  expect(logged).toEqual(['API token: "bea" revoked the read token "A script".'])
})

test('AUTH=none and AUTH=header: the token routes answer 404, as the sessions’', async () => {
  const { orm } = await testDatabase()
  const open = appWithoutLogin(orm)
  const off = { error: 'Nobody signs in on this server: it is open to everyone who can reach it (AUTH=none).' }
  await request(open).get('/api/me/tokens').expect(404, off)
  await request(open).post('/api/me/tokens').send({ name: 'A script', scope: 'write' }).expect(404, off)
  await request(open).delete(`/api/me/tokens/${crypto.randomUUID()}`).set('X-Pumpernickel', '1').expect(404, off)
  const proxied = createApp(
    orm,
    {},
    {
      auth: authSettings({ AUTH: 'header', AUTH_HEADER: 'Remote-User', AUTH_TRUSTED_PROXIES: '127.0.0.1, ::1', AUTH_ADMINS: 'ann' }),
      rateLimit: { scale: 0 },
      log: () => {},
    },
  )
  const proxy = { error: 'The proxy in front of this server signs you in and out (AUTH=header).', reason: 'proxy' }
  await request(proxied).get('/api/me/tokens').set('Remote-User', 'ann').expect(404, proxy)
  await request(proxied).post('/api/me/tokens').set('Remote-User', 'ann').send({ name: 'A script', scope: 'write' }).expect(404, proxy)
  await request(proxied).delete(`/api/me/tokens/${crypto.randomUUID()}`).set('Remote-User', 'ann').set('X-Pumpernickel', '1').expect(404, proxy)
  expect(await orm.em.fork().count(ApiToken, {})).toBe(0)
})
