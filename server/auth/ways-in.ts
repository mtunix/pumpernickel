// A person's ways in (docs/reference.md, "Accounts and sign-in"): what lets them sign in with the settings there are
// now. The last one can't be removed (unlinking a provider's login, removing a passkey: 409), so nobody locks
// themselves out; the CLI's sign-in link is no way in (break-glass), nor is the account switcher's PIN.
import type { EntityManager } from '@mikro-orm/core'
import { User } from '../platform/users.ts'
import type { AuthSettings } from './settings.ts'
import { Identity, Passkey } from './entities.ts'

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
