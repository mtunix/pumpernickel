// The sign-in tables (tables.ts) on every database: the instance's, not anyone's data.
import { randomUUID } from 'node:crypto'
import { isOwned, NoUser } from '../owner.ts'
import { ownedEntities } from '../orm.ts'
import { testDatabases } from '../test-databases.ts'
import { Weight } from '../weight.ts'
import { createUser, firstUserId, User } from '../users.ts'
import { Device, Identity, Invite, Session, signInEntities } from './tables.ts'

const now = '2026-12-17T10:00:00.000Z'

test('no table of someone’s data names a sign-in table, and none of these is someone’s (no owner filter)', async () => {
  const { orm } = await testDatabases[0].open() // (the metadata as the ORM discovered it)
  const metas = [...orm.getMetadata().getAll().values()]
  const signIn = signInEntities.map((entity) => entity.meta.className)
  const owned = ownedEntities.map((entity) => entity.meta.className)
  for (const meta of metas.filter((meta) => owned.includes(meta.className)))
    expect(meta.relations.filter((prop) => signIn.includes(prop.targetMeta!.className)).map((prop) => prop.name), meta.className).toEqual([])
  for (const meta of metas.filter((meta) => signIn.includes(meta.className))) {
    expect(isOwned(meta), meta.className).toBe(false)
  }
})

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('read and written without a person (the owner filter is not on them), unlike someone’s data', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork() // nobody's
    const admin = await firstUserId(em)
    const device = randomUUID()
    await em.insert(Device, { id: device, tokenHash: 'a'.repeat(64), userAgent: 'test', activePersonId: admin, createdAt: now, lastUsedAt: now })
    await em.insert(Session, { id: randomUUID(), deviceId: device, personId: admin, method: 'password', createdAt: now, lastUsedAt: now, expiresAt: now })
    await em.insert(Invite, { tokenHash: 'b'.repeat(64), kind: 'setup', personId: admin, createdAt: now, expiresAt: now })
    expect(await em.count(Device, {})).toBe(1)
    expect(await em.count(Session, {})).toBe(1)
    expect(await em.count(Invite, {})).toBe(1)
    await expect(em.count(Weight, {})).rejects.toThrow(NoUser)
  })

  test('keys and checks: one session per person and device, a token once, the kinds and roles there are', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const device = randomUUID()
    const row = { tokenHash: 'c'.repeat(64), userAgent: null, createdAt: now, lastUsedAt: now }
    await em.insert(Device, { id: device, ...row })
    await expect(em.insert(Device, { id: randomUUID(), ...row })).rejects.toThrow(/UNIQUE|unique/)
    const session = { deviceId: device, personId: admin, method: 'password', createdAt: now, lastUsedAt: now, expiresAt: now }
    await em.insert(Session, { id: randomUUID(), ...session })
    await expect(em.insert(Session, { id: randomUUID(), ...session })).rejects.toThrow(/UNIQUE|unique/)
    const invite = { personId: admin, createdAt: now, expiresAt: now }
    await expect(em.insert(Invite, { tokenHash: 'd'.repeat(64), kind: 'magic', ...invite })).rejects.toThrow(/CHECK|check/)
    await expect(em.insert(Invite, { tokenHash: 'd'.repeat(64), kind: 'invite', role: 'owner', ...invite })).rejects.toThrow(/CHECK|check/)
    await em.insert(Invite, { tokenHash: 'd'.repeat(64), kind: 'invite', role: 'member', ...invite })
    // An identity (a provider's subject) is one person's; the same subject at another provider is another identity.
    const identity = { provider: 'https://id.example.com', subject: 'abc', personId: admin, email: null, createdAt: now }
    await em.insert(Identity, { id: randomUUID(), ...identity })
    await expect(em.insert(Identity, { id: randomUUID(), ...identity })).rejects.toThrow(/UNIQUE|unique/)
    await em.insert(Identity, { id: randomUUID(), ...identity, provider: 'header' })
    expect(await em.count(Identity, {})).toBe(2)
  })

  test("deleting a person ends their sessions, links and identities; a device they were active on has nobody active; links they made stay", async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const ann = await createUser(em, { username: 'ann', displayName: 'Ann', role: 'member' })
    const device = randomUUID()
    await em.insert(Device, { id: device, tokenHash: 'e'.repeat(64), activePersonId: ann, createdAt: now, lastUsedAt: now })
    const session = { deviceId: device, method: 'password', createdAt: now, lastUsedAt: now, expiresAt: now }
    await em.insert(Session, { id: randomUUID(), personId: ann, ...session })
    await em.insert(Session, { id: randomUUID(), personId: admin, ...session })
    await em.insert(Invite, { tokenHash: 'f'.repeat(64), kind: 'login', personId: ann, createdAt: now, expiresAt: now })
    await em.insert(Invite, { tokenHash: '0'.repeat(64), kind: 'invite', role: 'member', createdBy: ann, createdAt: now, expiresAt: now })
    await em.insert(Identity, { id: randomUUID(), provider: 'header', subject: 'ann', personId: ann, createdAt: now })

    await em.nativeDelete(User, { id: ann })
    const fresh = orm.em.fork()
    expect((await fresh.findOneOrFail(Device, { id: device })).activePersonId).toBeNull()
    expect((await fresh.find(Session, {})).map((row) => row.personId)).toEqual([admin])
    expect((await fresh.find(Invite, {})).map((row) => [row.kind, row.createdBy])).toEqual([['invite', null]])
    expect(await fresh.count(Identity, {})).toBe(0)
  })
})
