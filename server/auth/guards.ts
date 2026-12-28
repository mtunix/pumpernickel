// The guards of the routes (sign-in's middleware): requirePerson before every /api route that needs someone signed
// in, requireAdmin and adminOnly before what changes the instance rather than someone's data. Who the request is for
// is the request's EntityManager's (platform/request-em.ts); these only answer 401 or 403 when it is nobody, someone
// else, or not an admin. And the answer of re-authentication (ways-in.ts) for every route that adds a way in or makes
// a link that lets someone in (refuseAdding; oidc.ts's callback answers with a redirect instead).
import type { NextFunction, Request, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { personOf, userOf } from '../platform/owner.ts'
import { namesSomeoneElse, personHeader, requestEm } from '../platform/request-em.ts'
import { User } from '../platform/users.ts'
import { authOf } from './request-auth.ts'
import type { AddRefusal, Asker } from './ways-in.ts'

/**
 * After the routes that need nobody signed in (health, signing in: server/auth/auth.routes.ts), before every other /api
 * route: a request without a person is answered 401, in the request's language; so is one whose X-Pumpernickel-Person
 * names someone else (reason "person"), and one with a refused API token (reason "token": api-tokens.ts, whose
 * tokenScope runs this for it before the public routes too). With AUTH=header, a person the proxy names whose account
 * is disabled or deleted gets 403 with the reason (as a password sign-in does). Installed with app.use('/api', …), so it
 * matches every path the routes after it match (Express compares paths case-insensitively and ignores a trailing
 * slash, for both alike).
 */
export function requirePerson(req: Request, res: Response, next: NextFunction) {
  const person = personOf(requestEm())
  if (!person) {
    const token = authOf(req).token
    if (token && 'refused' in token) return void res.status(401).json({ error: t().auth.token, reason: 'token' })
    // AUTH=header: the proxy named someone whose account is disabled or deleted: said as a sign-in says it.
    const header = authOf(req).header
    if (header && 'refused' in header) return void res.status(403).json({ error: t().auth[header.refused], reason: header.refused })
    return void res.status(401).json({ error: t().auth.signIn })
  }
  if (namesSomeoneElse(req, person)) return void res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
  next()
}

/**
 * Before a route that changes the instance rather than someone's data (instance_settings, foods.db: the food country,
 * starting the food import): only an admin's request goes on; anyone else's is answered 403, and so is an API token's,
 * its person an admin or not (api-tokens.ts). (docs/reference/database.md, "Users and ownership", lists the routes.)
 */
export const requireAdmin = adminOnly(() => t().adminOnly)

/** requireAdmin with message as the 403's text (the admin's management of people has its own: auth/people.ts). */
export function adminOnly(message: () => string) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (authOf(req).token) return void res.status(403).json({ error: message() })
    const em = requestEm()
    const user = await em.findOne(User, { id: userOf(em) }, { fields: ['role'] })
    if (user?.role !== 'admin') return void res.status(403).json({ error: message() })
    next()
  }
}

/** Who asks to add a way in (ways-in.ts), as req says: its session, its page's person, and the password sent, if any. */
export const askerOf = (req: Request, password?: unknown): Asker => ({ session: authOf(req).session, page: req.get(personHeader), password })

/** The answer to a refusal of ways-in.ts's mayBeginAdding or mayFinishAdding. */
export function refuseAdding(res: Response, refusal: AddRefusal) {
  if (refusal === 'signIn') return res.status(401).json({ error: t().auth.signIn })
  if (refusal === 'person') return res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
  if (refusal === 'signedOut') return res.status(401).json({ error: t().auth.passkeySignedOut, reason: 'signed-out' })
  if (refusal === 'reauth') return res.status(403).json({ error: t().auth.reauth, reason: 'reauth' })
  // A wrong one counts as a failed sign-in (app.ts); none given is no guess: the app asks for it only after this answer.
  const { password } = (res.req.body ?? {}) as { password?: unknown }
  if (typeof password === 'string' && password) res.locals.wrongPassword = true
  return res.status(403).json({ error: t().auth.wrongCurrent })
}

/** The answer to a refused removal of a way in (ways-in.ts removeWayIn): 409 with why. */
export const removalRefused = (res: Response, problem: 'lastWayIn' | 'lastAdmin') =>
  res.status(409).json({ error: problem === 'lastWayIn' ? t().auth.lastWayIn : t().people.lastAdmin, reason: problem })
