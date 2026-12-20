// The sign-in tables (entities.ts) on every database: the instance's, not anyone's data.
import { randomUUID } from 'node:crypto'
import { isOwned, NoUser } from '../platform/owner.ts'
import { ownedEntities } from '../entities.ts'
import { testDatabases } from '../testing/test-databases.ts'
import { Weight } from '../body/entities.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { ApiToken, Device, Identity, Invite, Passkey, Session, signInEntities } from './entities.ts'

const now = '2026-12-17T10:00:00.000Z'

test('no table of someone’s data names a sign-in table, and none of these is someone’s (no owner filter)', async () => {
  const { orm } = await testDatabases[0].open() // (the metadata as the ORM discovered it)
  const metas = [...orm.getMetadata().getAll().values()]
  const signIn = signInEntities.map((entity) => entity.meta.className)
  const owned = ownedEntities.map((entity) => entity.meta.className)
  for (const meta of metas.filter((meta) => owned.includes(meta.className)))
    expect(
      meta.relations.filter((prop) => signIn.includes(prop.targetMeta!.className)).map((prop) => prop.name),
      meta.className,
    ).toEqual([])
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
    // A passkey (its credential id) is one person's, wherever it was made for.
    const passkey = {
      credentialId: 'cred-1',
      personId: admin,
      rpId: 'pn.example',
      publicKey: 'pk',
      counter: 0,
      deviceType: 'singleDevice',
      backedUp: false,
      name: 'Phone',
      createdAt: now,
    }
    await em.insert(Passkey, { id: randomUUID(), ...passkey })
    await expect(em.insert(Passkey, { id: randomUUID(), ...passkey, rpId: 'other.example' })).rejects.toThrow(/UNIQUE|unique/)
  })

  test("a passkey's counter is 64 bits: 2^32 - 1 (an authenticator's highest) goes in and comes back a number; the flags and transports as written", async () => {
    const { orm } = await database.open()
    const admin = await firstUserId(orm.em.fork())
    const id = randomUUID()
    const row = {
      id,
      credentialId: 'cred-max',
      personId: admin,
      rpId: 'pn.example',
      publicKey: 'pk',
      counter: 4294967295,
      transports: '["internal","hybrid"]',
      deviceType: 'multiDevice',
      backedUp: true,
      name: 'Laptop',
      createdAt: now,
      lastUsedAt: null,
    }
    await orm.em.fork().insert(Passkey, row)
    expect(await orm.em.fork().findOneOrFail(Passkey, { id })).toMatchObject({ ...row, lastUsedAt: null })
    expect((await orm.em.fork().findOneOrFail(Passkey, { id })).counter).toBe(4294967295)
    await orm.em.fork().nativeUpdate(Passkey, { id }, { counter: 2 ** 40, backedUp: false })
    expect(await orm.em.fork().findOneOrFail(Passkey, { id })).toMatchObject({ counter: 2 ** 40, backedUp: false })
  })

  test('an API token: its hash once, a scope of read or write, a last use and an end or none', async () => {
    const { orm } = await database.open()
    const em = orm.em.fork()
    const admin = await firstUserId(em)
    const id = randomUUID()
    const token = { personId: admin, name: 'Claude on the laptop', scope: 'write', createdAt: now }
    await em.insert(ApiToken, { id, tokenHash: '1'.repeat(64), ...token })
    expect(await orm.em.fork().findOneOrFail(ApiToken, { id })).toMatchObject({ ...token, tokenHash: '1'.repeat(64), lastUsedAt: null, expiresAt: null })
    await expect(em.insert(ApiToken, { id: randomUUID(), tokenHash: '1'.repeat(64), ...token, scope: 'read' })).rejects.toThrow(/UNIQUE|unique/)
    await expect(em.insert(ApiToken, { id: randomUUID(), tokenHash: '2'.repeat(64), ...token, scope: 'admin' })).rejects.toThrow(/CHECK|check/)
    const ending = { id: randomUUID(), tokenHash: '3'.repeat(64), ...token, scope: 'read', lastUsedAt: now, expiresAt: '2027-12-17T10:00:00.000Z' }
    await em.insert(ApiToken, ending)
    expect(await orm.em.fork().findOneOrFail(ApiToken, { id: ending.id })).toMatchObject(ending)
  })

  test('deleting a person ends their sessions, links, identities, passkeys and API tokens; a device they were active on has nobody active; links they made stay', async () => {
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
    await em.insert(Passkey, {
      id: randomUUID(),
      credentialId: 'cred-ann',
      personId: ann,
      rpId: 'pn.example',
      publicKey: 'pk',
      counter: 0,
      deviceType: 'singleDevice',
      backedUp: false,
      name: 'Phone',
      createdAt: now,
    })

    const token = { name: 'Claude', scope: 'write', createdAt: now }
    await em.insert(ApiToken, { id: randomUUID(), tokenHash: '4'.repeat(64), personId: ann, ...token })
    await em.insert(ApiToken, { id: randomUUID(), tokenHash: '5'.repeat(64), personId: admin, ...token })

    await em.nativeDelete(User, { id: ann })
    const fresh = orm.em.fork()
    expect((await fresh.findOneOrFail(Device, { id: device })).activePersonId).toBeNull()
    expect((await fresh.find(Session, {})).map((row) => row.personId)).toEqual([admin])
    expect((await fresh.find(Invite, {})).map((row) => [row.kind, row.createdBy])).toEqual([['invite', null]])
    expect(await fresh.count(Identity, {})).toBe(0)
    expect(await fresh.count(Passkey, {})).toBe(0)
    expect((await fresh.find(ApiToken, {})).map((row) => row.personId)).toEqual([admin])
  })
})
