// One-time links (links.ts): invites (the role they give, a week) and reset links (a person's, a day), next to the
// setup and sign-in links; each until it expires (used once: redeem.test.ts).
import { testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId, User } from '../platform/users.ts'
import { checkInvite, checkLink, createInvite, createLink, linkLifetimeMs } from './links.ts'
import { Invite } from './entities.ts'
import { hashToken } from './tokens.ts'

const made = new Date('2026-12-17T10:00:00.000Z')
const later = (ms: number) => new Date(made.getTime() + ms)

test('lifetimes: an invite a week, a reset link a day, the setup link a day, a sign-in link 15 minutes', () => {
  expect(linkLifetimeMs).toEqual({ invite: 7 * 86_400_000, reset: 86_400_000, setup: 86_400_000, login: 15 * 60_000 })
})

test('an invite: its role, a week; only its hash stored; it is no link of another kind', async () => {
  const { orm } = await testDatabase()
  const admin = await firstUserId(orm.em.fork())
  const { token, id, expiresAt } = await createInvite(orm.em.fork(), { role: 'admin', note: 'For Bea', createdBy: admin }, made)
  expect(id).toBe(hashToken(token))
  expect(expiresAt).toBe('2026-12-24T10:00:00.000Z')
  const row = await orm.em.fork().findOneOrFail(Invite, { tokenHash: id })
  expect({ ...row }).toMatchObject({ kind: 'invite', role: 'admin', note: 'For Bea', personId: null, createdBy: admin, usedAt: null })
  expect(JSON.stringify(row)).not.toContain(token)

  expect(await checkInvite(orm.em.fork(), token, later(linkLifetimeMs.invite - 1))).toEqual({ ok: true, role: 'admin' })
  expect(await checkInvite(orm.em.fork(), token, later(linkLifetimeMs.invite))).toEqual({ ok: false, problem: 'expired' })
  expect(await checkLink(orm.em.fork(), 'reset', token, made)).toEqual({ ok: false, problem: 'unknown' })
  expect(await checkInvite(orm.em.fork(), 'not a token', made)).toEqual({ ok: false, problem: 'unknown' })
})

test('several invites are open at once; a reset link replaces the person’s earlier unused one', async () => {
  const { orm } = await testDatabase()
  const admin = await firstUserId(orm.em.fork())
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const first = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: admin }, made)
  const second = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: admin }, made)
  expect((await checkInvite(orm.em.fork(), first.token, made)).ok).toBe(true)
  expect((await checkInvite(orm.em.fork(), second.token, made)).ok).toBe(true)

  const old = await createLink(orm.em.fork(), 'reset', bea, made, admin)
  const reset = await createLink(orm.em.fork(), 'reset', bea, made, admin)
  expect(await checkLink(orm.em.fork(), 'reset', old, made)).toEqual({ ok: false, problem: 'unknown' })
  expect(await checkLink(orm.em.fork(), 'reset', reset, later(linkLifetimeMs.reset - 1))).toEqual({ ok: true, personId: bea })
  expect(await checkLink(orm.em.fork(), 'reset', reset, later(linkLifetimeMs.reset))).toEqual({ ok: false, problem: 'expired' })
  expect(await checkInvite(orm.em.fork(), reset, made)).toEqual({ ok: false, problem: 'unknown' })
})

test('a sign-in link replaces the person’s earlier unused one; their reset link and another person’s sign-in link stay', async () => {
  const { orm } = await testDatabase()
  const ann = await firstUserId(orm.em.fork())
  const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
  const reset = await createLink(orm.em.fork(), 'reset', bea, made, ann)
  const anns = await createLink(orm.em.fork(), 'login', ann, made)
  const old = await createLink(orm.em.fork(), 'login', bea, made)
  const login = await createLink(orm.em.fork(), 'login', bea, made)
  expect(await checkLink(orm.em.fork(), 'login', old, made)).toEqual({ ok: false, problem: 'unknown' })
  expect(await checkLink(orm.em.fork(), 'login', login, made)).toEqual({ ok: true, personId: bea })
  expect(await checkLink(orm.em.fork(), 'login', anns, made)).toEqual({ ok: true, personId: ann })
  expect(await checkLink(orm.em.fork(), 'reset', reset, made)).toEqual({ ok: true, personId: bea })
})

test('an invite or a reset link works only while its maker is an admin who can sign in; a link without a maker (CLI) stays', async () => {
  const { orm } = await testDatabase()
  const em = () => orm.em.fork()
  const ann = await firstUserId(em())
  const cid = await createUser(em(), { username: 'cid', displayName: 'Cid', role: 'admin' })
  const links = async () => ({
    invite: (await createInvite(em(), { role: 'admin', note: null, createdBy: cid }, made)).token,
    reset: await createLink(em(), 'reset', ann, made, cid),
    cli: await createLink(em(), 'login', ann, made),
  })
  const works = async (made: Awaited<ReturnType<typeof links>>) => [
    (await checkInvite(em(), made.invite, later(1))).ok,
    (await checkLink(em(), 'reset', made.reset, later(1))).ok,
    (await checkLink(em(), 'login', made.cli, later(1))).ok,
  ]

  const disabled = await links()
  await em().nativeUpdate(User, { id: cid }, { disabledAt: made.toISOString() }) // also how a deleted account is kept
  expect(await works(disabled)).toEqual([false, false, true])

  await em().nativeUpdate(User, { id: cid }, { disabledAt: null, role: 'member' })
  const demoted = await links()
  expect(await works(demoted)).toEqual([false, false, true])

  await em().nativeUpdate(User, { id: cid }, { role: 'admin' })
  expect(await works(await links())).toEqual([true, true, true])
})
