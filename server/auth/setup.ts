// The first admin (docs/reference/accounts.md, "Accounts and sign-in"). The migrations made an admin without a
// password, who holds the data there was. At start, with AUTH=accounts, while no admin can sign in:
// - ADMIN_USERNAME + ADMIN_PASSWORD set: they become that admin's name and password (never over a password there is);
// - else a setup link is printed to the log, a new one at every start (older ones stop working), valid 24 hours,
//   once: opening it claims the admin with a name, a display name and a password (auth.routes.ts). Then the setup is
//   closed: its route answers 404 while an admin can sign in.
// And the rule over every change of accounts (changeAccounts: people.ts, header.ts, ways-in.ts, deleting one's own):
// never leave the instance without an admin who can sign in.
import type { EntityManager } from '@mikro-orm/core'
import type { Orm } from '../platform/orm.ts'
import { User } from '../platform/users.ts'
import { createLink } from './links.ts'
import { hashPassword } from './passwords.ts'
import type { AuthSettings } from './settings.ts'
import { headerProvider, Identity, Invite, Passkey } from './entities.ts'

/**
 * Whether an admin can sign in (and so the setup is closed, and a change of accounts may go ahead: people.ts): one who
 * isn't disabled and has a way in that settings offer:
 * - AUTH=accounts: a password while password sign-in is on, a login of the OIDC provider (an identity at its
 *   issuer) while OIDC is set up, or a passkey for the current RP ID while passkeys are on;
 * - AUTH=header: the proxy's identity, i.e. they came through the proxy at least once. (Every name in AUTH_ADMINS
 *   becomes an admin at its first request, but a name that never came can't be told from a typo, and an account the
 *   proxy names stays usable only while it isn't disabled: so only those who came count, which keeps an admin who came
 *   an admin, and able to manage the others, until another one has.)
 */
export async function adminCanSignIn(em: EntityManager, settings: AuthSettings) {
  const admins = await em.find(User, { role: 'admin', disabledAt: null }, { fields: ['id', 'passwordHash'] })
  if (!admins.length) return false
  const ids = admins.map((admin) => admin.id)
  if (settings.mode === 'header') return (await em.count(Identity, { provider: headerProvider, personId: { $in: ids } })) > 0
  if (settings.passwordLogin && admins.some((admin) => admin.passwordHash)) return true
  if (settings.oidc && (await em.count(Identity, { provider: settings.oidc.issuer, personId: { $in: ids } })) > 0) return true
  return !!settings.passkeys && (await em.count(Passkey, { rpId: settings.passkeys.rpId, personId: { $in: ids } })) > 0
}

/** Refused: afterwards no admin could sign in. */
export class LastAdmin extends Error {}

let changing: Promise<unknown> = Promise.resolve()

/**
 * Runs work when the account changes before it are done, one at a time in this process (changeAccounts, and the
 * accounts AUTH=header makes: auth/header.ts): the server is one process (as its rate limits assume).
 */
export function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = changing.then(work)
  changing = run.catch(() => {})
  return run
}

/**
 * Changes accounts with change, in a transaction, all or nothing; refused (LastAdmin, nothing changed) when afterwards
 * no admin could sign in (with settings' ways in). One change at a time (oneAtATime), so that two at once (two admins
 * demoting each other) can't both see the other still there.
 */
export function changeAccounts<T>(em: EntityManager, settings: AuthSettings, change: (tx: EntityManager) => Promise<T>): Promise<T> {
  return oneAtATime(() =>
    em.transactional(async (tx) => {
      const result = await change(tx)
      if (!(await adminCanSignIn(tx, settings))) throw new LastAdmin()
      return result
    }),
  )
}

/** The admin the setup claims: the oldest who isn't disabled (the one the migrations made, with the data). */
export async function adminToClaim(em: EntityManager) {
  const [admin] = await em.find(User, { role: 'admin', disabledAt: null }, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], limit: 1 })
  return admin
}

/** Where the links in the log point: PUBLIC_URL, else a stand-in the reader replaces. */
export const linkBase = (settings: AuthSettings) => settings.publicUrl ?? 'http://<this server>'

/**
 * At start (main.ts), with AUTH=accounts: ADMIN_USERNAME/ADMIN_PASSWORD, or the setup link, while no admin can sign
 * in (see the top). log hears what was done, the link included. Throws when ADMIN_USERNAME is another person's name.
 */
export async function prepareAdmin(orm: Orm, settings: AuthSettings, log: (message: string) => void, now = new Date()) {
  if (settings.mode !== 'accounts') return
  const em = orm.em.fork()
  if (await adminCanSignIn(em, settings)) {
    await em.nativeDelete(Invite, { kind: 'setup' })
    if (settings.admin) log('ADMIN_USERNAME and ADMIN_PASSWORD are not used: an admin can sign in already (a password set is never overwritten).')
    return
  }
  const admin = await adminToClaim(em)
  if (!admin) throw new Error('There is no admin in the users table who is not disabled, so nobody could set the server up.')
  if (settings.admin) {
    const { username, password } = settings.admin
    const taken = await em.findOne(User, { username, id: { $ne: admin.id } }, { fields: ['id'] })
    if (taken) throw new Error(`ADMIN_USERNAME "${username}" is another person's username already.`)
    const passwordHash = await hashPassword(password)
    await em.transactional(async (tx) => {
      await tx.nativeUpdate(User, { id: admin.id }, { username, passwordHash })
      await tx.nativeDelete(Invite, { kind: 'setup' })
    })
    log(`The admin "${username}" can sign in now, with ADMIN_PASSWORD (set because no admin had a password).`)
    return
  }
  const token = await createLink(em, 'setup', admin.id, now)
  // (With PASSWORD_LOGIN=false and OIDC only, the provider's login: the page offers it.)
  const secret = !settings.passkeys ? 'password' : settings.passwordLogin ? 'a password or a passkey' : 'a passkey'
  log(
    `Setup: open ${linkBase(settings)}/setup/admin?token=${token} to choose the admin's username and ${secret} ` +
      '(valid 24 hours, once; a restart makes a new link). The data already here becomes theirs.',
  )
}
