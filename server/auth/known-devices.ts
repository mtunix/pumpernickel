// Known devices: a browser a person has signed in on before is exempt from the per-username limit of failed sign-ins
// (rate-limit.ts signInName), so someone trying wrong passwords for a name from anywhere can't lock that person out of
// their own phone. The per-address limit holds for everyone. The cookie pn_known (only sent to the password sign-in)
// holds a token the server made at a sign-in on the device that worked: the table keeps its SHA-256, per person who
// signed in there. A token the client chose, or one someone else may know, is never kept: every sign-in on the device
// gives a new one (the rows of the one before move to it), and a token nobody signed in with is nobody's.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import type { Request, Response } from 'express'
import { normalUsername, User, usernameProblem } from '../platform/users.ts'
import { parseCookies, setCookie } from './cookies.ts'
import { KnownDevice } from './entities.ts'
import { hashToken, isToken, newToken } from './tokens.ts'

export const knownCookie = 'pn_known'
const knownPath = '/api/auth/login'
export const knownForMs = 365 * 86_400_000 // a year after the person's last sign-in there (pruneSignIns)

const sentToken = (req: Request) => {
  const token = parseCookies(req.get('Cookie')).get(knownCookie)
  return isToken(token) ? token : undefined
}

/**
 * After userId signed in on req's device: it is known for them from now on, with a new token (the device's rows of
 * the token before, other people's too, move to it), set as the cookie on res. secure: as the device cookie.
 */
export async function rememberDevice(em: EntityManager, req: Request, res: Response, userId: string, secure: boolean, now: Date) {
  const at = now.toISOString()
  const { token, hash } = newToken()
  const before = sentToken(req)
  if (before) await em.nativeUpdate(KnownDevice, { tokenHash: hashToken(before) }, { tokenHash: hash })
  if (!(await em.nativeUpdate(KnownDevice, { tokenHash: hash, personId: userId }, { lastSignInAt: at })))
    await em.insert(KnownDevice, { id: randomUUID(), tokenHash: hash, personId: userId, createdAt: at, lastSignInAt: at })
  res.append('Set-Cookie', setCookie(knownCookie, token, { maxAge: knownForMs / 1000, secure, sameSite: 'Strict', path: knownPath }))
}

/** Whether req (a password sign-in) comes from a device the person of its username has signed in on. */
export async function knownDevice(em: EntityManager, req: Request) {
  const token = sentToken(req)
  const username = (req.body as { username?: unknown } | undefined)?.username
  if (!token || typeof username !== 'string') return false
  const name = normalUsername(username)
  const user = usernameProblem(name) ? null : await em.findOne(User, { username: name }, { fields: ['id'] })
  return !!user && (await em.count(KnownDevice, { tokenHash: hashToken(token), personId: user.id })) > 0
}
