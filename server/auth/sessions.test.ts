// Pruning what has ended (sessions.ts pruneSignIns), on every database; an ended session found while someone signs in.
import type { EntityManager } from '@mikro-orm/core'
import type { Request } from 'express'
import request from 'supertest'
import { createApp } from '../app.ts'
import { describeDatabases, signedInCookie, testDatabase, testDatabases } from '../testing/test-databases.ts'
import { firstUserId, User } from '../platform/users.ts'
import { hashPassword } from './passwords.ts'
import { pruneSignIns, resolveRequest } from './sessions.ts'
import { authSettings } from './settings.ts'
import { ApiToken, Device, Invite, KnownDevice, Session } from './entities.ts'

describeDatabases(testDatabases)('on $name', (database) => {
  test('pruning: ended sessions, devices without one unused for SESSION_DAYS, links a month after they expired', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const now = new Date('2026-12-17T12:00:00Z')
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    const device = async (name: string, lastUsedAt: string) => {
      await em.insert(Device, { id: name, tokenHash: name.replace(/-/g, '').padEnd(64, '0'), createdAt: ago(400), lastUsedAt })
      return name
    }
    const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
    const used = await device(id(1), ago(1)) // has a live session
    const quiet = await device(id(2), ago(31)) // no session, unused 31 days: goes
    const recent = await device(id(3), ago(2)) // no session, used lately: stays
    const session = (sessionId: string, deviceId: string, lastUsedAt: string, expiresAt: string) =>
      em.insert(Session, { id: sessionId, deviceId, personId: admin, method: 'password', createdAt: ago(300), lastUsedAt, expiresAt })
    await session(id(11), used, ago(1), ago(-60)) // live
    const withEnded = await device(id(4), ago(40))
    await session(id(12), withEnded, ago(30), ago(-60)) // idle 30 days: ended; then its device has none
    const late = await device(id(5), ago(1))
    await session(id(13), late, ago(1), ago(0)) // at its latest end: ended
    const link = (hash: string, expiresAt: string, usedAt: string | null = null) =>
      em.insert(Invite, { tokenHash: hash.padEnd(64, '0'), kind: 'login', personId: admin, createdAt: ago(100), expiresAt, usedAt })
    await link('a', ago(31)) // expired a month ago
    await link('b', ago(29), ago(29)) // used, expired 29 days ago: stays (a used link stays used until well after)
    await link('c', ago(-1))

    expect(await pruneSignIns(orm, authSettings({}), now)).toBe(5) // 2 sessions, 2 devices (quiet, withEnded), 1 link
    const fresh = orm.em.fork()
    expect((await fresh.find(Session, {})).map((row) => row.id)).toEqual([id(11)])
    expect((await fresh.find(Device, {}, { orderBy: { id: 'asc' } })).map((row) => row.id)).toEqual([used, recent, late])
    expect((await fresh.find(Invite, {}, { orderBy: { tokenHash: 'asc' } })).map((row) => row.tokenHash[0])).toEqual(['b', 'c'])
    expect(quiet).toBe(id(2))
  })

  test('pruning: a known device a year after the person last signed in on it', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const now = new Date('2026-12-17T12:00:00Z')
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    const known = (n: number, lastSignInAt: string) =>
      em.insert(KnownDevice, {
        id: `00000000-0000-4000-8000-00000000000${n}`,
        tokenHash: String(n).padEnd(64, '0'),
        personId: admin,
        createdAt: ago(800),
        lastSignInAt,
      })
    await known(1, ago(366))
    await known(2, ago(364))
    expect(await pruneSignIns(orm, authSettings({}), now)).toBe(1)
    expect((await orm.em.fork().find(KnownDevice, {})).map((row) => row.tokenHash[0])).toEqual(['2'])
  })

  test('pruning: an API token at its end or after it; one without an end stays', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const now = new Date('2026-12-17T12:00:00Z')
    const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
    const token = (n: number, expiresAt: string | null) =>
      em.insert(ApiToken, {
        id: `00000000-0000-4000-8000-00000000000${n}`,
        personId: admin,
        name: `token ${n}`,
        tokenHash: String(n).padEnd(64, '0'),
        scope: 'read',
        createdAt: ago(100),
        lastUsedAt: null,
        expiresAt,
      })
    await token(1, ago(1))
    await token(2, ago(0))
    await token(3, ago(-1))
    await token(4, null)
    expect(await pruneSignIns(orm, authSettings({}), now)).toBe(2)
    expect((await orm.em.fork().find(ApiToken, {}, { orderBy: { name: 'asc' } })).map((row) => row.name)).toEqual(['token 3', 'token 4'])
  })
})

test('a request that finds the session ended leaves the device to someone who signed in on it meanwhile', async () => {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', passwordHash: await hashPassword('right password 123') })
  const settings = authSettings({})
  const app = createApp(orm, {}, { auth: settings, log: () => {} })
  const cookie = await signedInCookie(orm, ann)
  await orm.em.fork().nativeDelete(Session, { personId: ann }) // (ended in the list of devices)

  // The request looks for the session; before it goes on, ann signs in on the device.
  let fresh = ''
  const em = orm.em.fork() as EntityManager
  const findOne = em.findOne.bind(em) as (...args: unknown[]) => Promise<unknown>
  const signingInMeanwhile = async (...args: unknown[]) => {
    const row = await findOne(...args)
    if (args[0] !== Session) return row
    const answer = await request(app).post('/api/auth/login').set('Cookie', cookie).send({ username: 'ann', password: 'right password 123' }).expect(200)
    fresh = answer.headers['set-cookie'][0].split(';')[0]
    return row
  }
  Object.assign(em, { findOne: signingInMeanwhile })
  await resolveRequest(em, { get: () => cookie } as unknown as Request, settings)
  expect(fresh).toMatch(/^pn_device=./)
  await request(app).get('/api/me').set('Cookie', fresh).expect(200)
})
