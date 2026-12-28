// Personal API tokens (docs/reference/accounts.md, "Accounts and sign-in", "API tokens"): a way into one person's data
// for a program (Claude's MCP adapter, a script), with AUTH=accounts only. A token is `pn_` and 32 random bytes
// (base64url, tokens.ts); the table keeps its SHA-256, never the token, and the token is never logged or answered
// again.
// - Presented as `Authorization: Bearer pn_…`: the request is the token's person's, or nobody's (refused: wrong,
//   revoked, expired, or its person disabled or deleted). It is never the device cookie's: the cookie is not looked at
//   (sessions.ts deviceSessions). Found first of all, as a session is (the rate limits count per person); a refused one
//   is answered 401 by requirePerson (guards.ts) from tokenScope, unless what runs before it answers first: the rate
//   limits, csrfGuard (403 for a change that isn't JSON) and jsonBody (400 for a body that isn't).
// - It reaches only the routes of tokenRoutes (tokenScope, before every other /api route, the public ones too): any
//   other answers 403 token-scope. A read token only reads (GET, HEAD): any other method answers 403 read-only. The
//   instance's routes (requireAdmin) refuse a token, its person an admin or not.
// - Last use is written at most once a minute (as a session's). Disabling or deleting a person, or a reset link,
//   deletes their tokens at once with their sessions (ending.ts endEverySession); a password change keeps them. An
//   expired token (or one of a disabled or deleted person found anyway) is deleted when it is next presented, as a
//   session is; expired ones are pruned with the sessions too.
// - Made by its person with a session (POST /api/me/tokens, re-authenticated as for adding a way in: ways-in.ts), or
//   by whoever runs the server (cli.ts api-token); at most maxApiTokens a person. Listed (GET /api/me/tokens, cli.ts
//   api-tokens) and revoked (DELETE /api/me/tokens/:id, cli.ts revoke-token) by the same, never shown again. The log
//   hears who made or revoked which (its name and scope), never the token.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/core'
import type { Express, NextFunction, Request, Response } from 'express'
import { isDate } from '../../shared/dates.ts'
import { t } from '../../shared/i18n/index.ts'
import type { Orm } from '../platform/orm.ts'
import { userOf } from '../platform/owner.ts'
import { requestEm } from '../platform/request-em.ts'
import { User, uuidOf } from '../platform/users.ts'
import { offIn, usernameOf, type SignInOptions } from './answers.ts'
import { askerOf, refuseAdding, requirePerson } from './guards.ts'
import { authOf, setAuthOf, type TokenAuth } from './request-auth.ts'
import { touchEveryMs } from './sessions.ts'
import { mayBeginAdding } from './ways-in.ts'
import { ApiToken } from './entities.ts'
import { bearerOf, hashToken, isToken, newToken } from './tokens.ts'

/** What a token may do: read only reads (GET and HEAD), write also changes. */
export type TokenScope = 'read' | 'write'

/** Every token starts so: a leaked one is easy to spot (secret scanning, logs). */
export const tokenPrefix = 'pn_'

/**
 * The routes a token may reach, as they are registered (method and path; a GET also answers HEAD). Every other route
 * answers a token 403 token-scope, so a new route is closed to tokens until it is added here (and in the spec, which
 * says why each is open, and why the training routes not here stay closed).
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
  // Training: a day and what is done in it (training/log.routes.ts).
  'GET /api/days/:date',
  'PUT /api/days/:date/exercises/:exerciseId',
  'PUT /api/days/:date/exercises/:exerciseId/sets/:setNumber',
  'PUT /api/days/:date/exercises/:exerciseId/climbs/:colourId',
  'PUT /api/days/:date/exercises/:exerciseId/skip',
  'DELETE /api/days/:date/exercises/:exerciseId/skip',
  'PUT /api/days/:date/exercises/:exerciseId/instead/:insteadId',
  'DELETE /api/days/:date/exercises/:exerciseId/instead/:insteadId',
  'PUT /api/days/:date/efforts/:exerciseId',
  'DELETE /api/days/:date/efforts/:exerciseId',
  'PUT /api/days/:date/note',
  'DELETE /api/days/:date/exercises/:exerciseId',
  'PUT /api/days/:date/extras/:exerciseId',
  // What a day's writes name: the exercises (made, copied, added from the library, changed and linked to it too, never
  // deleted), their groups and sessions, the week's sets per group, the bands, the gyms (theirs changed too), the records.
  'GET /api/exercises',
  'POST /api/exercises',
  'POST /api/exercises/:id/copy',
  'PUT /api/exercises/:id',
  'PUT /api/exercises/:id/library',
  'POST /api/setup/starter',
  'GET /api/exercises/:id/sessions',
  'GET /api/weeks/:date',
  'GET /api/groups',
  'GET /api/bands',
  'GET /api/gyms',
  'POST /api/gyms',
  'PUT /api/gyms/:id',
  'GET /api/records',
  // The plans' entries and a day's order, not the plans over time (training/plan.routes.ts).
  'GET /api/plans',
  'GET /api/plan',
  'POST /api/plan',
  'PUT /api/plan/:id',
  'DELETE /api/plan/:id',
  'PUT /api/plans/:id/days/:weekday/order',
  // The settings (the equipment one has, the rest timer, how helping muscles count) and the weekly check-in.
  'GET /api/settings',
  'PUT /api/settings',
  'GET /api/check-in/:date',
  // Holidays and what they keep apart.
  'GET /api/holidays',
  'POST /api/holidays',
  'PUT /api/holidays/:id',
  'DELETE /api/holidays/:id',
  'PUT /api/holidays/:id/apart/:exerciseId',
  'DELETE /api/holidays/:id/apart/:exerciseId',
  // The skills: how far the person is, which ones they follow, and another step in the plan (training/skills.routes.ts).
  'GET /api/skills',
  'GET /api/skills/:id',
  'PUT /api/skills/:id/followed',
  'DELETE /api/skills/:id/followed',
  'POST /api/skills/:id/step',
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

/** The most API tokens a person can have (that haven't ended). */
export const maxApiTokens = 10

/** A token's name: trimmed, 1 to this many characters (as a passkey's). */
export const tokenNameLength = 60

/** A token's name from what was sent: trimmed; undefined when it isn't 1 to tokenNameLength characters. */
export function tokenName(value: unknown) {
  const name = typeof value === 'string' ? value.trim() : ''
  return name.length >= 1 && name.length <= tokenNameLength ? name : undefined
}

/**
 * The end asked for a new token (POST /api/me/tokens, cli.ts --expires): none (null or absent), or a time with its
 * zone (2027-06-01T00:00:00Z, 2027-06-01T02:00+02:00) on a real calendar day of the years 0100 to 9899 (dates.ts
 * isDate), after now: { end } as sent (makeApiToken keeps it in UTC). Else the problem: time (no such time, or none
 * in that form) or past (at or before now).
 */
export function askedEnd(value: unknown, now = new Date()): { end: string | null } | { problem: 'time' | 'past' } {
  if (value === undefined || value === null) return { end: null }
  const shaped = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)
  const time = shaped && isDate(value.slice(0, 10)) ? Date.parse(value) : NaN
  if (Number.isNaN(time)) return { problem: 'time' }
  if (time <= now.getTime()) return { problem: 'past' }
  return { end: value as string }
}

/** Not ended at now: no end, or one after it (ends are ISO in UTC, so their text compares as the times do). */
const notEnded = (now: Date) => ({ $or: [{ expiresAt: null }, { expiresAt: { $gt: now.toISOString() } }] })

/** The person's tokens that haven't ended at now, newest first. em: nobody's or anyone's (the table is not owned). */
export const apiTokensOf = (em: EntityManager, personId: string, now = new Date()) =>
  em.find(ApiToken, { personId, ...notEnded(now) }, { orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] })

/**
 * makeApiToken, unless the person has maxApiTokens that haven't ended already (then undefined): counted and made in
 * one transaction. (Asked once the fields are checked: name by tokenName, expiresAt by askedEnd.)
 */
export const addApiToken = (em: EntityManager, personId: string, fields: { name: string; scope: TokenScope; expiresAt?: string | null }, now = new Date()) =>
  em.transactional(async (tx) => {
    if ((await tx.count(ApiToken, { personId, ...notEnded(now) })) >= maxApiTokens) return undefined
    return makeApiToken(tx, personId, fields, now)
  })

/** Revokes the person's token named names (in any case): its row, gone now; undefined when it is none of theirs. */
export async function revokeApiToken(em: EntityManager, personId: string, named: string) {
  const id = uuidOf(named)
  const row = id ? await em.findOne(ApiToken, { id, personId }) : null
  if (!row) return undefined
  await em.nativeDelete(ApiToken, { id: row.id })
  return row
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

/** A token as its person's list shows it: never the token or its hash. */
const listed = (row: { id: string; name: string; scope: string; createdAt: string; lastUsedAt?: string | null; expiresAt?: string | null }) => ({
  id: row.id,
  name: row.name,
  scope: row.scope,
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt ?? null,
  expiresAt: row.expiresAt ?? null,
})

/**
 * After requirePerson: GET /api/me/token, the token asking, so a program knows what it may do (a request without one,
 * a session's, 404). With a session (a token's request is refused before: tokenScope), AUTH=accounts only (else 404 as
 * offIn): GET /api/me/tokens, the person's; POST /api/me/tokens { name, scope, expiresAt?, password? }, a new one, its
 * token in this answer only (re-authenticated as adding a way in: ways-in.ts; options.reauthLimits count the wrong
 * passwords); DELETE /api/me/tokens/:id, revoked.
 */
export function registerApiTokenRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const off = offIn(settings)

  app.get('/api/me/token', async (req, res) => {
    const token = authOf(req).token
    const row = token && 'tokenId' in token ? await requestEm().findOne(ApiToken, { id: token.tokenId }) : null
    if (!row) return void res.status(404).json({ error: t().auth.noToken })
    res.json({ id: row.id, name: row.name, scope: row.scope, createdAt: row.createdAt, expiresAt: row.expiresAt ?? null })
  })

  // The person's tokens that haven't ended, newest first.
  app.get('/api/me/tokens', async (_req, res) => {
    if (settings.mode !== 'accounts') return off(res)
    const em = requestEm()
    res.json((await apiTokensOf(em, userOf(em))).map(listed))
  })

  app.post('/api/me/tokens', ...(options.reauthLimits ?? []), async (req, res) => {
    if (settings.mode !== 'accounts') return off(res)
    const em = requestEm()
    const body = (req.body ?? {}) as { name?: unknown; scope?: unknown; expiresAt?: unknown; password?: unknown }
    // A lasting way into the account, as a passkey: the person's own page, and a recent sign-in or their password.
    const may = await mayBeginAdding(em, settings, askerOf(req, body.password))
    if (!may.ok) return refuseAdding(res, may.refusal)
    const name = tokenName(body.name)
    if (name === undefined) return res.status(400).json({ error: t().auth.tokenName(tokenNameLength) })
    const scope = body.scope
    if (scope !== 'read' && scope !== 'write') return res.status(400).json({ error: 'scope is read or write.' })
    const end = askedEnd(body.expiresAt)
    if ('problem' in end)
      return res
        .status(400)
        .json({ error: end.problem === 'past' ? t().auth.tokenEndPast : 'expiresAt is a time with its zone, e.g. 2027-06-01T00:00:00Z, or null.' })
    const made = await addApiToken(em, userOf(em), { name, scope, expiresAt: end.end })
    if (!made) return res.status(409).json({ error: t().auth.apiTokensTooMany(maxApiTokens), reason: 'too-many' })
    // (The name as JSON: whatever was typed, new lines too, stays one line of the log.)
    log(`API token: "${await usernameOf(em)}" made a ${scope} token ${JSON.stringify(name)}.`)
    const { row, token } = made
    res.status(201).json({ id: row.id, name: row.name, scope: row.scope, token, createdAt: row.createdAt, expiresAt: row.expiresAt })
  })

  // Revoked at once: the next request with it is refused (401 token).
  app.delete('/api/me/tokens/:id', async (req, res) => {
    if (settings.mode !== 'accounts') return off(res)
    const em = requestEm()
    const row = await revokeApiToken(em, userOf(em), String(req.params.id))
    if (!row) return res.status(404).json({ error: t().auth.noSuchToken })
    log(`API token: "${await usernameOf(em)}" revoked the ${row.scope} token ${JSON.stringify(row.name)}.`)
    res.status(204).end()
  })
}
