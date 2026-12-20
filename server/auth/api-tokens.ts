// Personal API tokens (docs/reference.md, "Accounts and sign-in", "API tokens"): a way into one person's data for a
// program (Claude's MCP adapter, a script), with AUTH=accounts only. A token is `pn_` and 32 random bytes (base64url,
// tokens.ts); the table keeps its SHA-256, never the token, and the token is never logged or answered again.
// - Presented as `Authorization: Bearer pn_…`: the request is the token's person's, or nobody's (refused: wrong,
//   revoked, expired, or its person disabled or deleted). It is never the device cookie's: the cookie is not looked at
//   (sessions.ts deviceSessions). Found first of all, as a session is (the rate limits count per person); a refused one
//   is answered 401 by requirePerson (guards.ts) from tokenScope, unless what runs before it answers first: the rate
//   limits, csrfGuard (403 for a change that isn't JSON) and express.json (400 for a body that isn't).
// - It reaches only the routes of tokenRoutes (tokenScope, before every other /api route, the public ones too): any
//   other answers 403 token-scope. A read token only reads (GET, HEAD): any other method answers 403 read-only. The
//   instance's routes (requireAdmin) refuse a token, its person an admin or not.
// - Last use is written at most once a minute (as a session's). Disabling or deleting a person, or a reset link,
//   deletes their tokens at once with their sessions (people.ts endEverySession); a password change keeps them. An
//   expired token (or one of a disabled or deleted person found anyway) is deleted when it is next presented, as a
//   session is; expired ones are pruned with the sessions too.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import type { Express, NextFunction, Request, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import type { Orm } from '../platform/orm.ts'
import { requestEm } from '../platform/request-em.ts'
import { User } from '../platform/users.ts'
import { requirePerson } from './guards.ts'
import { authOf, setAuthOf, touchEveryMs, type TokenAuth } from './sessions.ts'
import { ApiToken } from './entities.ts'
import { bearerOf, hashToken, isToken, newToken } from './tokens.ts'

/** What a token may do: read only reads (GET and HEAD), write also changes. */
export type TokenScope = 'read' | 'write'

/** Every token starts so: a leaked one is easy to spot (secret scanning, logs). */
export const tokenPrefix = 'pn_'

/**
 * The routes a token may reach, as they are registered (method and path; a GET also answers HEAD). Every other route
 * answers a token 403 token-scope, so a new route is closed to tokens until it is added here (and in the spec).
 */
export const tokenRoutes = [
  'GET /api/me',
  'GET /api/me/token',
  'GET /api/foods/search',
  'GET /api/foods/ref/:id',
  'GET /api/your-foods',
  'POST /api/your-foods',
  'GET /api/your-foods/:id',
  'PUT /api/your-foods/:id',
  'DELETE /api/your-foods/:id',
  'GET /api/recipes',
  'POST /api/recipes',
  'GET /api/recipes/:id',
  'PUT /api/recipes/:id',
  'GET /api/combos',
  'POST /api/combos',
  'GET /api/combos/suggestions',
  'GET /api/combos/:id',
  'PUT /api/combos/:id',
  'DELETE /api/combos/:id',
  'GET /api/meals',
  'PUT /api/meals',
  'GET /api/days/:date/diary',
  'POST /api/days/:date/diary',
  'POST /api/days/:date/diary/copy',
  'POST /api/days/:date/diary/combo',
  'GET /api/diary/suggestions',
  'PUT /api/diary/:id',
  'DELETE /api/diary/:id',
  'GET /api/days/:date/status',
]

/**
 * tokenRoutes as Express matches a route's path: the whole path (anchored), in any case, with one trailing slash or
 * none; a parameter is one segment, anything but a slash (as path-to-regexp's). Matched against the path as Express
 * routes it: undecoded, so an encoded slash is no slash to either.
 */
const allowed = tokenRoutes.map((route) => {
  const [method, path] = route.split(' ')
  const segments = path.split('/').map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  return { method, pattern: new RegExp(`^${segments.join('/')}/?$`, 'i') }
})

/** Whether a token may reach the route of method at path (a HEAD is its GET's). */
export function tokenMayReach(method: string, path: string) {
  const asked = method === 'HEAD' ? 'GET' : method
  return allowed.some((route) => route.method === asked && route.pattern.test(path))
}

/**
 * An end as stored: ISO in UTC with a four-digit year (2027-06-01T00:00:00.000Z), so its text sorts as the time does
 * (the hourly pruning compares the text: sessions.ts pruneSignIns). Throws for one that is no time, or whose year
 * isn't 0 to 9999 (toISOString writes it +010000 or -000001, which would sort wrong).
 */
function storedEnd(expiresAt: string) {
  const time = new Date(expiresAt)
  const iso = Number.isNaN(time.getTime()) ? undefined : time.toISOString()
  if (!iso || !/^\d{4}-/.test(iso)) throw new Error(`An API token's end must be a time in the years 0 to 9999, not "${expiresAt}".`)
  return iso
}

/**
 * A new token of the person personId: the token (shown once: only its SHA-256 is kept) and its row. expiresAt: until
 * when it works (a time Date reads, kept as ISO in UTC: storedEnd, which throws for one that is no time; none: until
 * it is revoked). em: nobody's or anyone's (the table is not owned).
 */
export async function makeApiToken(
  em: EntityManager,
  personId: string,
  { name, scope, expiresAt = null }: { name: string; scope: TokenScope; expiresAt?: string | null },
  now = new Date(),
) {
  const token = `${tokenPrefix}${newToken().token}`
  const end = expiresAt === null ? null : storedEnd(expiresAt)
  const row = { id: randomUUID(), personId, name, tokenHash: hashToken(token), scope, createdAt: now.toISOString(), lastUsedAt: null, expiresAt: end }
  await em.insert(ApiToken, row)
  return { token, row }
}

const refused: TokenAuth = { refused: 'token' }

/**
 * What the credentials of a Bearer header are: a token's person and scope, or refused (no token of ours, ended at or
 * before now, or its person disabled or deleted: then the token is deleted). An end that is no time (makeApiToken
 * stores none) has ended: it fails closed. Writes last use at most once a minute. em: nobody's (the table has no owner).
 */
export async function resolveToken(em: EntityManager, credentials: string, now = new Date()): Promise<TokenAuth> {
  if (!credentials.startsWith(tokenPrefix) || !isToken(credentials.slice(tokenPrefix.length))) return refused
  const token = await em.findOne(ApiToken, { tokenHash: hashToken(credentials) })
  if (!token) return refused
  const person = await em.findOne(User, { id: token.personId }, { fields: ['disabledAt'] })
  const ended = token.expiresAt != null && !(Date.parse(token.expiresAt) > now.getTime()) // (NaN: ended)
  if (!person || person.disabledAt || ended) {
    await em.nativeDelete(ApiToken, { id: token.id })
    return refused
  }
  if (!token.lastUsedAt || now.getTime() - Date.parse(token.lastUsedAt) >= touchEveryMs)
    await em.nativeUpdate(ApiToken, { id: token.id }, { lastUsedAt: now.toISOString() })
  return { tokenId: token.id, userId: token.personId, scope: token.scope as TokenScope }
}

/**
 * Middleware (first in createApp with AUTH=accounts, with deviceSessions): for a request with a Bearer header,
 * resolveToken, kept for authOf. (Without one it does nothing: deviceSessions looks at the cookie.)
 */
export function apiTokens(orm: Orm) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const credentials = bearerOf(req)
    if (credentials === undefined) return next()
    resolveToken(orm.em.fork(), credentials).then((token) => {
      setAuthOf(req, { token })
      next()
    }, next)
  }
}

/**
 * What tokenScope answers req, a request with a token: refused (401 token, as requirePerson answers it), read-only (a
 * read token's change) or token-scope (a route not in tokenRoutes), 403 each; undefined: no token, or one that may make
 * it. The path judged is the one Express routes, the mount's (req.baseUrl, as the request has it) and the rest: the
 * same in a route's handler (no mount) as under app.use('/api', …).
 */
function tokenRefusal(req: Request): 'token' | 'read-only' | 'token-scope' | undefined {
  const token = authOf(req).token
  if (!token) return undefined
  if ('refused' in token) return 'token'
  if (token.scope === 'read' && req.method !== 'GET' && req.method !== 'HEAD') return 'read-only'
  if (!tokenMayReach(req.method, req.baseUrl + req.path)) return 'token-scope'
  return undefined
}

/**
 * Whether tokenScope will refuse req, a request with a token. The routes' own rate limits don't count such a request
 * (app.ts): a token's requests that do nothing never use up its person's export, imports or live calls.
 */
export const tokenRefuses = (req: Request) => tokenRefusal(req) !== undefined

/**
 * Before every /api route (app.use('/api', …), the public ones too), for a request with a token: a refused one is
 * answered by requirePerson (401 token); a read token's change 403 read-only; a route not in tokenRoutes 403
 * token-scope (tokenRefusal).
 */
export function tokenScope(req: Request, res: Response, next: NextFunction) {
  const refusal = tokenRefusal(req)
  if (refusal === 'token') return requirePerson(req, res, next)
  if (refusal === 'read-only') return void res.status(403).json({ error: t().auth.tokenReadOnly, reason: 'read-only' })
  if (refusal === 'token-scope') return void res.status(403).json({ error: t().auth.tokenScope, reason: 'token-scope' })
  next()
}

/** GET /api/me/token: the token asking, so a program knows what it may do; a request without one (a session's) 404. */
export function registerApiTokenRoutes(app: Express) {
  app.get('/api/me/token', async (req, res) => {
    const token = authOf(req).token
    const row = token && 'tokenId' in token ? await requestEm().findOne(ApiToken, { id: token.tokenId }) : null
    if (!row) return void res.status(404).json({ error: t().auth.noToken })
    res.json({ id: row.id, name: row.name, scope: row.scope, createdAt: row.createdAt, expiresAt: row.expiresAt ?? null })
  })
}
