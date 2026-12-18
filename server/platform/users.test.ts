// The users table and the first user: made by the migrations on every database, the one every request is for with
// AUTH=none (firstUserId); with AUTH=accounts, the signed-in person.
import request from 'supertest'
import { createApp } from '../app.ts'
import { migrate, sqliteOrm } from './orm.ts'
import { userOf } from './owner.ts'
import { requestEm } from './request-em.ts'
import { signedInCookie, testDatabase, testDatabases, withoutLogin } from '../testing/test-databases.ts'
import { activeUsers, createUser, firstUserId, normalUsername, User, usernameProblem } from './users.ts'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

test('usernames: trimmed and lower-case, 1 to 64 of a-z 0-9 . _ -', () => {
  expect(normalUsername('  Ann.B ')).toBe('ann.b')
  for (const ok of ['a', 'ann', 'ann.b', 'ann_b-2', 'x'.repeat(64)]) expect(usernameProblem(ok), ok).toBeUndefined()
  expect(usernameProblem('')).toBe('length')
  expect(usernameProblem('x'.repeat(65))).toBe('length')
  for (const bad of ['ann b', 'änn', 'ann@home', 'Ann', 'ann/b']) expect(usernameProblem(bad), bad).toBe('characters')
})

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('a new database has one person: the admin, without a password, whom firstUserId finds', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const users = await em.find(User, {})
    expect(users).toHaveLength(1)
    const [admin] = users
    expect(admin).toMatchObject({
      username: 'admin',
      displayName: 'Admin',
      role: 'admin',
      passwordHash: null,
      switchPinHash: null,
      disabledAt: null,
      deleteAfter: null,
    })
    expect(admin.id).toMatch(uuid)
    expect(new Date(admin.createdAt).toISOString()).toBe(admin.createdAt)
    expect(await firstUserId(orm.em.fork())).toBe(admin.id)
    expect((await activeUsers(orm.em.fork())).map((user) => user.id)).toEqual([admin.id])
  })

  test('the first user is the oldest admin (by created_at, then id); members and later admins are not', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const [admin] = await em.find(User, {})
    await createUser(em, { username: 'early-member', displayName: 'Early', role: 'member', createdAt: '2000-01-01T00:00:00.000Z' })
    await createUser(em, { username: 'later-admin', displayName: 'Later', role: 'admin' })
    expect(await firstUserId(orm.em.fork())).toBe(admin.id)
    // Two admins made at the same moment: the smaller id.
    const at = '1999-01-01T00:00:00.000Z'
    const ids = [
      await createUser(em, { username: 'twin-a', displayName: 'A', role: 'admin', createdAt: at }),
      await createUser(em, { username: 'twin-b', displayName: 'B', role: 'admin', createdAt: at }),
    ]
    expect(await firstUserId(orm.em.fork())).toBe(ids.sort()[0])
  })

  test('no admin at all: firstUserId refuses, rather than answer for someone else', async () => {
    const { orm } = await database.open()
    await orm.em.fork().nativeUpdate(User, {}, { role: 'member' })
    await expect(firstUserId(orm.em.fork())).rejects.toThrow('There is no admin')
  })

  test('usernames are stored lower-case and unique; the role is admin or member', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const id = await createUser(em, { username: 'Ännchen', displayName: 'Ännchen', role: 'member' })
    expect((await orm.em.fork().findOneOrFail(User, { id })).username).toBe('ännchen')
    await expect(createUser(em, { username: 'ÄNNCHEN', displayName: 'Again', role: 'member' })).rejects.toThrow(/UNIQUE|unique/)
    const row = { createdAt: new Date().toISOString(), displayName: 'X' }
    await expect(em.insert(User, { ...row, id: crypto.randomUUID(), username: 'Bob', role: 'member' })).rejects.toThrow(/CHECK|check/)
    await expect(em.insert(User, { ...row, id: crypto.randomUUID(), username: 'bob', role: 'owner' })).rejects.toThrow(/CHECK|check/)
    await expect(em.insert(User, { ...row, id: crypto.randomUUID(), username: '', role: 'member' })).rejects.toThrow(/CHECK|check/)
  })
})

// Whose a request is: the app's rule, on one database.
describe('a request', () => {
  /** The app, with a route that says whose the request's EntityManager is. */
  async function whoAsks(options: Parameters<typeof createApp>[2] = {}) {
    const { orm } = await testDatabase()
    const app = createApp(orm, {}, options)
    app.get('/api/test/whoami', (_req, res) => {
      res.json({ userId: userOf(requestEm()) })
    })
    return { app, orm }
  }

  test("with AUTH=none, is the first user's, always; with no admin it is not answered", async () => {
    const { app, orm } = await whoAsks({ auth: withoutLogin })
    const first = await firstUserId(orm.em.fork())
    await request(app).get('/api/test/whoami').expect(200, { userId: first })
    await createUser(orm.em.fork(), { username: 'second', displayName: 'Second', role: 'member' })
    await request(app).get('/api/test/whoami').expect(200, { userId: first })
    await orm.em.fork().nativeUpdate(User, {}, { role: 'member' })
    await request(app).get('/api/test/whoami').expect(500)
    await request(app).get('/api/health').expect(500) // no answer at all, rather than one for nobody
  })

  test("with AUTH=accounts (the default), is the signed-in person's, and nobody's without a session (401)", async () => {
    const { app, orm } = await whoAsks()
    const second = await createUser(orm.em.fork(), { username: 'second', displayName: 'Second', role: 'member' })
    await request(app)
      .get('/api/test/whoami')
      .set('Cookie', await signedInCookie(orm, second))
      .expect(200, { userId: second })
    await request(app).get('/api/test/whoami').expect(401, { error: 'Please sign in.' })
    await request(app).get('/api/health').expect(200) // (needs nobody)
  })
})

test("the first user's id is made by the migration each time, not written into it", async () => {
  const ids = []
  for (let i = 0; i < 2; i++) {
    const orm = sqliteOrm(':memory:')
    await migrate(orm)
    ids.push((await orm.em.fork().find(User, {}))[0].id)
    await orm.close()
  }
  expect(ids[0]).toMatch(uuid)
  expect(ids[1]).not.toBe(ids[0])
})
