// Redeeming a one-time link (redeem.ts), at the module: whether it would work (checkRedemption) and using it once with
// what it does and the way in it is completed with (redeemLink). SQLite in memory, ways in as plain values, a fake
// startUser at the edge; times passed as now.
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import { testDatabase } from '../testing/test-databases.ts'
import { meeting, readsMeet } from '../testing/overlap.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { makeApiToken } from './api-tokens.ts'
import { me } from './auth.routes.ts'
import { createInvite, createLink, linkLifetimeMs } from './links.ts'
import { checkRedemption, redeemLink, useInvite, useLink, type Names, type Redemption } from './redeem.ts'
import { authSettings } from './settings.ts'
import { ApiToken, Device, Identity, Invite, Passkey, Session } from './entities.ts'
import { hashToken } from './tokens.ts'
import type { NewWayIn } from './ways-in.ts'

const issuer = 'https://id.example'
const settings = authSettings({ PUBLIC_URL: 'https://pn.example', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: 'pn', OIDC_CLIENT_SECRET: 'secret' })
const made = new Date('2026-12-19T10:00:00.000Z')
const later = (ms: number) => new Date(made.getTime() + ms)
const password = { kind: 'password', hash: 'scrypt$stand-in' } as const
const typed = (username: string): Names => ({ username, displayName: `${username[0].toUpperCase()}${username.slice(1)}`, ifTaken: 'refuse' })
const offered = (username: string): Names => ({ username, ifTaken: 'number' })

/** A passkey to store (its person: whoever redeems it). */
const passkey = (credentialId = `cred-${crypto.randomUUID()}`): Extract<NewWayIn, { kind: 'passkey' }> => ({
  kind: 'passkey',
  passkey: {
    id: crypto.randomUUID(),
    credentialId,
    rpId: 'pn.example',
    publicKey: 'pk',
    counter: 0,
    transports: null,
    deviceType: 'singleDevice',
    backedUp: false,
    name: 'Phone',
    createdAt: made.toISOString(),
    lastUsedAt: null,
  },
})
const login = (subject: string): Extract<NewWayIn, { kind: 'identity' }> => ({ kind: 'identity', issuer, subject, email: `${subject}@example.com` })

/**
 * The admin the migrations made (no way in: the setup open), the member bea (with a password), the admin cid (no way
 * in either: who makes the invites and reset links); what startUser was given, and whether inside a transaction.
 */
async function setUp() {
  const { orm } = await testDatabase()
  const em = () => orm.em.fork()
  const admin = await firstUserId(em())
  const bea = await createUser(em(), { username: 'bea', displayName: 'Bea', role: 'member', passwordHash: 'scrypt$bea' })
  const cid = await createUser(em(), { username: 'cid', displayName: 'Cid', role: 'admin' })
  const started: { em: EntityManager; inTransaction: boolean }[] = []
  const deps = { settings, startUser: async (em: EntityManager) => void started.push({ em, inTransaction: em.isInTransaction() }) }
  return { orm, em, admin, bea, cid, deps, started }
}

const usedAt = async (em: EntityManager, token: string) => (await em.findOneOrFail(Invite, { tokenHash: hashToken(token) })).usedAt ?? null

/** A device with personId's session on it. */
async function sessionOf(em: EntityManager, personId: string) {
  const at = made.toISOString()
  const deviceId = crypto.randomUUID()
  await em.insert(Device, { id: deviceId, tokenHash: crypto.randomUUID(), userAgent: null, activePersonId: personId, createdAt: at, lastUsedAt: at })
  await em.insert(Session, { id: crypto.randomUUID(), deviceId, personId, method: 'password', createdAt: at, lastUsedAt: at, expiresAt: at })
}

describe('every kind of link', () => {
  test('unknown, used, expired: refused with the reason, by the check and the redemption; a link of another kind is unknown', async () => {
    const { em, admin, bea, cid, deps } = await setUp()
    const links: Record<Redemption['kind'], () => Promise<string>> = {
      setup: () => createLink(em(), 'setup', admin, made),
      invite: async () => (await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)).token,
      reset: () => createLink(em(), 'reset', bea, made, cid),
      login: () => createLink(em(), 'login', bea, made),
    }
    const redemption = (kind: Redemption['kind'], token: unknown, n: number): Redemption =>
      kind === 'login' ? { kind, token } : kind === 'reset' ? { kind, token, wayIn: password } : { kind, token, names: typed(`new${n}`), wayIn: password }
    let n = 0
    for (const kind of ['setup', 'invite', 'reset', 'login'] as const) {
      const token = await links[kind]()
      const other = kind === 'login' ? 'reset' : 'login'
      for (const [link, when, problem] of [
        [redemption(kind, 'not a token', n++), made, 'unknown'],
        [redemption(other, token, n++), made, 'unknown'],
        [redemption(kind, token, n++), later(linkLifetimeMs[kind]), 'expired'],
      ] as const) {
        expect(await checkRedemption(em(), settings, link, when), `${kind} ${problem}`).toEqual({ ok: false, problem })
        expect(await redeemLink(em(), deps, link, when), `${kind} ${problem}`).toEqual({ ok: false, problem })
      }
      expect((await redeemLink(em(), deps, redemption(kind, token, n++), later(linkLifetimeMs[kind] - 1))).ok, kind).toBe(true)
      if (kind === 'setup') await em().nativeUpdate(User, { id: admin }, { passwordHash: null }) // (open again: used, not closed)
      expect(await checkRedemption(em(), settings, redemption(kind, token, n++), made), kind).toEqual({ ok: false, problem: 'used' })
      expect(await redeemLink(em(), deps, redemption(kind, token, n++), made), kind).toEqual({ ok: false, problem: 'used' })
    }
  })

  test('two at once: one gets through', async () => {
    const { em, bea, cid, deps } = await setUp()
    const login = await createLink(em(), 'login', bea, made)
    const invite = (await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)).token
    const logins = await Promise.all([1, 2].map(() => redeemLink(em(), deps, { kind: 'login', token: login }, made)))
    expect(logins.map((answer) => answer.ok).sort()).toEqual([false, true])
    const invites = await Promise.all(
      ['dan', 'eve'].map((name) => redeemLink(em(), deps, { kind: 'invite', token: invite, names: typed(name), wayIn: password }, made)),
    )
    expect(invites.map((answer) => answer.ok).sort()).toEqual([false, true])
    expect(await em().count(User, { username: { $in: ['dan', 'eve'] } })).toBe(1)
  })

  test('two at once that both found the link unused: one spends it, the other hears it is used', async () => {
    const { em, bea, cid } = await setUp()
    const login = await createLink(em(), 'login', bea, made)
    const { token } = await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)
    // Without a transaction, so that both can read before either writes on the one connection of SQLite too: as on a
    // Postgres server, where each statement of a transaction sees what others have committed by then.
    for (const use of [(em: EntityManager) => useLink(em, 'login', login, made), (em: EntityManager) => useInvite(em, token, made)]) {
      const checked = meeting(2)
      const answers = await Promise.all([use(readsMeet(em(), checked)), use(readsMeet(em(), checked))])
      expect(answers.filter((answer) => answer.ok)).toHaveLength(1)
      expect(answers.filter((answer) => !answer.ok)).toEqual([{ ok: false, problem: 'used' }])
    }
  })

  test('the username is asked only once the link checked out: a link that does not work says so, whatever the name', async () => {
    const { em, admin, deps } = await setUp()
    expect(await checkRedemption(em(), settings, { kind: 'invite', token: 'not a token', names: typed('bea') }, made)).toEqual({
      ok: false,
      problem: 'unknown',
    })
    const setup = await createLink(em(), 'setup', admin, made)
    expect(await checkRedemption(em(), settings, { kind: 'setup', token: setup, names: typed('bea') }, made)).toEqual({ ok: false, problem: 'usernameTaken' })
    expect(await redeemLink(em(), deps, { kind: 'setup', token: setup, names: typed('bea'), wayIn: password }, made)).toEqual({
      ok: false,
      problem: 'usernameTaken',
    })
    expect(await usedAt(em(), setup)).toBeNull()
  })
})

describe('setup', () => {
  test('closed once an admin can sign in: before (the check) and when it is used; the admin unchanged, the link unused', async () => {
    const { em, admin, deps } = await setUp()
    const token = await createLink(em(), 'setup', admin)
    expect(await checkRedemption(em(), settings, { kind: 'setup', token })).toMatchObject({ ok: true, person: { id: admin }, role: 'admin' })
    await createUser(em(), { username: 'fay', displayName: 'Fay', role: 'admin', passwordHash: 'scrypt$fay' })
    expect(await checkRedemption(em(), settings, { kind: 'setup', token })).toEqual({ ok: false, problem: 'closed' })
    expect(await redeemLink(em(), deps, { kind: 'setup', token, names: typed('boss'), wayIn: password })).toEqual({ ok: false, problem: 'closed' })
    expect(await em().findOneOrFail(User, { id: admin })).toMatchObject({ username: 'admin', passwordHash: null })
    expect(await usedAt(em(), token)).toBeNull()
  })

  test('claims the admin: the names typed (the admin’s own username is no taken one), the way in; then it is closed', async () => {
    const { em, admin, deps } = await setUp()
    const token = await createLink(em(), 'setup', admin, made)
    const names = { username: 'admin', displayName: 'The Admin', ifTaken: 'refuse' } as const
    expect(await checkRedemption(em(), settings, { kind: 'setup', token, names }, made)).toMatchObject({ ok: true })
    expect(await redeemLink(em(), deps, { kind: 'setup', token, names, wayIn: password }, made)).toEqual({
      ok: true,
      personId: admin,
      username: 'admin',
      role: 'admin',
      wayIn: {},
    })
    expect(await em().findOneOrFail(User, { id: admin })).toMatchObject({ username: 'admin', displayName: 'The Admin', passwordHash: password.hash })
    expect(await checkRedemption(em(), settings, { kind: 'setup', token: await createLink(em(), 'setup', admin) })).toEqual({ ok: false, problem: 'closed' })
  })

  test("a provider's names: a username someone has made free with a number; no name, the username", async () => {
    const { em, admin, deps } = await setUp()
    const token = await createLink(em(), 'setup', admin, made)
    const done = await redeemLink(em(), deps, { kind: 'setup', token, names: offered('bea'), wayIn: login('sub-admin') }, made)
    expect(done).toMatchObject({ ok: true, personId: admin, username: 'bea-2' })
    expect(await em().findOneOrFail(User, { id: admin })).toMatchObject({ username: 'bea-2', displayName: 'bea-2' })
  })

  test('for the person the flow began for only (a new setup link since: a restart): unknown, and the link spent', async () => {
    const { em, admin, bea, deps } = await setUp()
    const token = await createLink(em(), 'setup', admin, made)
    expect(await redeemLink(em(), deps, { kind: 'setup', token, names: typed('boss'), wayIn: passkey(), personId: bea }, made)).toEqual({
      ok: false,
      problem: 'unknown',
    })
    expect(await usedAt(em(), token)).not.toBeNull()
    expect(await em().count(Passkey, {})).toBe(0)
  })
})

describe('invite', () => {
  test('makes the person: the invite’s role, the id given, who it made kept; their start in the same transaction', async () => {
    const { em, cid, deps, started } = await setUp()
    const { token } = await createInvite(em(), { role: 'admin', note: null, createdBy: cid }, made)
    expect(await checkRedemption(em(), settings, { kind: 'invite', token, names: typed('dan') }, made)).toEqual({ ok: true, person: null, role: 'admin' })
    const id = crypto.randomUUID()
    const key = passkey()
    expect(await redeemLink(em(), deps, { kind: 'invite', token, names: typed('dan'), wayIn: key, personId: id }, made)).toEqual({
      ok: true,
      personId: id,
      username: 'dan',
      role: 'admin',
      wayIn: { passkeyId: key.passkey.id },
    })
    expect(await em().findOneOrFail(User, { id })).toMatchObject({ username: 'dan', displayName: 'Dan', role: 'admin', passwordHash: null })
    expect(await em().findOneOrFail(Invite, { tokenHash: hashToken(token) })).toMatchObject({ personId: id, usedAt: made.toISOString() })
    expect(await em().findOneOrFail(Passkey, { id: key.passkey.id })).toMatchObject({ personId: id, credentialId: key.passkey.credentialId })
    expect(started).toHaveLength(1)
    expect(started[0].inTransaction).toBe(true)
  })

  test('a start that fails undoes it all: nobody made, the invite still usable', async () => {
    const { em, cid, deps } = await setUp()
    const { token } = await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)
    const failing = { ...deps, startUser: async () => Promise.reject(new Error('no plan')) }
    await expect(redeemLink(em(), failing, { kind: 'invite', token, names: typed('dan'), wayIn: password }, made)).rejects.toThrow('no plan')
    expect(await em().count(User, { username: 'dan' })).toBe(0)
    expect(await usedAt(em(), token)).toBeNull()
    expect((await redeemLink(em(), deps, { kind: 'invite', token, names: typed('dan'), wayIn: password }, made)).ok).toBe(true)
  })

  test('another unique key refusing it (here: a start that makes someone who exists), with a password: thrown, not a way in taken; nothing made', async () => {
    const { em, cid, deps } = await setUp()
    const { token } = await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)
    const clashing = { ...deps, startUser: async (em: EntityManager) => void (await createUser(em, { username: 'bea', displayName: 'Bea', role: 'member' })) }
    await expect(redeemLink(em(), clashing, { kind: 'invite', token, names: typed('dan'), wayIn: password }, made)).rejects.toBeInstanceOf(
      UniqueConstraintViolationException,
    )
    expect(await em().count(User, { username: 'dan' })).toBe(0)
    expect(await usedAt(em(), token)).toBeNull()
  })

  test('a username someone has: refused before and when it is used (taken meanwhile); the invite still usable', async () => {
    const { em, cid, deps } = await setUp()
    const { token } = await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)
    expect(await checkRedemption(em(), settings, { kind: 'invite', token, names: typed('bea') }, made)).toEqual({ ok: false, problem: 'usernameTaken' })
    // Free when checked, someone's when used.
    expect(await checkRedemption(em(), settings, { kind: 'invite', token, names: typed('dan') }, made)).toMatchObject({ ok: true })
    await createUser(em(), { username: 'dan', displayName: 'Another Dan', role: 'member' })
    expect(await redeemLink(em(), deps, { kind: 'invite', token, names: typed('dan'), wayIn: password }, made)).toEqual({ ok: false, problem: 'usernameTaken' })
    expect(await usedAt(em(), token)).toBeNull()
    expect(await redeemLink(em(), deps, { kind: 'invite', token, names: offered('dan'), wayIn: login('sub-dan') }, made)).toMatchObject({
      ok: true,
      username: 'dan-2',
    })
  })
})

describe('reset', () => {
  test('stores the way in and ends every session and unused sign-in or reset link of theirs; a password they had stays', async () => {
    const { em, bea, cid, deps } = await setUp()
    await sessionOf(em(), bea)
    const login = await createLink(em(), 'login', bea, made)
    const token = await createLink(em(), 'reset', bea, made, cid)
    expect(await checkRedemption(em(), settings, { kind: 'reset', token }, made)).toEqual({
      ok: true,
      person: { id: bea, username: 'bea', displayName: 'Bea' },
      role: 'member',
    })
    const key = passkey()
    expect(await redeemLink(em(), deps, { kind: 'reset', token, wayIn: key, personId: bea }, made)).toEqual({
      ok: true,
      personId: bea,
      username: 'bea',
      role: 'member',
      wayIn: { passkeyId: key.passkey.id },
    })
    expect(await em().count(Session, { personId: bea })).toBe(0)
    expect(await em().count(Invite, { tokenHash: hashToken(login) })).toBe(0)
    expect(await em().findOneOrFail(User, { id: bea })).toMatchObject({ passwordHash: 'scrypt$bea' })
    expect(await em().count(Passkey, { personId: bea })).toBe(1)
  })

  test('a first password: the caller’s EntityManager reads the person with it afterwards, as the answer does (hasPassword)', async () => {
    const { em, admin, cid, deps } = await setUp()
    // (cid resets their own: the link's maker is read too, to check they are an admin still.)
    for (const personId of [admin, cid]) {
      const token = await createLink(em(), 'reset', personId, made, cid)
      const request = em()
      expect(await checkRedemption(request, settings, { kind: 'reset', token }, made)).toMatchObject({ ok: true })
      expect(await redeemLink(request, deps, { kind: 'reset', token, wayIn: password }, made)).toMatchObject({ ok: true, personId })
      expect((await me(request, personId, settings)).hasPassword).toBe(true)
    }
  })

  test('revokes every API token of theirs, completed with a password or with a passkey; another person’s stay', async () => {
    const { em, bea, cid, deps } = await setUp()
    for (const wayIn of [password, passkey()]) {
      await makeApiToken(em(), bea, { name: 'A script', scope: 'write' }, made)
      await makeApiToken(em(), bea, { name: 'Another', scope: 'read' }, made)
      const theirs = await makeApiToken(em(), cid, { name: 'Cid’s', scope: 'write' }, made)
      const token = await createLink(em(), 'reset', bea, made, cid)
      expect(await redeemLink(em(), deps, { kind: 'reset', token, wayIn, personId: bea }, made)).toMatchObject({ ok: true })
      expect(await em().count(ApiToken, { personId: bea }), wayIn.kind).toBe(0)
      expect(await em().count(ApiToken, { id: theirs.row.id }), wayIn.kind).toBe(1)
    }
  })

  test('a person disabled since the link was made: unknown, and the link spent; for another person than the flow’s: the same', async () => {
    const { em, bea, cid, deps } = await setUp()
    const token = await createLink(em(), 'reset', bea, made, cid)
    await em().nativeUpdate(User, { id: bea }, { disabledAt: made.toISOString() })
    expect(await checkRedemption(em(), settings, { kind: 'reset', token }, made)).toEqual({ ok: false, problem: 'unknown' })
    expect(await redeemLink(em(), deps, { kind: 'reset', token, wayIn: password }, made)).toEqual({ ok: false, problem: 'unknown' })
    expect(await usedAt(em(), token)).not.toBeNull()
    await em().nativeUpdate(User, { id: bea }, { disabledAt: null })
    const again = await createLink(em(), 'reset', bea, made, cid)
    expect(await redeemLink(em(), deps, { kind: 'reset', token: again, wayIn: password, personId: cid }, made)).toEqual({ ok: false, problem: 'unknown' })
    expect(await em().findOneOrFail(User, { id: bea })).toMatchObject({ passwordHash: 'scrypt$bea' })
  })
})

describe('login (the command line’s)', () => {
  test('signs its person in, no way in stored; disabled since: unknown, and spent', async () => {
    const { em, bea, deps } = await setUp()
    const token = await createLink(em(), 'login', bea, made)
    expect(await redeemLink(em(), deps, { kind: 'login', token }, made)).toEqual({ ok: true, personId: bea, username: 'bea', role: 'member', wayIn: {} })
    const again = await createLink(em(), 'login', bea, made)
    await em().nativeUpdate(User, { id: bea }, { disabledAt: made.toISOString() })
    expect(await redeemLink(em(), deps, { kind: 'login', token: again }, made)).toEqual({ ok: false, problem: 'unknown' })
    expect(await usedAt(em(), again)).not.toBeNull()
  })
})

describe('the way in', () => {
  test("each stored for the person: a password's hash, a passkey, a provider's login", async () => {
    const { em, cid, deps } = await setUp()
    const invite = async () => (await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)).token
    const withPassword = await redeemLink(em(), deps, { kind: 'invite', token: await invite(), names: typed('dan'), wayIn: password }, made)
    expect(await em().findOneOrFail(User, { username: 'dan' })).toMatchObject({ passwordHash: password.hash })
    expect(withPassword).toMatchObject({ ok: true, wayIn: {} })
    const withLogin = await redeemLink(em(), deps, { kind: 'invite', token: await invite(), names: typed('eve'), wayIn: login('sub-eve') }, made)
    const identityId = withLogin.ok ? withLogin.wayIn.identityId : undefined
    expect(await em().findOneOrFail(Identity, { id: identityId })).toMatchObject({
      provider: issuer,
      subject: 'sub-eve',
      email: 'sub-eve@example.com',
      personId: withLogin.ok ? withLogin.personId : '',
      createdAt: made.toISOString(),
    })
  })

  test('a passkey or a login someone has: wayInTaken, nobody made, the link unused', async () => {
    const { em, cid, deps } = await setUp()
    const invite = async () => (await createInvite(em(), { role: 'member', note: null, createdBy: cid }, made)).token
    const key = passkey()
    await redeemLink(em(), deps, { kind: 'invite', token: await invite(), names: typed('dan'), wayIn: key }, made)
    await redeemLink(em(), deps, { kind: 'invite', token: await invite(), names: offered('eve'), wayIn: login('sub-eve') }, made)
    for (const wayIn of [passkey(key.passkey.credentialId), login('sub-eve')]) {
      const token = await invite()
      expect(await redeemLink(em(), deps, { kind: 'invite', token, names: typed('fay'), wayIn }, made), wayIn.kind).toEqual({
        ok: false,
        problem: 'wayInTaken',
      })
      expect(await usedAt(em(), token)).toBeNull()
    }
    expect(await em().count(User, { username: 'fay' })).toBe(0)
  })
})
