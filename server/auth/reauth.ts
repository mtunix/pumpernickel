// Before a lasting way into an account is added (a passkey: passkeys.ts; a provider's login linked: oidc.ts), it must
// be the person and not someone using a session they left open (a shared device): they signed in less than 15 minutes
// ago, or they give their password where it is a way in. Someone without one (a passkey or a provider's login only)
// signs in again first. Removing a way in, or the switcher's PIN, needs none of this: neither lets anyone in elsewhere.
// A session the account switcher switched into (switch.ts) is never recent: whoever tapped the name (or knew the PIN)
// need not be the person, so only the password or a new sign-in proves it then.
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { User } from '../platform/users.ts'
import { verifyPassword } from './passwords.ts'
import type { SignedIn } from './sessions.ts'
import type { AuthSettings } from './settings.ts'

/** How recent a sign-in must be to add a way in without the password. */
export const recentSignInMs = 15 * 60_000

/** Whether the session began recently enough (recentSignInMs), and the switcher hasn't switched into it since. */
export const signedInRecently = (session: Pick<SignedIn, 'createdAt' | 'switchedInAt'>, now = Date.now()) =>
  !session.switchedInAt && now - Date.parse(session.createdAt) < recentSignInMs

/**
 * Whether the switcher switched into session at or after since (ms). A flow that adds a way in, begun before that, is
 * refused at its finish: whoever switched in may not be the person who began it (and proved it then).
 */
export const switchedInSince = (session: Pick<SignedIn, 'switchedInAt'>, since: number) => !!session.switchedInAt && Date.parse(session.switchedInAt) >= since

/**
 * Whether session's person may add a way in now: 'ok' (signed in recently, or password is theirs), 'wrong' (a password
 * is a way in for them and password isn't it), 'reauth' (not recently, and no password that is a way in: sign in again).
 */
export async function recentSignIn(em: EntityManager, settings: AuthSettings, session: SignedIn, password: unknown) {
  if (signedInRecently(session)) return 'ok'
  const user = await em.findOneOrFail(User, { id: session.userId }, { fields: ['passwordHash'] })
  const hash = settings.passwordLogin ? user.passwordHash : null
  if (!hash) return 'reauth'
  return (await verifyPassword(hash, typeof password === 'string' ? password : '')).ok ? 'ok' : 'wrong'
}

/**
 * handlers (the rate limits of failed password tries) for a request whose body's intent is intent only; the others
 * go on untouched.
 */
export function forIntent(intent: string, handlers: RequestHandler[] = []) {
  return (req: Request, res: Response, next: NextFunction) => {
    if ((req.body as { intent?: unknown } | undefined)?.intent !== intent) return next()
    const chain = [...handlers]
    const step = (error?: unknown): void => {
      if (error) return next(error)
      const handler = chain.shift()
      if (!handler) return next()
      void handler(req, res, step)
    }
    step()
  }
}
