// A person's own account (auth.routes.ts): the name shown, and deleting the account (30 days, as an admin's delete),
// with the password; never the last admin who can sign in.
import request from 'supertest'
import { createApp } from '../app.ts'
import { longTest, signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { hashPassword } from './passwords.ts'
import { keepDeletedMs } from './people.ts'
import { authSettings } from './settings.ts'
import { Device, Session } from './entities.ts'

// Each password hashed or checked is ~80 ms of scrypt on a laptop, several times that on a Raspberry Pi.
vi.setConfig({ testTimeout: longTest(30_000) })

const password = 'right password 123'

/** The admin ann and the member bea, both with `password`, each signed in; the app (AUTH=accounts) and its log. */
async function setUp() {
  const { orm } = await testDatabase()
  const stored = await hashPassword(password)
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', displayName: 'Ann', passwordHash: stored })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member', passwordHash: stored })
  const logged: string[] = []
  const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: (line) => logged.push(line) })
  return { orm, app, ann, bea, logged, cookies: { ann: await signedInCookie(orm, ann), bea: await signedInCookie(orm, bea) } }
}

test('the name shown: changed by the person, trimmed, 1 to 100 characters', async () => {
  const { orm, app, bea, cookies } = await setUp()
  const put = (displayName: unknown) => request(app).put('/api/me').set('Cookie', cookies.bea).send({ displayName })
  expect((await put('  Beatrix ').expect(200)).body).toMatchObject({ id: bea, username: 'bea', displayName: 'Beatrix' })
  expect((await put('').expect(400)).body.error).toBe('Enter a name to show, at most 100 characters.')
  await put('x'.repeat(101)).expect(400)
  await put(7).expect(400)
  expect((await orm.em.fork().findOneOrFail(User, { id: bea })).displayName).toBe('Beatrix')
  await request(app).put('/api/me').send({ displayName: 'Nobody' }).expect(401)
})

test('deleting one’s own account: the password, then disabled, removed in 30 days, signed out everywhere (this device too)', async () => {
  const { orm, app, bea, cookies, logged } = await setUp()
  const phone = await signedInCookie(orm, bea)
  const remove = (body: object, cookie = cookies.bea) => request(app).post('/api/me/delete').set('Cookie', cookie).send(body)
  await remove({ password: 'wrong password' }).expect(403, { error: 'The current password is wrong.' })
  await remove({}).expect(403)
  expect((await orm.em.fork().findOneOrFail(User, { id: bea })).disabledAt).toBeNull()

  const answer = await remove({ password }).expect(200)
  const row = await orm.em.fork().findOneOrFail(User, { id: bea })
  expect(answer.body).toEqual({ deleteAfter: row.deleteAfter })
  expect(Date.parse(row.deleteAfter!) - Date.parse(row.disabledAt!)).toBe(keepDeletedMs)
  // This device: its cookie deleted (nobody else on it), the device gone; the other one signed out too.
  expect(String(answer.headers['set-cookie'])).toMatch(/^pn_device=; .*Max-Age=0/)
  expect(await orm.em.fork().count(Session, { personId: bea })).toBe(0)
  await request(app).get('/api/me').set('Cookie', phone).expect(401)
  await request(app).post('/api/auth/login').send({ username: 'bea', password }).expect(403)
  expect(logged).toEqual(['Account: "bea" deleted their own account (removed in 30 days).'])
  expect(await orm.em.fork().count(Device, {})).toBe(2) // ann's, and bea's phone until its next request
})

test('the last admin who can sign in can’t delete their account; with another admin, they can', async () => {
  const { orm, app, bea, cookies } = await setUp()
  const remove = () => request(app).post('/api/me/delete').set('Cookie', cookies.ann).send({ password })
  await remove().expect(409, { error: 'Then nobody could sign in as an admin. Make someone else an admin first.' })
  await request(app).get('/api/me').set('Cookie', cookies.ann).expect(200) // still signed in
  await orm.em.fork().nativeUpdate(User, { id: bea }, { role: 'admin' })
  await remove().expect(200)
})

test('without a password (signed in by a link only), no password is asked; AUTH=none: no such route', async () => {
  const { orm } = await setUp()
  const cid = await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'member' })
  const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: () => {} })
  await request(app)
    .post('/api/me/delete')
    .set('Cookie', await signedInCookie(orm, cid))
    .send({})
    .expect(200)
  const none = createApp(orm, {}, { auth: authSettings({ AUTH: 'none' }), rateLimit: { scale: 0 } })
  await request(none).post('/api/me/delete').send({}).expect(404)
})
