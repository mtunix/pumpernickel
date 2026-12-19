// A person's ways in (docs/reference.md, "Accounts and sign-in"): what lets them sign in with the settings there are
// now. The last one can't be removed (unlinking a provider's login, removing a passkey: 409), so nobody locks
// themselves out; the CLI's sign-in link is no way in (break-glass), nor is the account switcher's PIN.
//
// Re-authentication: before a lasting way into an account is added (a passkey: passkeys.ts; a provider's login linked:
// oidc.ts; a first password: auth.routes.ts), or a link is made that lets someone in (an admin's reset link and
// invite: people.ts), it must be the person and not someone using a session they left open (a shared device): from
// their own page, signed in less than 15 minutes ago, or giving their password where it is a way in. Someone without
// one (a passkey or a provider's login only) signs in again first. Removing a way in, or the switcher's PIN, needs
// none of this: neither lets anyone in elsewhere. A session the account switcher switched into (switch.ts) is never
// recent: whoever tapped the name (or knew the PIN) need not be the person, so only the password or a new sign-in
// proves it then.
import type { EntityManager } from '@mikro-orm/core'
import { User } from '../platform/users.ts'
import { verifyPassword } from './passwords.ts'
import type { SignedIn } from './sessions.ts'
import type { AuthSettings } from './settings.ts'
import { Identity, Passkey } from './entities.ts'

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
 * is a way in for them and password isn't it), 'reauth' (not recently, and no password that is a way in: sign in again).
 */
async function recentSignIn(em: EntityManager, settings: AuthSettings, session: SignedIn, password: unknown, now: number) {
  if (signedInRecently(session, now)) return 'ok'
  const user = await em.findOneOrFail(User, { id: session.userId }, { fields: ['passwordHash'] })
  const hash = settings.passwordLogin ? user.passwordHash : null
  if (!hash) return 'reauth'
  return (await verifyPassword(hash, typeof password === 'string' ? password : '')).ok ? 'ok' : 'wrong'
}

/**
 * Who asks, as the request says. session: the device's active one; page: the person its X-Pumpernickel-Person names
 * (undefined: none), or 'redirect' at a provider's callback, which can't carry it (only mayFinishAdding takes that);
 * password: what the body sent, if anything.
 */
export type Asker = { session: SignedIn | undefined; page: string | undefined; password?: unknown }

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
  if (asker.page !== 'redirect' && asker.page !== flow.userId) return { ok: false, refusal: 'person' }
  if (switchedInSince(session, flow.begun)) return { ok: false, refusal: 'reauth' }
  return { ok: true }
}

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

/** Refused: the person would have no way in left. */
export class LastWayIn extends Error {}
