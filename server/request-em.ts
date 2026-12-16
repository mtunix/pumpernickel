// The EntityManager of each request: a fork of the ORM's (orm.ts) with its own identity map, so entities loaded for
// one request are never another's, and the person the request is for set on it (owner.ts asUser): every query of
// someone's data is theirs. Made by ormContext (middleware, before the routes) and kept in an AsyncLocalStorage
// (MikroORM's RequestContext), so the routes get it with requestEm() wherever they are.
import type { NextFunction, Request, Response } from 'express'
import { RequestContext, type EntityManager, type MikroORM } from '@mikro-orm/core'
import { asUser } from './owner.ts'
import { firstUserId } from './users.ts'

/**
 * Who a request is for: their user id. Until there is a login, the first user (firstUserId) for every request: the
 * one place a later version replaces. (Tests give createApp another one, to act as a second person.)
 */
export type UserOfRequest = (req: Request, em: EntityManager) => Promise<string>

export const firstUserOfRequest: UserOfRequest = (_req, em) => firstUserId(em)

export function ormContext(orm: MikroORM, userOf: UserOfRequest = firstUserOfRequest) {
  return (req: Request, _res: Response, next: NextFunction) =>
    RequestContext.create(orm.em, () => {
      const em = requestEm()
      userOf(req, em).then((userId) => {
        asUser(em, userId)
        next()
      }, next) // no person, no answer (rather than one for no one, or for all)
    })
}

/** The EntityManager of the request being answered; throws outside one, rather than fall back to a shared one. */
export function requestEm(): EntityManager {
  const em = RequestContext.getEntityManager()
  if (!em) throw new Error('No request context: ormContext must run before the routes that use the ORM.')
  return em
}
