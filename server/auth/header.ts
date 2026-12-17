// AUTH=header (docs/reference.md, "Accounts and sign-in"): a proxy in front (an auth proxy such as Authelia or
// oauth2-proxy, or `tailscale serve`) signs people in and names them in a header (AUTH_HEADER). The header is believed
// only when the request's TCP peer (the connection itself: never X-Forwarded-For, which anyone can write) is one of
// AUTH_TRUSTED_PROXIES; from anywhere else it is ignored, and so nobody is signed in (401), with one log line per
// address. There is no session and no cookie of this app: every request is the person its header names, so a person
// the proxy signs out (or lets in as someone else) is out (or someone else) with the next request, and nothing here can
// outlive the proxy's decision. The CSRF rules (csrf.ts) apply as in every mode: the proxy's own cookie goes with a
// request another site makes the browser send, so this app's checks of the request are what refuses it.
//
// Who a name is (personFor), in this order:
// 1. the account the name has signed in to before (an identity, provider 'header', subject: the name);
// 2. an account of before (made with AUTH=accounts) whose username is the name, and that no proxy name has yet: its
//    owner keeps their data when the instance moves to AUTH=header;
// 3. a name in AUTH_ADMINS, while the first admin (the account the migrations made, with the data there was) was never
//    claimed (no password, no identity): that person becomes it, with the data. This is how a single-person install
//    moves to header mode;
// 4. else a new account, with its own start as an invited person gets (db.ts startUser).
// The role follows AUTH_ADMINS at every request: a name in it is an admin, any other a member; but the last admin who
// came through the proxy is not made a member until another admin has (setup.ts adminCanSignIn), so the instance never
// has nobody to manage it. A disabled or deleted account is refused (403, as a sign-in says it), whatever the header.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, Response } from 'express'
import { startUser } from '../db.ts'
import type { Orm } from '../orm.ts'
import { userEmIn } from '../owner.ts'
import { createUser, User, type UserRow } from '../users.ts'
import { usernameLength, usernameProblem } from './passwords.ts'
import { changeAccounts, LastAdmin, oneAtATime } from './people.ts'
import { setAuthOf, touchEveryMs, type HeaderPerson } from './sessions.ts'
import { headerName, type AuthSettings } from './settings.ts'
import { adminToClaim } from './setup.ts'
import { headerProvider, Identity } from './tables.ts'

/** The address of req's TCP peer (an IPv4 address mapped into IPv6 as the IPv4 one), or undefined. */
export function peerOf(req: Request) {
  const address = req.socket.remoteAddress
  if (!address) return undefined
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)
  return mapped ? mapped[1] : address
}

/** Whether address is one of the trusted proxies. */
export function trustedPeer(settings: AuthSettings, address: string | undefined) {
  if (!address || !settings.header) return false
  return settings.header.trusted.check(address, address.includes(':') ? 'ipv6' : 'ipv4')
}

/** The requests that ask for a person: the API's, but the healthcheck (which asks from anywhere, and often). */
const asksForPerson = (req: Request) => /^\/api(\/|$)/i.test(req.path) && !/^\/api\/health\/?$/i.test(req.path)

/**
 * The middleware (first in createApp with AUTH=header): whom the request's header names, for authOf (sessions.ts)
 * and so for the routes; nobody when the peer is no trusted proxy, or the header names nobody. log hears the first
 * request of each address that didn't come through the proxy, and the first from the proxy without a name (at most 100
 * addresses each); never the header's value.
 */
export function headerSignIn(orm: Orm, settings: AuthSettings, log: (message: string) => void) {
  const { header } = settings.header!
  const keptAdmin: KeptAdmins = new Map()
  const logged = new Set<string>()
  const once = (key: string, message: string) => {
    if (logged.size >= 200 || logged.has(key)) return
    logged.add(key)
    log(message)
  }
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!asksForPerson(req)) return next()
    const peer = peerOf(req)
    const value = req.get(header)
    if (!trustedPeer(settings, peer)) {
      once(
        `peer ${peer}`,
        `AUTH=header: a request from ${peer ?? 'an unknown address'} did not come through a proxy in AUTH_TRUSTED_PROXIES` +
          `${value === undefined ? '' : `, so its ${header} header was ignored`}; nobody is signed in for it. ` +
          '(If that address is your proxy, add it to AUTH_TRUSTED_PROXIES.)',
      )
      return next()
    }
    const name = headerName(value)
    if (!name) {
      once(
        `name ${peer}`,
        `AUTH=header: the proxy at ${peer} sent ${value === undefined ? `no ${header} header` : `a ${header} header that is no name (or more than one)`}` +
          '; nobody is signed in for that request. Is AUTH_HEADER the header the proxy sets, for every request?',
      )
      return next()
    }
    personFor(orm, settings, name, log, keptAdmin).then((person) => {
      setAuthOf(req, { header: person })
      next()
    }, next)
  }
}

/** An e-mail address, as names like Tailscale-User-Login's are: kept with the identity, for display. */
const emailOf = (name: string) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(name) ? name : null)

/** The account of the name's identity, if it has one. */
async function identityUser(em: EntityManager, name: string) {
  const identity = await em.findOne(Identity, { provider: headerProvider, subject: name })
  return identity ? em.findOne(User, { id: identity.personId }) : null
}

/** The first admin, if nobody ever claimed it: no password, no identity (the account the migrations made). */
async function unclaimedFirstAdmin(em: EntityManager) {
  const admin = await adminToClaim(em)
  if (!admin || admin.passwordHash || (await em.count(Identity, { personId: admin.id }))) return undefined
  return admin
}

/**
 * A username for the name nobody (but except) has: the name itself where a username can be it; else (an e-mail
 * address, say) its part before the @ with what a username can't have made '-'; with -2, -3, … where taken. Only shown
 * (nobody types it in header mode): the identity, not the username, says who someone is.
 */
export async function freeUsername(em: EntityManager, name: string, except?: string) {
  const base = !usernameProblem(name)
    ? name
    : name.split('@')[0].replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, usernameLength.max - 8) || 'person'
  const taken = async (username: string) => !!(await em.findOne(User, except ? { username, id: { $ne: except } } : { username }, { fields: ['id'] }))
  if (!(await taken(base))) return base
  for (let n = 2; ; n++) {
    const username = `${base.slice(0, usernameLength.max - 8)}-${n}`
    if (!(await taken(username))) return username
  }
}

/** Finds the name's account by the rules at the top, 2. to 4. (the identity, 1., is looked for first), with its identity. */
async function findOrMake(orm: Orm, settings: AuthSettings, name: string, log: (message: string) => void, now: Date) {
  return orm.em.fork().transactional(async (tx) => {
    const made = await identityUser(tx, name) // (meanwhile, by a request before this one)
    if (made) return made
    const admin = settings.header!.admins.includes(name)
    const first = await unclaimedFirstAdmin(tx)
    let user: UserRow
    let said: string
    const same = usernameProblem(name) ? null : await tx.findOne(User, { username: name })
    if (same && same.id !== first?.id && !(await tx.count(Identity, { provider: headerProvider, personId: same.id }))) {
      user = same
      said = `the account "${same.username}" of before is theirs`
    } else {
      if (admin && first) {
        const username = await freeUsername(tx, name, first.id)
        await tx.nativeUpdate(User, { id: first.id }, { username })
        user = await tx.findOneOrFail(User, { id: first.id })
        said = `they are the first admin now ("${username}", with the data there was)`
      } else {
        const username = await freeUsername(tx, name)
        const id = await createUser(tx, { username, displayName: username, role: admin ? 'admin' : 'member', createdAt: now.toISOString() })
        await startUser(userEmIn(tx, id))
        user = await tx.findOneOrFail(User, { id })
        said = `a new account "${username}" (${admin ? 'an admin' : 'a member'})`
      }
    }
    await tx.insert(Identity, { id: randomUUID(), provider: headerProvider, subject: name, personId: user.id, email: emailOf(name), createdAt: now.toISOString() })
    log(`AUTH=header: the proxy's "${name}" came for the first time: ${said}.`)
    return user
  })
}

/** When a demotion was last refused (the last admin who came), per person: tried again a minute later, not at every request. */
type KeptAdmins = Map<string, number>

/** Makes the person's role AUTH_ADMINS's: an admin when named there, else a member, unless they are the last admin who came. */
async function followAdmins(orm: Orm, settings: AuthSettings, user: UserRow, name: string, log: (message: string) => void, now: Date, keptAdmin: KeptAdmins) {
  const role = settings.header!.admins.includes(name) ? 'admin' : 'member'
  if (user.role === role) return
  if (role === 'admin') {
    await orm.em.fork().nativeUpdate(User, { id: user.id }, { role })
    log(`AUTH=header: "${user.username}" is an admin now (named in AUTH_ADMINS).`)
    return
  }
  const refused = keptAdmin.get(user.id)
  if (refused !== undefined && now.getTime() - refused < 60_000) return
  try {
    await changeAccounts(orm.em.fork(), settings, (tx) => tx.nativeUpdate(User, { id: user.id }, { role }))
    keptAdmin.delete(user.id)
    log(`AUTH=header: "${user.username}" is a member now (not named in AUTH_ADMINS).`)
  } catch (error) {
    if (!(error instanceof LastAdmin)) throw error
    if (refused === undefined)
      log(`AUTH=header: "${user.username}" is not named in AUTH_ADMINS but stays an admin until another admin named there has come through the proxy (never no admin).`)
    keptAdmin.set(user.id, now.getTime())
  }
}

/**
 * The person the trusted proxy's name is (the rules at the top), or why they are refused: their account is disabled or
 * deleted. The role follows AUTH_ADMINS; last use (the admin's list's "last sign-in") is written at most once a minute.
 */
export async function personFor(orm: Orm, settings: AuthSettings, name: string, log: (message: string) => void, keptAdmin: KeptAdmins, now = new Date()): Promise<HeaderPerson> {
  const user = (await identityUser(orm.em.fork(), name)) ?? (await oneAtATime(() => findOrMake(orm, settings, name, log, now)))
  if (user.disabledAt) return { refused: user.deleteAfter ? 'deleted' : 'disabled' }
  await followAdmins(orm, settings, user, name, log, now, keptAdmin)
  if (!user.lastSignInAt || now.getTime() - Date.parse(user.lastSignInAt) >= touchEveryMs)
    await orm.em.fork().nativeUpdate(User, { id: user.id }, { lastSignInAt: now.toISOString() })
  return { userId: user.id }
}
