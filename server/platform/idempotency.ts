// Replayed writes: a request with an Idempotency-Key header that was answered before gets the stored answer again
// instead of being run twice (the phone's offline queue resends a change when it never saw the answer).
import type { NextFunction, Request, Response } from 'express'
import type { SqlEntityManager } from '@mikro-orm/sql'
import { t } from '../../shared/i18n/index.ts'
import { requestEm } from './request-em.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { owner, userEm, userOf } from './owner.ts'
import type { Orm } from './orm.ts'
import { User } from './users.ts'

/**
 * Successful answers to writes sent with an Idempotency-Key, per person, kept 7 days (startPruningIdempotencyKeys). A
 * cache: not part of the export.
 */
export const IdempotencyKey = defineEntity({
  name: 'IdempotencyKey',
  tableName: 'idempotency_keys',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    key: p.text().primary(),
    method: p.text(),
    path: p.text(),
    status: p.integer(),
    body: p.text().nullable(), // the JSON answer as sent (replayed as it is); NULL for an empty one (204)
    createdAt: p.text(), // ISO timestamp
  },
})

const keepDays = 7

/**
 * Forgets the keys older than 7 days, every person's (also a disabled person's: nobody else would), each on an
 * EntityManager of theirs, as everything of someone's is deleted (owner.ts). except: keys that stay all the same (the
 * app without a server knows which changes may still be sent again). Returns how many went.
 */
export async function pruneIdempotencyKeys(orm: Orm, now = new Date(), except: string[] = []) {
  const before = new Date(now.getTime() - keepDays * 86_400_000).toISOString()
  let pruned = 0
  for (const user of await orm.em.fork().find(User, {}, { orderBy: { id: 'asc' } }))
    pruned += await userEm(orm, user.id).nativeDelete(IdempotencyKey, { createdAt: { $lt: before }, ...(except.length && { key: { $nin: except } }) })
  return pruned
}

/** Prunes the keys now and then once an hour, for the whole instance; returns a function that stops it. */
export function startPruningIdempotencyKeys(orm: Orm, log: (message: string) => void = console.error) {
  const prune = () => pruneIdempotencyKeys(orm).catch((error) => log(`pruning idempotency keys failed: ${(error as Error).message}`))
  void prune()
  const timer = setInterval(() => void prune(), 3_600_000)
  timer.unref() // never keeps the process alive on its own
  return () => clearInterval(timer)
}
const writes = new Set(['POST', 'PUT', 'DELETE'])

/**
 * Middleware (after ormContext): answers a known key from the table; otherwise runs the route and stores its answer
 * when it was a success (2xx). A refusal (4xx) changed nothing and is not stored, so a retry after fixing its cause
 * (e.g. a weigh-in entered before an activity) runs again; a 5xx may work on the next try. The same key on another
 * route is refused (422), one still running answers 409 so the client tries again later.
 */
export function idempotency() {
  const running = new Set<string>()

  return async (req: Request, res: Response, next: NextFunction) => {
    const key = req.get('Idempotency-Key')
    if (!key || !writes.has(req.method)) return next()
    if (key.length > 100) return res.status(400).json({ error: 'Idempotency-Key is too long.' })
    const em = requestEm()
    // Whether another request with this key runs is decided now, before looking the key up: a first one that
    // stored its answer and finished while this one waited for the table would otherwise run it twice. The key counts
    // as running from here, also while this one only replays. Keys are per person, as in the table.
    const runningKey = `${userOf(em)} ${key}`
    const alreadyRunning = running.has(runningKey)
    // Until the route has answered: not until the connection closes, which a client that gave up waiting (the app's
    // timeout) does while the route still runs; its resend would run it a second time. Before the route runs (a replay,
    // a refusal) the connection's end is the end.
    let routeRuns = false
    const release = () => {
      if (!alreadyRunning) running.delete(runningKey)
    }
    if (!alreadyRunning) {
      running.add(runningKey)
      res.on('close', () => routeRuns || release())
    }
    const known = await em.findOne(IdempotencyKey, { key })
    if (known) {
      if (known.method !== req.method || known.path !== req.path) return res.status(422).json({ error: 'This Idempotency-Key was used for another request.' })
      res.set('Idempotent-Replay', 'true').status(Number(known.status))
      return known.body === null ? res.end() : res.type('json').send(String(known.body))
    }
    if (alreadyRunning) return res.status(409).json({ error: t().stillSaving, reason: 'running' })

    // Store the answer before it goes out, so a resend right after it finds it (res.json ends in res.send, that in
    // res.end): a success is sent once it is stored. When storing fails, the request answers with that error, as
    // when the route itself fails (the error handlers after the route); the route's own write stays, as before.
    // (On the request's EntityManager, never in a route's transaction; no route answers inside one.)
    let stored = false
    function remember(body: string | null) {
      if (stored) return undefined
      stored = true
      if (res.statusCode < 200 || res.statusCode >= 300) return undefined
      return (async () => {
        // INSERT OR IGNORE (the query builder: em.insert has no ON CONFLICT DO NOTHING)
        const insert = (em as SqlEntityManager)
          .createQueryBuilder(IdempotencyKey)
          .insert({ key, method: req.method, path: req.path, status: res.statusCode, body, createdAt: new Date().toISOString() })
          .onConflict(['userId', 'key'])
          .ignore()
        await insert.applyFilters()
        await insert.execute('run')
      })()
    }
    /** Hands the answer on, and the key is free again (a resend now finds the stored answer, or runs anew). */
    function answered<T>(handOn: () => T) {
      try {
        return handOn()
      } finally {
        release()
      }
    }
    const send = res.send.bind(res)
    res.send = (data?: unknown) => {
      const text =
        data === undefined || data === null
          ? null
          : typeof data === 'string'
            ? data
            : ArrayBuffer.isView(data)
              ? new TextDecoder().decode(data)
              : JSON.stringify(data)
      const storing = remember(text === '' ? null : text)
      if (!storing) return answered(() => send(data))
      storing.then(() => answered(() => send(data))).catch((error) => answered(() => next(error)))
      return res
    }
    const end = res.end.bind(res) as (...args: unknown[]) => Response
    res.end = ((...args: unknown[]) => {
      const storing = remember(null)
      if (!storing) return answered(() => end(...args))
      storing.then(() => answered(() => end(...args))).catch((error) => answered(() => next(error)))
      return res
    }) as Response['end']
    routeRuns = true
    next()
  }
}
