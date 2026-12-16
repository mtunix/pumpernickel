// Replayed writes: a request with an Idempotency-Key header that was answered before gets the stored answer again
// instead of being run twice (the phone's offline queue resends a change when it never saw the answer).
import type { NextFunction, Request, Response } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { t } from './i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'

/** Successful answers to writes sent with an Idempotency-Key, kept 7 days. A cache: not part of the export. */
export const IdempotencyKey = defineEntity({
  name: 'IdempotencyKey',
  tableName: 'idempotency_keys',
  properties: {
    key: p.text().primary(),
    method: p.text(),
    path: p.text(),
    status: p.integer(),
    body: p.text().nullable(), // the JSON answer as sent (replayed as it is); NULL for an empty one (204)
    createdAt: p.text(), // ISO timestamp
  },
})

const keepDays = 7
const writes = new Set(['POST', 'PUT', 'DELETE'])

/**
 * Middleware: answers a known key from the table; otherwise runs the route and stores its answer when it was a
 * success (2xx). A refusal (4xx) changed nothing and is not stored, so a retry after fixing its cause (e.g. a weigh-in
 * entered before an activity) runs again; a 5xx may work on the next try. The same key on another route is refused
 * (422), one still running answers 409 so the client tries again later.
 */
export function idempotency(db: DatabaseSync) {
  const running = new Set<string>()
  let lastPrune = 0

  function prune() {
    if (Date.now() - lastPrune < 3_600_000) return
    lastPrune = Date.now()
    db.prepare('DELETE FROM idempotency_keys WHERE created_at < ?').run(new Date(Date.now() - keepDays * 86_400_000).toISOString())
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.get('Idempotency-Key')
    if (!key || !writes.has(req.method)) return next()
    if (key.length > 100) return res.status(400).json({ error: 'Idempotency-Key is too long.' })
    const known = db.prepare('SELECT method, path, status, body FROM idempotency_keys WHERE key = ?').get(key)
    if (known) {
      if (known.method !== req.method || known.path !== req.path)
        return res.status(422).json({ error: 'This Idempotency-Key was used for another request.' })
      res.set('Idempotent-Replay', 'true').status(Number(known.status))
      return known.body === null ? res.end() : res.type('json').send(String(known.body))
    }
    if (running.has(key)) return res.status(409).json({ error: t().stillSaving })
    running.add(key)

    // Store the answer before it goes out, so a resend right after it finds it (res.json ends in res.send, that in res.end).
    let stored = false
    function remember(body: string | null) {
      if (stored) return
      stored = true
      if (res.statusCode < 200 || res.statusCode >= 300) return
      prune()
      db.prepare('INSERT OR IGNORE INTO idempotency_keys (key, method, path, status, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        key!,
        req.method,
        req.path,
        res.statusCode,
        body,
        new Date().toISOString(),
      )
    }
    const send = res.send.bind(res)
    res.send = (data?: unknown) => {
      const text = data === undefined || data === null ? null : Buffer.isBuffer(data) ? data.toString() : typeof data === 'string' ? data : JSON.stringify(data)
      remember(text === '' ? null : text)
      return send(data)
    }
    const end = res.end.bind(res) as (...args: unknown[]) => Response
    res.end = ((...args: unknown[]) => {
      remember(null)
      return end(...args)
    }) as Response['end']
    res.on('close', () => running.delete(key))
    next()
  }
}
