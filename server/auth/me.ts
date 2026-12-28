// The person as the app is told them (GET /api/me), apart from the ways to sign in: it runs without Node, as the app
// without a server answers it too (standalone/app.ts).
import type { EntityManager } from '@mikro-orm/core'
import { User } from '../platform/users.ts'
import { getInstanceSetting } from '../settings/index.ts'
import type { AuthSettings, SignInMethod } from './settings.ts'

/** Which ways in there are, of the settings: none need saying with AUTH=none. */
export type WaysIn = Pick<AuthSettings, 'mode' | 'passwordLogin' | 'oidc' | 'passkeys'> | { mode: 'none' }

/** The ways to sign in settings offer (none with AUTH=none or header). */
export function signInMethods(settings: WaysIn): SignInMethod[] {
  if (settings.mode !== 'accounts') return []
  return [
    ...(settings.passwordLogin ? (['password'] as const) : []),
    ...(settings.oidc ? (['oidc'] as const) : []),
    ...(settings.passkeys ? (['passkey'] as const) : []),
  ]
}

/**
 * The person as GET /api/me (and a sign-in) answers. hasPassword: they have a password and it is a way in now;
 * hasPin: they set a PIN for the account switcher (AUTH=accounts only).
 */
export async function me(em: EntityManager, userId: string, settings: WaysIn) {
  const user = await em.findOneOrFail(User, { id: userId })
  // first: whether this is the account the migration to accounts gave every row there was (db.ts keeps its id): what
  // a device kept from before there were accounts (its offline queue, saved answers, settings) is theirs, and moves
  // to them on the device (client/offline/person-data.ts), never to anyone else, an admin included.
  const owner = await getInstanceSetting<string>(em, 'device_data_owner')
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    first: owner === user.id,
    auth: settings.mode,
    methods: signInMethods(settings),
    hasPassword: settings.mode === 'accounts' && settings.passwordLogin && !!user.passwordHash,
    hasPin: settings.mode === 'accounts' && !!user.switchPinHash,
  }
}
