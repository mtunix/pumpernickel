// The routes of signing in (docs/reference.md, "Accounts and sign-in", has their requests and answers):
// - for anyone (registerSignInRoutes, before requirePerson): GET /api/auth/config, POST /api/auth/login,
//   POST /api/auth/logout, GET + POST /api/auth/setup (the admin's setup link), POST /api/auth/link (a sign-in link
//   from the command line, cli.ts);
// - for the signed-in person (registerAccountRoutes, after it): GET /api/me, POST /api/auth/password,
//   GET /api/auth/sessions, DELETE /api/auth/sessions/:id.
// With AUTH=none nobody signs in: /api/me is the first user's, the config says so, the others answer 404.
import type { EntityManager } from '@mikro-orm/core'
import type { Express, Request, RequestHandler, Response } from 'express'
import { t } from '../i18n/index.ts'
import { userOf } from '../owner.ts'
import { requestEm } from '../request-em.ts'
import { User } from '../users.ts'
import { useLink, checkLink, type LinkProblem } from './links.ts'
import { hashPassword, normalUsername, passwordLength, passwordProblem, usernameLength, usernameProblem, verifyPassword } from './passwords.ts'
import { authOf, endSession, sessionEnd, sessionEnded, signIn, signOut } from './sessions.ts'
import { adminCanSignIn, adminToClaim } from './setup.ts'
import { signInMethods, type AuthSettings } from './settings.ts'
import { Device, Invite, Session } from './tables.ts'

export type SignInOptions = {
  settings: AuthSettings
  /** Hears what the log should have: a claimed setup, a sign-in link used. */
  log: (message: string) => void
  /** Before the routes that check a password (sign-in, password change): the rate limits of failed tries. */
  passwordLimits?: RequestHandler[]
}

/** Whether text is a UUID (session ids; anything else would be an error in Postgres's uuid column, not "none"). */
const isUuid = (text: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)

/** A display name: trimmed, 1 to 100 characters. */
export const displayNameLength = 100

/** The person as GET /api/me (and a sign-in) answers. */
async function me(em: EntityManager, userId: string, settings: AuthSettings) {
  const user = await em.findOneOrFail(User, { id: userId })
  return { id: user.id, username: user.username, displayName: user.displayName, role: user.role, auth: settings.mode, methods: signInMethods(settings) }
}

/** The answer to a link that doesn't work: 404 with why. */
const linkRefused = (res: Response, problem: LinkProblem) => {
  const error = { unknown: t().auth.linkUnknown, used: t().auth.linkUsed, expired: t().auth.linkExpired }[problem]
  res.status(404).json({ error, reason: problem })
}

/** What is wrong with a new password, in the request's language, or undefined. */
function passwordMessage(password: unknown) {
  if (typeof password !== 'string') return t().auth.passwordShort(passwordLength.min)
  const problem = passwordProblem(password)
  if (problem === 'short') return t().auth.passwordShort(passwordLength.min)
  if (problem === 'long') return t().auth.passwordLong(passwordLength.max)
  return undefined
}

/** What is wrong with a username (normalUsername already), in the request's language, or undefined. */
function usernameMessage(username: string) {
  const problem = usernameProblem(username)
  if (problem === 'length') return t().auth.usernameLength(usernameLength.max)
  if (problem === 'characters') return t().auth.usernameCharacters
  return undefined
}

/** The routes anyone may ask (no session needed): see the top. */
export function registerSignInRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const accounts = settings.mode === 'accounts'
  /** With AUTH=none these routes are not there: 404 with why. */
  const off = (res: Response) => res.status(404).json({ error: t().auth.off })

  // What the sign-in page offers: nothing secret.
  app.get('/api/auth/config', async (_req, res) => {
    res.json({
      auth: settings.mode,
      methods: signInMethods(settings),
      setupPending: accounts && !(await adminCanSignIn(requestEm())),
    })
  })

  app.post('/api/auth/login', ...(options.passwordLimits ?? []), async (req, res) => {
    if (!accounts) return off(res)
    if (!settings.passwordLogin) return res.status(403).json({ error: t().auth.passwordOff })
    const { username, password } = (req.body ?? {}) as { username?: unknown; password?: unknown }
    if (typeof username !== 'string' || typeof password !== 'string') return res.status(400).json({ error: 'Send username and password.' })
    const em = requestEm()
    const name = normalUsername(username)
    const user = usernameProblem(name) ? null : await em.findOne(User, { username: name })
    // The same work, and the same answer, whether the name is someone's, has no password, or is disabled.
    const { ok, rehash } = await verifyPassword(user?.passwordHash, password)
    if (!user || !ok || user.disabledAt) return res.status(401).json({ error: t().auth.wrongLogin })
    if (rehash) await em.nativeUpdate(User, { id: user.id }, { passwordHash: await hashPassword(password) })
    await signIn(em, req, res, user.id, 'password', settings)
    res.json(await me(em, user.id, settings))
  })

  // Ends this person's session on this device (nothing to end: fine as well).
  app.post('/api/auth/logout', async (req, res) => {
    if (!accounts) return off(res)
    await signOut(requestEm(), req, res, settings)
    res.status(204).end()
  })

  // A sign-in link from the command line (cli.ts): signs its person in, once, within 15 minutes; also with
  // PASSWORD_LOGIN=false (it is how someone without a password, or who forgot it, gets in). The page at the link's
  // address sends it here (a POST, so a preview of the address doesn't spend it). The log says it was used, never
  // the token.
  app.post('/api/auth/link', async (req, res) => {
    if (!accounts) return off(res)
    const em = requestEm()
    const token = (req.body as { token?: unknown } | undefined)?.token
    const used = await em.transactional(async (tx) => {
      const link = await useLink(tx, 'login', token)
      if (!link.ok) return link
      // Disabled since the link was made: as if it never was (and it is spent).
      const person = await tx.findOne(User, { id: link.personId, disabledAt: null })
      return person ? { ...link, username: person.username } : ({ ok: false, problem: 'unknown' } as const)
    })
    if (!used.ok) return linkRefused(res, used.problem)
    await signIn(em, req, res, used.personId, 'link', settings)
    log(`Sign-in link used: "${used.username}" signed in.`)
    res.json(await me(em, used.personId, settings))
  })

  // The admin's setup link (setup.ts): whether it works, and the admin it claims.
  app.get('/api/auth/setup', async (req, res) => {
    const em = requestEm()
    if (!accounts || (await adminCanSignIn(em))) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
    const checked = await checkLink(em, 'setup', req.query.token)
    if (!checked.ok) return linkRefused(res, checked.problem)
    const admin = await em.findOneOrFail(User, { id: checked.personId })
    res.json({ username: admin.username, displayName: admin.displayName })
  })

  // Claims the admin: username, display name, password; signs them in. Then the setup is closed.
  app.post('/api/auth/setup', async (req, res) => {
    const em = requestEm()
    if (!accounts || (await adminCanSignIn(em))) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
    const body = (req.body ?? {}) as { token?: unknown; username?: unknown; displayName?: unknown; password?: unknown }
    const username = typeof body.username === 'string' ? normalUsername(body.username) : ''
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
    const problem =
      usernameMessage(username) ??
      (displayName.length < 1 || displayName.length > displayNameLength ? t().auth.displayName(displayNameLength) : undefined) ??
      passwordMessage(body.password)
    if (problem) return res.status(400).json({ error: problem }) // before the link is used: a typo doesn't spend it
    const checked = await checkLink(em, 'setup', body.token)
    if (!checked.ok) return linkRefused(res, checked.problem)
    const passwordHash = await hashPassword(body.password as string) // (outside the transaction: it takes a while)
    const claimed = await em.transactional(async (tx) => {
      const used = await useLink(tx, 'setup', body.token)
      if (used.ok) await tx.nativeUpdate(User, { id: used.personId }, { username, displayName, passwordHash })
      return used
    })
    if (!claimed.ok) return linkRefused(res, claimed.problem)
    await signIn(em, req, res, claimed.personId, 'setup', settings)
    log(`Setup: the admin "${username}" was set up; the setup is closed.`)
    res.json(await me(em, claimed.personId, settings))
  })
}

/** The routes of the signed-in person (after requirePerson): see the top. */
export function registerAccountRoutes(app: Express, options: SignInOptions) {
  const { settings } = options
  const accounts = settings.mode === 'accounts'
  const off = (res: Response) => res.status(404).json({ error: t().auth.off })

  app.get('/api/me', async (_req, res) => {
    const em = requestEm()
    res.json(await me(em, userOf(em), settings))
  })

  // A new password: the current one is needed, unless there is none, or this session began with a sign-in link (the
  // CLI's, for a forgotten password) less than 15 minutes ago. Every other session of the person ends.
  app.post('/api/auth/password', ...(options.passwordLimits ?? []), async (req, res) => {
    if (!accounts) return off(res)
    const em = requestEm()
    const { session } = authOf(req) as { session: NonNullable<ReturnType<typeof authOf>['session']> }
    const user = await em.findOneOrFail(User, { id: userOf(em) })
    const { current, next } = (req.body ?? {}) as { current?: unknown; next?: unknown }
    const fromLink = session.method === 'link' && Date.now() - Date.parse(session.createdAt) < 15 * 60_000
    if (user.passwordHash && !fromLink) {
      const { ok } = await verifyPassword(user.passwordHash, typeof current === 'string' ? current : '')
      if (!ok) return res.status(403).json({ error: t().auth.wrongCurrent })
    }
    const problem = passwordMessage(next)
    if (problem) return res.status(400).json({ error: problem })
    const passwordHash = await hashPassword(next as string)
    const signedOut = await em.transactional(async (tx) => {
      await tx.nativeUpdate(User, { id: user.id }, { passwordHash })
      await tx.nativeDelete(Invite, { personId: user.id, kind: { $in: ['login', 'reset'] }, usedAt: null })
      return tx.nativeDelete(Session, { personId: user.id, id: { $ne: session.sessionId } })
    })
    res.json({ signedOut })
  })

  // The person's sessions, on every device: the one asking marked current.
  app.get('/api/auth/sessions', async (req, res) => {
    if (!accounts) return off(res)
    const em = requestEm()
    const now = new Date()
    const sessions = (await em.find(Session, { personId: userOf(em) }, { orderBy: { lastUsedAt: 'desc' } })).filter((row) => !sessionEnded(row, settings, now))
    const devices = new Map((await em.find(Device, { id: { $in: sessions.map((row) => row.deviceId) } })).map((device) => [device.id, device]))
    res.json(
      sessions.map((row) => ({
        id: row.id,
        current: row.id === authOf(req).session?.sessionId,
        userAgent: devices.get(row.deviceId)?.userAgent ?? null,
        method: row.method,
        signedInAt: row.createdAt,
        lastUsedAt: row.lastUsedAt,
        endsAt: sessionEnd(row, settings),
      })),
    )
  })

  // Ends one of the person's sessions (another device, or this one: then as signing out).
  app.delete('/api/auth/sessions/:id', async (req, res) => {
    if (!accounts) return off(res)
    const em = requestEm()
    const id = String(req.params.id)
    const session = isUuid(id) ? await em.findOne(Session, { id, personId: userOf(em) }) : null
    if (!session) return res.status(404).json({ error: t().auth.noSuchSession })
    if (session.id === authOf(req).session?.sessionId) await signOut(em, req, res, settings)
    else await endSession(em, session.deviceId, session.id)
    res.status(204).end()
  })
}
