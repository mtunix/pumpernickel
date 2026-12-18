// The EntityManager of each request: a fork of the ORM's (orm.ts) with its own identity map, so entities loaded for
// one request are never another's, and the person the request is for set on it (owner.ts asUser): every query of
// someone's data is theirs. Made by ormContext (middleware, before the routes) and kept in an AsyncLocalStorage
// (MikroORM's RequestContext), so the routes get it with requestEm() wherever they are.
import type { NextFunction, Request, Response } from 'express'
import { RequestContext, type EntityManager, type MikroORM } from '@mikro-orm/core'
import { asUser } from './owner.ts'
import { firstUserId } from './users.ts'

/**
 * Who a request is for: their user id, or undefined when nobody is signed in (then the request's EntityManager has no
 * person, and only the routes that need none answer: requirePerson, auth/guards.ts). With AUTH=accounts the person of
 * the device's active session (server/auth/sessions.ts); with AUTH=none the first user (firstUserOfRequest), for every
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
