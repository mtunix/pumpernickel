// A person's ways in (docs/reference/accounts.md, "Accounts and sign-in"): what lets them sign in with the settings
// there are now: a password, a passkey, a provider's login. Adding one (addWayIn: a passkey, a login linked) and
// removing one (removeWayIn) are here; the last one can't be removed, so nobody locks themselves out. The CLI's sign-in
// link is no way in (break-glass), nor is the account switcher's PIN.
//
// Re-authentication: before a lasting way into an account is added (a passkey: passkeys.ts; a provider's login linked:
// oidc.ts; a first password: auth.routes.ts), or a link is made that lets someone in (an admin's reset link and
// invite: people.ts), it must be the person and not someone using a session they left open (a shared device): from
// their own page, signed in less than 15 minutes ago, or giving their password where it is a way in. Someone without
// one (a passkey or a provider's login only) signs in again first. Removing a way in, or the switcher's PIN, needs
// none of this: neither lets anyone in elsewhere. A session the account switcher switched into (switch.ts) is never
// recent: whoever tapped the name (or knew the PIN) need not be the person, so only the password or a new sign-in
// proves it then.
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import { User } from '../platform/users.ts'
import { verifyPassword } from './passwords.ts'
import type { SignedIn, WayIn } from './sessions.ts'
import type { AuthSettings } from './settings.ts'
import { changeAccounts, LastAdmin } from './setup.ts'
import { Identity, Passkey, Session, type PasskeyRow } from './entities.ts'

/** How recent a sign-in must be to add a way in without the password. */
const recentSignInMs = 15 * 60_000

/** Whether the session began recently enough (recentSignInMs), and the switcher hasn't switched into it since. */
export const signedInRecently = (session: Pick<SignedIn, 'createdAt' | 'switchedInAt'>, now = Date.now()) =>
  !session.switchedInAt && now - Date.parse(session.createdAt) < recentSignInMs

/**
 * Whether the switcher switched into session at or after since (ms). A flow that adds a way in, begun before that, is
 * refused at its finish: whoever switched in may not be the person who began it (and proved it then).
 */
const switchedInSince = (session: Pick<SignedIn, 'switchedInAt'>, since: number) => !!session.switchedInAt && Date.parse(session.switchedInAt) >= since

/**
 * Whether session's person may add a way in now: 'ok' (signed in recently, or password is theirs), 'wrong' (a password
 * is a way in for them and password isn't it, or none is given), 'reauth' (not recently, and no password that is a
 * way in: sign in again).
 */
async function recentSignIn(em: EntityManager, settings: AuthSettings, session: SignedIn, password: unknown, now: number) {
  if (signedInRecently(session, now)) return 'ok'
  const user = await em.findOneOrFail(User, { id: session.userId }, { fields: ['passwordHash'] })
  const hash = settings.passwordLogin ? user.passwordHash : null
  if (!hash) return 'reauth'
  if (typeof password !== 'string' || !password) return 'wrong' // (none given: refused alike, but no guess: guards.ts)
  return (await verifyPassword(hash, password)).ok ? 'ok' : 'wrong'
}

/**
 * The page of a provider's callback, which can't carry one (a redirect): no header names it, so no request can claim
 * it (only mayFinishAdding takes it).
 */
export const atRedirect: unique symbol = Symbol('a redirect: no page')

/**
 * Who asks, as the request says. session: the device's active one; page: the person its X-Pumpernickel-Person names
 * (undefined: none), or atRedirect at a provider's callback; password: what the body sent, if anything.
 */
export type Asker = { session: SignedIn | undefined; page: string | typeof atRedirect | undefined; password?: unknown }

/**
 * Why adding a way in is refused: signIn (no session), person (a page not theirs), reauth (not recently: sign in
 * again), wrongPassword (a password that is a way in, and not it), signedOut (at the finish: not the one who began).
 */
export type AddRefusal = 'signIn' | 'person' | 'reauth' | 'wrongPassword' | 'signedOut'

/**
 * Whether asker may begin adding a way in (or making a link that lets someone in), checked in this order: a session
 * (signIn), their own page (person), then a recent sign-in (reauth) or the password where it is a way in
 * (wrongPassword). begun: now, for the finish (mayFinishAdding).
 */
export async function mayBeginAdding(
  em: EntityManager,
  settings: AuthSettings,
  asker: Asker,
  now = Date.now(),
): Promise<{ ok: true; begun: number } | { ok: false; refusal: AddRefusal }> {
  const { session } = asker
  if (!session) return { ok: false, refusal: 'signIn' }
  if (asker.page !== session.userId) return { ok: false, refusal: 'person' }
  const recent = await recentSignIn(em, settings, session, asker.password, now)
  if (recent === 'reauth') return { ok: false, refusal: 'reauth' }
  if (recent === 'wrong') return { ok: false, refusal: 'wrongPassword' }
  return { ok: true, begun: now }
}

/**
 * Whether a flow begun by flow.userId (in flow.sessionId, where the flow kept it) at flow.begun may finish now, checked
 * in this order: the same person (and session) still the device's active one (signedOut), their own page (person;
 * not asked of a redirect), not switched into since it began (reauth).
 */
export function mayFinishAdding(asker: Asker, flow: { userId: string; sessionId?: string; begun: number }): { ok: true } | { ok: false; refusal: AddRefusal } {
  const { session } = asker
  if (!session || session.userId !== flow.userId || (flow.sessionId !== undefined && session.sessionId !== flow.sessionId))
    return { ok: false, refusal: 'signedOut' }
  if (asker.page !== atRedirect && asker.page !== flow.userId) return { ok: false, refusal: 'person' }
  if (switchedInSince(session, flow.begun)) return { ok: false, refusal: 'reauth' }
  return { ok: true }
}

/** The most passkeys a person can have (for this RP ID). */
export const maxPasskeys = 20

/**
 * A way in to store, as its adapter checked it: a password (hashed outside any transaction: auth.routes.ts), a passkey
 * (a verified registration: passkeys.ts), a provider's login (a checked ID token: oidc.ts).
 */
export type NewWayIn =
  | { kind: 'password'; hash: string }
  | { kind: 'passkey'; passkey: Omit<PasskeyRow, 'personId'> }
  | { kind: 'identity'; issuer: string; subject: string; email: string | null }

/**
 * How many ways in the person userId has with settings: a password while password sign-in is on, their identities at
 * the current OIDC issuer, their passkeys for the current RP ID while passkeys are on. (An identity at an issuer, or a
 * passkey for a host, that settings no longer name counts for nothing: it can't sign in.)
 */
export async function waysIn(em: EntityManager, settings: AuthSettings, userId: string) {
  const user = await em.findOneOrFail(User, { id: userId }, { fields: ['passwordHash'] })
  const identities = settings.oidc ? await em.count(Identity, { personId: userId, provider: settings.oidc.issuer }) : 0
  const passkeys = settings.passkeys ? await em.count(Passkey, { personId: userId, rpId: settings.passkeys.rpId }) : 0
  return (settings.passwordLogin && user.passwordHash ? 1 : 0) + identities + passkeys
}

/** Whether one of the person's ways in may be removed: they have another. */
export const removable = async (em: EntityManager, settings: AuthSettings, personId: string) => (await waysIn(em, settings, personId)) > 1

/** Whether the person may add a passkey (for the current RP ID): fewer than maxPasskeys. */
export const roomForPasskey = async (em: EntityManager, settings: AuthSettings, personId: string) =>
  !!settings.passkeys && (await em.count(Passkey, { personId, rpId: settings.passkeys.rpId })) < maxPasskeys

/**
 * Stores wayIn for personId inside tx (addWayIn's, or redeem.ts's with the link): what the session signed in with it
 * records. Throws UniqueConstraintViolationException when the passkey or the login is someone's already.
 */
export async function attachWayIn(tx: EntityManager, personId: string, wayIn: NewWayIn, now: Date): Promise<WayIn> {
  if (wayIn.kind === 'password') {
    await tx.nativeUpdate(User, { id: personId }, { passwordHash: wayIn.hash })
    return {}
  }
  if (wayIn.kind === 'passkey') {
    await tx.insert(Passkey, { ...wayIn.passkey, personId })
    return { passkeyId: wayIn.passkey.id }
  }
  const id = randomUUID()
  await tx.insert(Identity, { id, provider: wayIn.issuer, subject: wayIn.subject, personId, email: wayIn.email, createdAt: now.toISOString() })
  return { identityId: id }
}

/**
 * Stores a passkey or a provider's login for personId, signed in and past mayBeginAdding (and mayFinishAdding).
 * Refused: tooMany (a passkey, at maxPasskeys already), taken (a credential or a login someone has; also one stored
 * meanwhile), mine (a login: theirs already), already (a login: they have one at the issuer). removable: whether it
 * may be removed again (another way in besides it).
 */
export async function addWayIn(
  em: EntityManager,
  settings: AuthSettings,
  personId: string,
  wayIn: Exclude<NewWayIn, { kind: 'password' }>,
  now = new Date(),
): Promise<{ ok: true; wayIn: WayIn; removable: boolean } | { ok: false; problem: 'tooMany' | 'taken' | 'mine' | 'already' }> {
  if (wayIn.kind === 'identity') {
    const linked = await em.findOne(Identity, { provider: wayIn.issuer, subject: wayIn.subject })
    if (linked) return { ok: false, problem: linked.personId === personId ? 'mine' : 'taken' }
    if (await em.count(Identity, { provider: wayIn.issuer, personId })) return { ok: false, problem: 'already' }
  }
  let added
  try {
    added = await em.transactional(async (tx) => {
      if (wayIn.kind === 'passkey' && (await tx.count(Passkey, { personId, rpId: wayIn.passkey.rpId })) >= maxPasskeys) return undefined
      return attachWayIn(tx, personId, wayIn, now)
    })
  } catch (error) {
    if (error instanceof UniqueConstraintViolationException) return { ok: false, problem: 'taken' }
    throw error
  }
  if (!added) return { ok: false, problem: 'tooMany' }
  return { ok: true, wayIn: added, removable: await removable(em, settings, personId) }
}

/** Refused: the person would have no way in left. */
class LastWayIn extends Error {}

/** Whether text is a UUID (passkeys' and identities' ids; anything else would be an error in Postgres's uuid column). */
const isUuid = (text: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text)

/**
 * Removes the person's passkey or provider's login id names (theirs, for the current RP ID or issuer; else notFound),
 * and ends the sessions signed in with it but keep (a lost phone's session doesn't outlive its way in). All or nothing,
 * one change of accounts at a time (changeAccounts): refused when it is their last way in (lastWayIn), or when no
 * admin could sign in afterwards (lastAdmin).
 */
export async function removeWayIn(
  em: EntityManager,
  settings: AuthSettings,
  personId: string,
  which: { kind: 'passkey' | 'identity'; id: string },
  keep?: string,
): Promise<'removed' | 'notFound' | 'lastWayIn' | 'lastAdmin'> {
  const id = which.id.toLowerCase()
  if (!isUuid(id)) return 'notFound'
  const found =
    which.kind === 'passkey'
      ? !!settings.passkeys && !!(await em.count(Passkey, { id, personId, rpId: settings.passkeys.rpId }))
      : !!settings.oidc && !!(await em.count(Identity, { id, personId, provider: settings.oidc.issuer }))
  if (!found) return 'notFound'
  const others = keep ? { id: { $ne: keep } } : {}
  try {
    await changeAccounts(em, settings, async (tx) => {
      if (which.kind === 'passkey') await tx.nativeDelete(Passkey, { id })
      else await tx.nativeDelete(Identity, { id })
      if ((await waysIn(tx, settings, personId)) < 1) throw new LastWayIn()
      await tx.nativeDelete(Session, { personId, ...(which.kind === 'passkey' ? { passkeyId: id } : { identityId: id }), ...others })
    })
  } catch (error) {
    if (error instanceof LastWayIn) return 'lastWayIn'
    if (error instanceof LastAdmin) return 'lastAdmin'
    throw error
  }
  return 'removed'
}
