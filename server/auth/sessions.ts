// Devices and sessions (docs/reference/accounts.md, "Accounts and sign-in"). A browser is a device: the cookie
// pn_device holds a random token (tokens.ts), the devices table its SHA-256. A device holds one session per person
// signed in on it; the device's active person's session answers its requests. Who a request is for is decided here,
// once, before the rate limits (which count per person after signing in) and the routes (request-em.ts).
// - A session ends SESSION_DAYS after it was last used, and a year after signing in at the latest; last use is written
//   at most once a minute per session, not on every request. An ended session is deleted when it is next presented
//   (and by pruneSignIns).
// - Signing in always gives the device a new token (a cookie a client chose, or one someone else knows, never becomes
//   a signed-in one); a device the cookie names is kept, with the other people signed in on it.
// - Signing out ends that person's session on the device; the cookie goes when no session is left on it. Someone else
//   signed in on the device can be signed out from it too (the account switcher: switch.ts).
// - A request with an API token (Authorization: Bearer) is the token's person's (api-tokens.ts), or nobody's: its
//   cookie is not looked at.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, Response } from 'express'
import type { Orm } from '../platform/orm.ts'
import { User } from '../platform/users.ts'
import { parseCookies, setCookie } from './cookies.ts'
import type { AuthSettings } from './settings.ts'
import { ApiToken, Device, Invite, KnownDevice, Session, type SignedInWith } from './entities.ts'
import { knownForMs, rememberDevice } from './known-devices.ts'
import { bearerOf, hashToken, isToken, newToken } from './tokens.ts'

export const deviceCookie = 'pn_device'

const minute = 60_000
const day = 24 * 60 * minute
/** The longest a session lasts after signing in, however often it is used. */
export const sessionMaxMs = 365 * day
/** Last use is written at most this often per session. */
export const touchEveryMs = minute
/** The device cookie's lifetime: as long as a session can be (set again at each sign-in). */
const cookieMaxAge = sessionMaxMs / 1000

/** The signed-in session answering a request. */
export type SignedIn = { sessionId: string; userId: string; method: SignedInWith; createdAt: string; switchedInAt?: string | null }

/**
 * AUTH=header: the person the trusted proxy's header names (auth/header.ts), or why they are refused (their account
 * is disabled, or deleted).
 */
export type HeaderPerson = { userId: string } | { refused: 'disabled' | 'deleted' }

/**
 * An API token's request (auth/api-tokens.ts): the token, its person and what it may do; or refused (wrong, revoked,
 * expired, or its person disabled or deleted).
 */
export type TokenAuth = { tokenId: string; userId: string; scope: 'read' | 'write' } | { refused: 'token' }

/**
 * What a request's cookie stands for: a device of ours (and its token), and the session that answers, if any; with
 * AUTH=header instead, whom the proxy's header names; with an API token (AUTH=accounts) instead of the cookie, the
 * token's person (never the cookie's too).
 */
export type RequestAuth = { deviceId?: string; session?: SignedIn; header?: HeaderPerson; token?: TokenAuth }

const auths = new WeakMap<Request, RequestAuth>()

/**
 * What deviceSessions (or apiTokens, or with AUTH=header headerSignIn) found for req (nothing when none ran: AUTH=none).
 */
export const authOf = (req: Request): RequestAuth => auths.get(req) ?? {}

/** Keeps what was found for req (auth/header.ts). */
export const setAuthOf = (req: Request, auth: RequestAuth) => void auths.set(req, auth)

/**
 * The person req is for, signed in by a session, the proxy's header or an API token; undefined: nobody (AUTH=none: see
 * app.ts).
 */
export function personIdOf(req: Request) {
  const { session, header, token } = authOf(req)
  return session?.userId ?? (header && 'userId' in header ? header.userId : undefined) ?? (token && 'userId' in token ? token.userId : undefined)
}

/** Whether a session has ended at now: SESSION_DAYS after its last use, or at its latest end. */
export function sessionEnded(session: { lastUsedAt: string; expiresAt: string }, settings: AuthSettings, now: Date) {
  const idleEnd = Date.parse(session.lastUsedAt) + settings.sessionDays * day
  return now.getTime() >= Math.min(idleEnd, Date.parse(session.expiresAt))
}

/** When a session ends if it isn't used again (ISO). */
export const sessionEnd = (session: { lastUsedAt: string; expiresAt: string }, settings: AuthSettings) =>
  new Date(Math.min(Date.parse(session.lastUsedAt) + settings.sessionDays * day, Date.parse(session.expiresAt))).toISOString()

/**
 * Who req is for: the device its cookie names, and that device's active session, if it hasn't ended and its person
 * isn't disabled (else the session is deleted and nobody is active on the device). Writes last use at most once a
 * minute. em: nobody's (the sign-in tables have no owner).
 */
export async function resolveRequest(em: EntityManager, req: Request, settings: AuthSettings, now = new Date()): Promise<RequestAuth> {
  const token = parseCookies(req.get('Cookie')).get(deviceCookie)
  if (!isToken(token)) return {}
  const device = await em.findOne(Device, { tokenHash: hashToken(token) })
  if (!device) return {}
  if (!device.activePersonId) return { deviceId: device.id }
  const session = await em.findOne(Session, { deviceId: device.id, personId: device.activePersonId })
  const person = session && (await em.findOne(User, { id: session.personId }, { fields: ['disabledAt'] }))
  if (!session || !person || person.disabledAt || sessionEnded(session, settings, now)) {
    if (session) await em.nativeDelete(Session, { id: session.id })
    // (The device as read: someone who signed in or was switched to since then stays the active person.)
    await em.nativeUpdate(Device, { id: device.id, tokenHash: device.tokenHash, activePersonId: device.activePersonId }, { activePersonId: null })
    return { deviceId: device.id }
  }
  if (now.getTime() - Date.parse(session.lastUsedAt) >= touchEveryMs) {
    const at = now.toISOString()
    await em.nativeUpdate(Session, { id: session.id }, { lastUsedAt: at })
    await em.nativeUpdate(Device, { id: device.id }, { lastUsedAt: at })
  }
  return {
    deviceId: device.id,
    session: {
      sessionId: session.id,
      userId: session.personId,
      method: session.method as SignedInWith,
      createdAt: session.createdAt,
      switchedInAt: session.switchedInAt ?? null,
    },
  }
}

/**
 * Middleware (first in createApp, with AUTH=accounts): resolveRequest for every request, kept for authOf; but for a
 * request with a Bearer token, which is the token's (api-tokens.ts) and never the cookie's: its device and session are
 * not looked up, touched or switched.
 */
export function deviceSessions(orm: Orm, settings: AuthSettings) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (bearerOf(req) !== undefined) return next()
    resolveRequest(orm.em.fork(), req, settings).then((auth) => {
      auths.set(req, auth)
      next()
    }, next)
  }
}

/** Whether the device cookie gets Secure for req: COOKIE_SECURE, or with auto whether req came over HTTPS (TRUST_PROXY). */
const secureFor = (req: Request, settings: AuthSettings) => (settings.cookieSecure === 'auto' ? req.secure : settings.cookieSecure)

/** The device cookie with token, or (no token) deleting it. */
export function deviceCookieHeader(req: Request, settings: AuthSettings, token?: string) {
  return setCookie(deviceCookie, token ?? '', { maxAge: token ? cookieMaxAge : 0, secure: secureFor(req, settings) })
}

/** The passkey or the OpenID Connect login a sign-in was made with: its removal ends the session (Session). */
export type WayIn = { passkeyId?: string; identityId?: string }

/**
 * Signs the person userId in on req's device (a new device when req names none of ours), as its active person, and
 * sets the device cookie with a new token on res; a session of theirs on this device before is replaced; their last
 * sign-in is now. wayIn: the passkey or login it was made with. Returns the session. em: nobody's or anyone's (the
 * tables are not owned).
 */
export async function signIn(
  em: EntityManager,
  req: Request,
  res: Response,
  userId: string,
  method: SignedInWith,
  settings: AuthSettings,
  wayIn: WayIn = {},
  now = new Date(),
) {
  const at = now.toISOString()
  const { token, hash } = newToken()
  const userAgent = req.get('User-Agent')?.slice(0, 300) ?? null
  const session: SignedIn = { sessionId: randomUUID(), userId, method, createdAt: at }
  await em.transactional(async (tx) => {
    let deviceId = authOf(req).deviceId
    // (The device could have gone since the request began: signed out in another tab.)
    if (deviceId && (await tx.nativeUpdate(Device, { id: deviceId }, { tokenHash: hash, activePersonId: userId, userAgent, lastUsedAt: at })) === 0)
      deviceId = undefined
    if (!deviceId) {
      deviceId = randomUUID()
      await tx.insert(Device, { id: deviceId, tokenHash: hash, userAgent, activePersonId: userId, createdAt: at, lastUsedAt: at })
    }
    await tx.nativeDelete(Session, { deviceId, personId: userId })
    await tx.insert(Session, {
      id: session.sessionId,
      deviceId,
      personId: userId,
      method,
      createdAt: at,
      lastUsedAt: at,
      expiresAt: new Date(now.getTime() + sessionMaxMs).toISOString(),
      passkeyId: wayIn.passkeyId ?? null,
      identityId: wayIn.identityId ?? null,
    })
    await tx.nativeUpdate(User, { id: userId }, { lastSignInAt: at }) // (for the admin's list of people)
    auths.set(req, { deviceId, session })
  })
  res.append('Set-Cookie', deviceCookieHeader(req, settings, token))
  await rememberDevice(em, req, res, userId, secureFor(req, settings), now) // (known-devices.ts)
  return session
}

/**
 * Ends the session sessionId on deviceId (the person's on that device; none: only looks), and nobody is active on the
 * device then. Returns whether sessions are left on the device; when none is, the device goes too.
 */
export async function endSession(em: EntityManager, deviceId: string, sessionId?: string) {
  return em.transactional(async (tx) => {
    const session = sessionId ? await tx.findOne(Session, { id: sessionId, deviceId }) : null
    if (session) {
      await tx.nativeDelete(Session, { id: session.id })
      await tx.nativeUpdate(Device, { id: deviceId, activePersonId: session.personId }, { activePersonId: null })
    }
    const left = await tx.count(Session, { deviceId })
    if (!left) await tx.nativeDelete(Device, { id: deviceId })
    return left > 0
  })
}

/**
 * Signs req's person out on its device: their session there ends; the cookie is deleted when no one else is signed
 * in on the device (or it names no device of ours).
 */
export async function signOut(em: EntityManager, req: Request, res: Response, settings: AuthSettings) {
  const { deviceId, session } = authOf(req)
  const left = deviceId ? await endSession(em, deviceId, session?.sessionId) : false
  auths.set(req, { deviceId: left ? deviceId : undefined })
  if (!left && parseCookies(req.get('Cookie')).has(deviceCookie)) res.append('Set-Cookie', deviceCookieHeader(req, settings))
}

/**
 * Signs userId out on req's device when they are signed in there but not its active person (the account switcher's
 * "Sign out" of someone else: ends access, grants none, so no PIN is asked); the cookie is deleted when no one is left
 * on the device. (The active person signs out with signOut.)
 */
export async function signOutOther(em: EntityManager, req: Request, res: Response, userId: string, settings: AuthSettings) {
  const deviceId = authOf(req).deviceId
  if (!deviceId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return
  const session = await em.findOne(Session, { deviceId, personId: userId.toLowerCase() }, { fields: ['id'] })
  if (session && !(await endSession(em, deviceId, session.id))) {
    auths.set(req, {})
    res.append('Set-Cookie', deviceCookieHeader(req, settings))
  }
}

/**
 * Deletes what has ended: sessions (SESSION_DAYS after their last use, or at their latest end), devices without a
 * session unused for SESSION_DAYS, links a month after they expired (used or not; until then a used one stays,
 * so it can't be used again), and API tokens at their end. Returns how many rows went.
 */
export async function pruneSignIns(orm: Orm, settings: AuthSettings, now = new Date()) {
  const em = orm.em.fork()
  const idle = new Date(now.getTime() - settings.sessionDays * day).toISOString()
  const at = now.toISOString()
  let pruned = await em.nativeDelete(Session, { $or: [{ lastUsedAt: { $lte: idle } }, { expiresAt: { $lte: at } }] })
  const devices = await em.find(Device, { lastUsedAt: { $lte: idle } }, { fields: ['id'] })
  for (const { id } of devices) if (!(await em.count(Session, { deviceId: id }))) pruned += await em.nativeDelete(Device, { id })
  pruned += await em.nativeDelete(Invite, { expiresAt: { $lte: new Date(now.getTime() - 30 * day).toISOString() } })
  pruned += await em.nativeDelete(KnownDevice, { lastSignInAt: { $lte: new Date(now.getTime() - knownForMs).toISOString() } })
  // (Their ends are compared as text, as the others: makeApiToken stores each as ISO in UTC with a four-digit year, so
  // the text sorts as the time does, and this agrees with resolveToken's Date.parse. One that is no time, which only a
  // hand-made row could have, stays here; resolveToken refuses and deletes it when it is presented.)
  pruned += await em.nativeDelete(ApiToken, { expiresAt: { $lte: at } })
  return pruned
}

/** Prunes now and then once an hour; returns a function that stops it. */
export function startPruningSignIns(orm: Orm, settings: AuthSettings, log: (message: string) => void = console.error) {
  const prune = () => pruneSignIns(orm, settings).catch((error) => log(`pruning ended sessions failed: ${(error as Error).message}`))
  void prune()
  const timer = setInterval(() => void prune(), 3_600_000)
  timer.unref()
  return () => clearInterval(timer)
}
