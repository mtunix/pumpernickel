// The EntityManager of each request: a fork of the ORM's (orm.ts) with its own identity map, so entities loaded for
// one request are never another's, and the person the request is for set on it (owner.ts asUser): every query of
// someone's data is theirs. Made by ormContext (middleware, before the routes) and kept in an AsyncLocalStorage
// (MikroORM's RequestContext), so the routes get it with requestEm() wherever they are.
import type { NextFunction, Request, Response } from 'express'
import { RequestContext, type EntityManager, type MikroORM } from '@mikro-orm/core'
import { authOf } from '../auth/sessions.ts'
import { t } from '../../shared/i18n/index.ts'
import { asUser, personOf, userOf } from './owner.ts'
import { firstUserId, User } from './users.ts'

/**
 * Who a request is for: their user id, or undefined when nobody is signed in (then the request's EntityManager has no
 * person, and only the routes that need none answer: requirePerson). With AUTH=accounts the person of the
 * device's active session (server/auth/sessions.ts); with AUTH=none the first user (firstUserOfRequest), for every
 * request.
 */
export type UserOfRequest = (req: Request, em: EntityManager) => Promise<string | undefined>

export const firstUserOfRequest: UserOfRequest = (_req, em) => firstUserId(em)

export function ormContext(orm: MikroORM, userOf: UserOfRequest) {
  return (req: Request, _res: Response, next: NextFunction) =>
    RequestContext.create(orm.em, () => {
      const em = requestEm()
      userOf(req, em).then((userId) => {
        if (userId) asUser(em, userId)
        next()
      }, next) // the person can't be known (no admin with AUTH=none): no answer, rather than one for no one, or for all
    })
}

/** The EntityManager of the request being answered; throws outside one, rather than fall back to a shared one. */
export function requestEm(): EntityManager {
  const em = RequestContext.getEntityManager()
  if (!em) throw new Error('No request context: ormContext must run before the routes that use the ORM.')
  return em
}

/**
 * The header with which the app says whose data a request is for (client/offline/http.ts): the person whose page,
 * offline queue and saved answers it comes from. When someone else is the device's active person by now (signed in in
 * another tab), the request is answered 401 rather than with their data, or written into it (requirePerson).
 */
export const personHeader = 'X-Pumpernickel-Person'

/**
 * Whether req names someone else than personId in X-Pumpernickel-Person (none named: no). For the routes before
 * requirePerson that act for the person signed in (adding a passkey, linking a login: auth/passkeys.ts, auth/oidc.ts):
 * a page of the person before a switch (another tab, the account switcher) must not add a way into the one using the
 * app now. They answer as requirePerson does (401, reason "person").
 */
export const namesSomeoneElse = (req: Request, personId: string) => {
  const named = req.get(personHeader)
  return named !== undefined && named !== personId
}

/**
 * Whether req isn't a page of personId's: its X-Pumpernickel-Person is missing or names someone else. For what adds a
 * lasting way into the account (a passkey, a linked login: auth/passkeys.ts, auth/oidc.ts), where the app always sends
 * it: a page that doesn't (an old version of it, a script) is refused too.
 */
export const notTheirPage = (req: Request, personId: string) => req.get(personHeader) !== personId

/**
 * After the routes that need nobody signed in (health, signing in: server/auth/routes.ts), before every other /api
 * route: a request without a person is answered 401, in the request's language; so is one whose X-Pumpernickel-Person
 * names someone else (reason "person"). With AUTH=header, a person the proxy names whose account is disabled or
 * deleted gets 403 with the reason (as a password sign-in does). Installed with app.use('/api', …), so it matches every path the routes after it
 * match (Express compares paths case-insensitively and ignores a trailing slash, for both alike).
 */
export function requirePerson(req: Request, res: Response, next: NextFunction) {
  const person = personOf(requestEm())
  if (!person) {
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
 * starting the food import): only an admin's request goes on; anyone else's is answered 403. (docs/reference.md, "Users
 * and ownership", lists the routes.)
 */
export const requireAdmin = adminOnly(() => t().adminOnly)

/** requireAdmin with message as the 403's text (the admin's management of people has its own: auth/people.ts). */
export function adminOnly(message: () => string) {
  return async (_req: Request, res: Response, next: NextFunction) => {
    const em = requestEm()
    const user = await em.findOne(User, { id: userOf(em) }, { fields: ['role'] })
    if (user?.role !== 'admin') return void res.status(403).json({ error: message() })
    next()
  }
}
