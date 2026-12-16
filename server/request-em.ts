// The EntityManager of each request: a fork of the ORM's (orm.ts) with its own identity map, so entities loaded for
// one request are never another's. Made by ormContext (middleware, before the routes) and kept in an
// AsyncLocalStorage (MikroORM's RequestContext), so the routes get it with requestEm() wherever they are.
import type { NextFunction, Request, Response } from 'express'
import { RequestContext, type EntityManager, type MikroORM } from '@mikro-orm/core'

export function ormContext(orm: MikroORM) {
  return (_req: Request, _res: Response, next: NextFunction) => RequestContext.create(orm.em, next)
}

/** The EntityManager of the request being answered; throws outside one, rather than fall back to a shared one. */
export function requestEm(): EntityManager {
  const em = RequestContext.getEntityManager()
  if (!em) throw new Error('No request context: ormContext must run before the routes that use the ORM.')
  return em
}
