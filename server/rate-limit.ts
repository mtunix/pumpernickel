// Rate limits (docs/reference.md, "Rate limits"): how many requests one client may make, per group of routes. The
// limiters themselves (express-rate-limit's rateLimit()) are made and installed in app.ts, first thing, so every
// route behind them is covered; this module has the numbers, the 429 answer, RATE_LIMIT and TRUST_PROXY.
// A client is its IP address (IPv6: its /56 network), as Express sees it: behind a reverse proxy that is the proxy's
// address unless TRUST_PROXY says how to find the client's. Counts are kept in memory, so a restart resets them.
import express, { type Request, type Response } from 'express'
import type { Options } from 'express-rate-limit'

const minute = 60_000

export type RateLimitRule = { limit: number; windowMs: number }

/**
 * Requests per client and window. Measured in the client tests (counting fetch calls against the real API):
 * opening the app makes 8 API requests (plus ~25 for the built files on a first visit, when the service worker
 * caches the app shell), switching pages 4–8, typing a food name slowly 2 per key (food search and combos), and the
 * offline queue sends its changes back to back, one request each (200 in under a second on a laptop), then the
 * pages reload (~10). A login, when there is one, gets a group of its own here, stricter than all of these.
 */
export const rateLimitRules = {
  /**
   * Everything the server answers (API, pages, built files), except /api/health. 1,000 a minute is about 10 times a
   * busy minute (~100: opening the app, a few pages, a food search) and lets a queue of several hundred changes go
   * out at once after a day offline.
   */
  general: { limit: 1000, windowMs: minute },
  /** POST /api/import/ont (dry run and import): up to 64 MB written to disk and unpacked each; 2 per import. */
  ontImport: { limit: 10, windowMs: 15 * minute },
  /** POST /api/foods/import: downloads the sources and builds foods.db (minutes; 409 while one runs). */
  foodImport: { limit: 5, windowMs: 60 * minute },
  /** GET /api/export*: every table read for a download; a click each. */
  export: { limit: 20, windowMs: 15 * minute },
  /**
   * Calls to other servers: Open Food Facts (barcode lookup, "Other countries", a product by id) and ntfy (the test
   * message). About 1 per key typed with Other countries open, 1 per scan. live.ts keeps OFF's own limits on top.
   */
  live: { limit: 30, windowMs: minute },
} satisfies Record<string, RateLimitRule>

export type RateLimitName = keyof typeof rateLimitRules

export type RateLimitSettings = {
  /** Every limit times this (RATE_LIMIT, see rateLimitScale); 0 switches rate limiting off. Default 1. */
  scale?: number
  /** Other numbers for some groups (tests). */
  rules?: Partial<Record<RateLimitName, RateLimitRule>>
}

/**
 * RATE_LIMIT: unset, empty or `on` → the limits above; `off` → none; a number above 0 → every limit times it (2 for
 * twice as many requests, e.g. a household behind one address). A typo stops the start, with what to write.
 */
export function rateLimitScale(value: string | undefined) {
  const text = value?.trim().toLowerCase() ?? ''
  if (text === '' || text === 'on') return 1
  if (text === 'off') return 0
  const scale = Number(text)
  if (!Number.isFinite(scale) || scale <= 0)
    throw new Error(`RATE_LIMIT must be off, on or a number above 0 (2 = twice the limits), not "${value}".`)
  return scale
}

export type TrustProxy = boolean | number | string

/**
 * TRUST_PROXY → Express's 'trust proxy', i.e. which X-Forwarded-For entries to believe to find the client's
 * address: unset, empty or `false` → none (every request counts for the address it came from, so behind a reverse
 * proxy all clients share one bucket); `true` → all of them; a number → that many proxies in front; anything else →
 * proxy addresses, subnets and Express's keywords (loopback, linklocal, uniquelocal), comma-separated. Express checks
 * those when it is set, so a typo stops the start.
 */
export function trustProxySetting(value: string | undefined): TrustProxy {
  const text = value?.trim() ?? ''
  if (text === '' || text.toLowerCase() === 'false') return false
  if (text.toLowerCase() === 'true') return true
  if (/^\d+$/.test(text)) return Number(text)
  try {
    express().set('trust proxy', text)
  } catch (error) {
    const why = (error as Error).message
    throw new Error(
      'TRUST_PROXY must be true, false, a number of proxies or their addresses/subnets (comma-separated), ' +
        `not "${value}": ${why}`,
    )
  }
  return text
}

/**
 * The options of each group's limiter (app.ts passes them to rateLimit()). message: the 429's text for this request
 * and the minutes until it may try again, in the request's language.
 */
export function rateLimitOptions(
  settings: RateLimitSettings,
  message: (req: Request, minutes: number) => string | Promise<string>,
): Record<RateLimitName, Partial<Options>> {
  const scale = settings.scale ?? 1
  const options = (name: RateLimitName): Partial<Options> => {
    const rule = settings.rules?.[name] ?? rateLimitRules[name]
    return {
      windowMs: rule.windowMs,
      limit: Math.max(1, Math.round(rule.limit * scale)),
      // The container's healthcheck asks /api/health from 127.0.0.1, which can be everyone's address too (a proxy
      // in the container's network): it must never get a 429. Its answer costs no more than a 429 would.
      skip: scale === 0 ? () => true : name === 'general' ? (req) => req.path === '/api/health' : undefined,
      // RateLimit and RateLimit-Policy (IETF draft 8; each group named, so several can be on one answer) and
      // Retry-After on a 429; not the old X-RateLimit-* headers.
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      identifier: name,
      handler: async (req: Request, res: Response) => {
        const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime
        const waitMs = resetTime ? resetTime.getTime() - Date.now() : rule.windowMs
        const minutes = Math.max(1, Math.ceil(waitMs / minute))
        const text = await message(req, minutes)
        res.status(429)
        if (req.originalUrl.startsWith('/api/')) res.json({ error: text })
        else res.type('text/plain').send(text)
      },
      // These checks warn about a proxy in front that 'trust proxy' doesn't cover. That is deliberate here: without
      // TRUST_PROXY everyone behind the proxy is one client (documented, fine for one person), with TRUST_PROXY=true
      // the operator chose to believe X-Forwarded-For (main.ts warns once), and Express doesn't read Forwarded.
      validate: { trustProxy: false, xForwardedForHeader: false, forwardedHeader: false },
    }
  }
  return {
    general: options('general'),
    ontImport: options('ontImport'),
    foodImport: options('foodImport'),
    export: options('export'),
    live: options('live'),
  }
}
