// A person's ways in (ways-in.ts), at the module: whether a session may begin and finish adding one (re-authentication),
// adding a passkey or a provider's login, removing one (never the last), and what counts. SQLite in memory, times
// passed as now; where SQLite and PostgreSQL can differ (an id that is no UUID, two removals at once) on both.
import type { EntityManager } from '@mikro-orm/core'
import { describeDatabases, type TestDatabase, testDatabase, testDatabases } from '../testing/test-databases.ts'
import { meeting, readsMeet } from '../testing/overlap.ts'
import type { Orm } from '../platform/orm.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { hashPassword } from './passwords.ts'
import type { SignedIn } from './request-auth.ts'
import { authSettings } from './settings.ts'
import { Device, Identity, Passkey, Session } from './entities.ts'
import { addWayIn, atRedirect, maxPasskeys, mayBeginAdding, mayFinishAdding, removable, removeWayIn, type NewWayIn } from './ways-in.ts'

const issuer = 'https://id.example'
/** Password sign-in, passkeys at pn.example, and a provider at issuer. */
const settings = authSettings({ PUBLIC_URL: 'https://pn.example', OIDC_ISSUER: issuer, OIDC_CLIENT_ID: 'pn', OIDC_CLIENT_SECRET: 'secret' })
const password = 'ann has a long password'
const signedInAt = Date.parse('2026-12-19T10:00:00.000Z')
const minute = 60_000

/** The admin ann (with password: she can sign in) and the member bea (no way in yet). */
async function setUp(database?: TestDatabase) {
  const { orm } = await (database ? database.open() : testDatabase())
  const ann = await firstUserId(orm.em.fork())
  await orm.em.fork().nativeUpdate(User, { id: ann }, { username: 'ann', passwordHash: await hashPassword(password) })
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  return { orm, em: () => orm.em.fork(), ann, bea }
}

/** A session of userId, signed in at signedInAt (and switched into at switchedInAt). */
const session = (userId: string, switchedInAt?: number): SignedIn => ({
  sessionId: crypto.randomUUID(),
  userId,
  method: 'password',
  createdAt: new Date(signedInAt).toISOString(),
  switchedInAt: switchedInAt === undefined ? null : new Date(switchedInAt).toISOString(),
})

/** A passkey to add (for pn.example unless rpId). */
const passkey = (rpId = 'pn.example', credentialId = `cred-${crypto.randomUUID()}`): Extract<NewWayIn, { kind: 'passkey' }> => ({
  kind: 'passkey',
  passkey: {
    id: crypto.randomUUID(),
    credentialId,
    rpId,
    publicKey: 'pk',
    counter: 0,
    transports: null,
    deviceType: 'singleDevice',
    backedUp: false,
    name: 'Phone',
    createdAt: new Date(signedInAt).toISOString(),
    lastUsedAt: null,
  },
})

/** A provider's login to add (at issuer unless another). */
const login = (subject: string, at = issuer): Extract<NewWayIn, { kind: 'identity' }> => ({ kind: 'identity', issuer: at, subject, email: null })

/** A device with personId's session on it, signed in with wayIn: its session's id. */
async function signedInWith(em: EntityManager, personId: string, wayIn: { passkeyId?: string; identityId?: string } = {}) {
  const at = new Date().toISOString()
  const deviceId = crypto.randomUUID()
  const id = crypto.randomUUID()
  await em.insert(Device, { id: deviceId, tokenHash: crypto.randomUUID(), userAgent: null, activePersonId: personId, createdAt: at, lastUsedAt: at })
  await em.insert(Session, { id, deviceId, personId, method: 'passkey', createdAt: at, lastUsedAt: at, expiresAt: at, ...wayIn })
  return id
}

const sessionsOf = async (orm: Orm, personId: string) => (await orm.em.fork().find(Session, { personId })).map((row) => row.id).sort()

describe('mayBeginAdding', () => {
  test('a session first, then the page: no session is signIn; a page missing or someone else’s is person, before any password', async () => {
    const { em, ann, bea } = await setUp()
    const now = signedInAt + minute
    expect(await mayBeginAdding(em(), settings, { session: undefined, page: ann }, now)).toEqual({ ok: false, refusal: 'signIn' })
    // (Past the 15 minutes, with a wrong password: the page is refused first, so the password isn't even checked.)
    for (const page of [undefined, bea, 'redirect'])
      expect(await mayBeginAdding(em(), settings, { session: session(ann), page, password: 'wrong one' }, signedInAt + 16 * minute)).toEqual({
        ok: false,
        refusal: 'person',
      })
    expect(await mayBeginAdding(em(), settings, { session: session(ann), page: ann }, now)).toEqual({ ok: true, begun: now })
  })

  test('recent: less than 15 minutes after signing in; then the password where it is a way in, else sign in again', async () => {
    const { em, ann, bea } = await setUp()
    const asAnn = (password: unknown, now: number) => mayBeginAdding(em(), settings, { session: session(ann), page: ann, password }, now)
    const late = signedInAt + 15 * minute
    expect(await asAnn(undefined, late - 1)).toEqual({ ok: true, begun: late - 1 })
    expect(await asAnn(undefined, late)).toEqual({ ok: false, refusal: 'wrongPassword' })
    expect(await asAnn('not her password', late)).toEqual({ ok: false, refusal: 'wrongPassword' })
    expect(await asAnn(password, late)).toEqual({ ok: true, begun: late })
    // Bea has no password (a passkey or a login only): sign in again.
    expect(await mayBeginAdding(em(), settings, { session: session(bea), page: bea, password: 'anything' }, late)).toEqual({ ok: false, refusal: 'reauth' })
    // Password sign-in off: Ann's password is no way in, so it proves nothing.
    const off = { ...settings, passwordLogin: false }
    expect(await mayBeginAdding(em(), off, { session: session(ann), page: ann, password }, late)).toEqual({ ok: false, refusal: 'reauth' })
  })

  test('a session the switcher switched into is never recent: only the password proves it', async () => {
    const { em, ann, bea } = await setUp()
    const now = signedInAt + minute
    const switched = session(bea, signedInAt + 30_000)
    expect(await mayBeginAdding(em(), settings, { session: switched, page: bea }, now)).toEqual({ ok: false, refusal: 'reauth' })
    expect(await mayBeginAdding(em(), settings, { session: session(ann, signedInAt), page: ann, password }, now)).toEqual({ ok: true, begun: now })
    expect(await mayBeginAdding(em(), settings, { session: session(ann, signedInAt), page: ann }, now)).toEqual({ ok: false, refusal: 'wrongPassword' })
  })
})

describe('mayFinishAdding', () => {
  const ann = crypto.randomUUID()
  const begun = signedInAt + minute

  test('the same person (and session, where the flow kept it) still active, else signedOut; their page, unless a redirect', () => {
    const mine = session(ann)
    const flow = { userId: ann, sessionId: mine.sessionId, begun }
    expect(mayFinishAdding({ session: mine, page: ann }, flow)).toEqual({ ok: true })
    expect(mayFinishAdding({ session: undefined, page: ann }, flow)).toEqual({ ok: false, refusal: 'signedOut' })
    expect(mayFinishAdding({ session: session(crypto.randomUUID()), page: ann }, flow)).toEqual({ ok: false, refusal: 'signedOut' })
    // Another session of hers: refused where the flow kept its session (a passkey's), not where it didn't (a login's).
    expect(mayFinishAdding({ session: session(ann), page: ann }, flow)).toEqual({ ok: false, refusal: 'signedOut' })
    expect(mayFinishAdding({ session: session(ann), page: atRedirect }, { userId: ann, begun })).toEqual({ ok: true })
    for (const page of [undefined, crypto.randomUUID()]) expect(mayFinishAdding({ session: mine, page }, flow)).toEqual({ ok: false, refusal: 'person' })
  })

  test('switched into at or after it began: reauth; before: fine', () => {
    for (const [at, answer] of [
      [begun - 1, { ok: true }],
      [begun, { ok: false, refusal: 'reauth' }],
      [begun + minute, { ok: false, refusal: 'reauth' }],
    ] as const) {
      const switched = session(ann, at)
      expect(mayFinishAdding({ session: switched, page: atRedirect }, { userId: ann, begun }), String(at - begun)).toEqual(answer)
    }
  })
})

describe('addWayIn', () => {
  test(`a passkey: stored for the person, at most ${maxPasskeys}; a credential someone has is taken`, async () => {
    const { orm, em, ann, bea } = await setUp()
    const first = passkey()
    const added = await addWayIn(em(), settings, bea, first)
    expect(added).toEqual({ ok: true, wayIn: { passkeyId: first.passkey.id }, removable: false }) // (her only way in)
    expect(await orm.em.fork().findOneOrFail(Passkey, { id: first.passkey.id })).toMatchObject({ personId: bea, credentialId: first.passkey.credentialId })
    expect(await addWayIn(em(), settings, ann, passkey('pn.example', first.passkey.credentialId))).toEqual({ ok: false, problem: 'taken' })
    expect(await addWayIn(em(), settings, ann, passkey())).toMatchObject({ ok: true, removable: true }) // (and her password)
    for (let n = 1; n < maxPasskeys; n++) expect((await addWayIn(em(), settings, bea, passkey())).ok).toBe(true)
    expect(await addWayIn(em(), settings, bea, passkey())).toEqual({ ok: false, problem: 'tooMany' })
    expect(await orm.em.fork().count(Passkey, { personId: bea })).toBe(maxPasskeys)
    // (Only those for this RP ID count: one made for another host leaves room.)
    await orm.em.fork().nativeUpdate(Passkey, { id: first.passkey.id }, { rpId: 'old.example' })
    expect((await addWayIn(em(), settings, bea, passkey())).ok).toBe(true)
  })

  test("a provider's login: stored for the person; theirs already is mine, someone else's taken, a second at the issuer already", async () => {
    const { orm, em, ann, bea } = await setUp()
    const added = await addWayIn(em(), settings, bea, login('sub-bea'))
    expect(added).toMatchObject({ ok: true, removable: false })
    const identityId = added.ok ? added.wayIn.identityId : undefined
    expect(await orm.em.fork().findOneOrFail(Identity, { id: identityId })).toMatchObject({ personId: bea, provider: issuer, subject: 'sub-bea' })
    expect(await addWayIn(em(), settings, bea, login('sub-bea'))).toEqual({ ok: false, problem: 'mine' })
    expect(await addWayIn(em(), settings, ann, login('sub-bea'))).toEqual({ ok: false, problem: 'taken' })
    expect(await addWayIn(em(), settings, bea, login('sub-bea-2'))).toEqual({ ok: false, problem: 'already' })
    expect(await addWayIn(em(), settings, ann, login('sub-ann'))).toMatchObject({ ok: true, removable: true })
    expect(await orm.em.fork().count(Identity, {})).toBe(2)
  })
})

describe('removeWayIn', () => {
  test('never the last way in: refused, nothing deleted, no session ended; a PIN, a passkey for another host or a login at another issuer is no way in', async () => {
    const { orm, em, bea } = await setUp()
    await orm.em.fork().nativeUpdate(User, { id: bea }, { switchPinHash: await hashPassword('1234') })
    const key = passkey()
    await addWayIn(em(), settings, bea, key)
    await addWayIn(em(), { ...settings, passkeys: { ...settings.passkeys!, rpId: 'old.example' } }, bea, passkey('old.example'))
    await addWayIn(em(), { ...settings, oidc: { ...settings.oidc!, issuer: 'https://old.example' } }, bea, login('sub-bea', 'https://old.example'))
    const withIt = await signedInWith(orm.em.fork(), bea, { passkeyId: key.passkey.id })
    expect(await removable(em(), settings, bea)).toBe(false)
    expect(await removeWayIn(em(), settings, bea, { kind: 'passkey', id: key.passkey.id })).toBe('lastWayIn')
    expect(await orm.em.fork().count(Passkey, { id: key.passkey.id })).toBe(1)
    expect(await sessionsOf(orm, bea)).toEqual([withIt])
  })

  test('with another way in: removed, and the sessions signed in with it end but the one kept; the others stay', async () => {
    const { orm, em, ann } = await setUp()
    const key = passkey()
    await addWayIn(em(), settings, ann, key)
    const added = await addWayIn(em(), settings, ann, login('sub-ann'))
    const identityId = added.ok ? added.wayIn.identityId! : ''
    const [lostPhone, here, withPassword, withLogin] = [
      await signedInWith(orm.em.fork(), ann, { passkeyId: key.passkey.id }),
      await signedInWith(orm.em.fork(), ann, { passkeyId: key.passkey.id }),
      await signedInWith(orm.em.fork(), ann),
      await signedInWith(orm.em.fork(), ann, { identityId }),
    ]
    expect(await removable(em(), settings, ann)).toBe(true)
    expect(await removeWayIn(em(), settings, ann, { kind: 'passkey', id: key.passkey.id.toUpperCase() }, here)).toBe('removed')
    expect(await orm.em.fork().count(Passkey, {})).toBe(0)
    expect(await sessionsOf(orm, ann)).toEqual([here, withPassword, withLogin].sort())
    expect(lostPhone).not.toBe(here)
    // A login likewise, without one kept: every session signed in with it.
    expect(await removeWayIn(em(), settings, ann, { kind: 'identity', id: identityId })).toBe('removed')
    expect(await orm.em.fork().count(Identity, {})).toBe(0)
    expect(await sessionsOf(orm, ann)).toEqual([here, withPassword].sort())
  })

  test("another person's, another RP ID's or issuer's: notFound, nothing removed", async () => {
    const { orm, em, ann, bea } = await setUp()
    const key = passkey()
    await addWayIn(em(), settings, ann, key)
    const added = await addWayIn(em(), settings, ann, login('sub-ann'))
    const identityId = added.ok ? added.wayIn.identityId! : ''
    expect(await removeWayIn(em(), settings, bea, { kind: 'passkey', id: key.passkey.id })).toBe('notFound')
    expect(await removeWayIn(em(), settings, bea, { kind: 'identity', id: identityId })).toBe('notFound')
    expect(await removeWayIn(em(), settings, ann, { kind: 'identity', id: key.passkey.id })).toBe('notFound') // (a passkey's id)
    const elsewhere = { ...settings, passkeys: { ...settings.passkeys!, rpId: 'new.example' }, oidc: { ...settings.oidc!, issuer: 'https://new.example' } }
    expect(await removeWayIn(em(), elsewhere, ann, { kind: 'passkey', id: key.passkey.id })).toBe('notFound')
    expect(await removeWayIn(em(), elsewhere, ann, { kind: 'identity', id: identityId })).toBe('notFound')
    expect(await removeWayIn(em(), { ...settings, passkeys: undefined, oidc: undefined }, ann, { kind: 'passkey', id: key.passkey.id })).toBe('notFound')
    expect([await orm.em.fork().count(Passkey, {}), await orm.em.fork().count(Identity, {})]).toEqual([1, 1])
  })

  test('while no admin can sign in (the setup pending), every change of accounts is refused: lastAdmin', async () => {
    const { orm, em, ann, bea } = await setUp()
    await orm.em.fork().nativeUpdate(User, { id: ann }, { passwordHash: null })
    await orm.em.fork().nativeUpdate(User, { id: bea }, { passwordHash: await hashPassword('bea has a long password') })
    const key = passkey()
    await addWayIn(em(), settings, bea, key)
    expect(await removeWayIn(em(), settings, bea, { kind: 'passkey', id: key.passkey.id })).toBe('lastAdmin')
    expect(await orm.em.fork().count(Passkey, {})).toBe(1)
  })
})

describeDatabases(testDatabases)('removeWayIn on $name', (database: TestDatabase) => {
  test('an id that is no UUID is notFound (never an error of the uuid column)', async () => {
    const { em, ann } = await setUp(database)
    for (const kind of ['passkey', 'identity'] as const)
      for (const id of ['not-a-uuid', '0'.repeat(36), '-'.repeat(36), '00000000-0000-4000-8000-00000000000g'])
        expect(await removeWayIn(em(), settings, ann, { kind, id }), `${kind} ${id}`).toBe('notFound')
  })

  test("two removals at once of a person's last two ways in: one is refused", async () => {
    const { orm, em, bea } = await setUp(database)
    const [one, two] = [passkey(), passkey()]
    await addWayIn(em(), settings, bea, one)
    await addWayIn(em(), settings, bea, two)
    // Both have found their passkey before either goes on, and the first keeps its transaction open until the second, had
    // it been let through, would have asked for its own: with both open each sees the other's passkey still there (a
    // Postgres server lets them run side by side).
    const found = meeting(2)
    const transactions: string[] = []
    const remove = (id: string) => {
      const own = readsMeet(em(), found)
      const transactional = own.transactional.bind(own)
      own.transactional = async (work, options) => {
        transactions.push('begins')
        const working: typeof work = async (tx) => {
          const done = await work(tx)
          await new Promise((resolve) => setImmediate(resolve))
          return done
        }
        return transactional(working, options).finally(() => transactions.push('ended'))
      }
      return removeWayIn(own, settings, bea, { kind: 'passkey', id })
    }
    const answers = await Promise.all([remove(one.passkey.id), remove(two.passkey.id)])
    expect(transactions).toEqual(['begins', 'ended', 'begins', 'ended'])
    expect(answers.sort()).toEqual(['lastWayIn', 'removed'])
    expect(await orm.em.fork().count(Passkey, { personId: bea })).toBe(1)
  })
})
