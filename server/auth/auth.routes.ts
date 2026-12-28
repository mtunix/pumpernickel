// The routes of signing in (docs/reference/accounts.md, "Accounts and sign-in", has their requests and answers):
// - for anyone (registerSignInRoutes, before requirePerson; the OIDC provider's: oidc.ts; passkeys': passkeys.ts; the
//   account switcher's: switch.ts): GET /api/auth/config, POST /api/auth/login,
//   POST /api/auth/logout, GET + POST /api/auth/setup (the admin's setup link), POST /api/auth/link (a sign-in link
//   from the command line, cli.ts), GET + POST /api/auth/invite (an admin's invite: a new person), GET + POST
//   /api/auth/reset (an admin's reset link: a new password);
// - for the signed-in person (registerAccountRoutes, after it): GET + PUT /api/me (the display name),
//   POST /api/me/delete (deleting one's own account), POST /api/auth/password, GET /api/auth/sessions,
//   DELETE /api/auth/sessions/:id.
// With AUTH=none nobody signs in: /api/me is the first user's, the config says so, the others answer 404. With
// AUTH=header the proxy in front signs people in and out (header.ts): /api/me is the person it names, deleting one's
// account works, and the routes of passwords, links and sessions answer 404 (reason "proxy").
import type { Express } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { userOf } from '../platform/owner.ts'
import { requestEm } from '../platform/request-em.ts'
import { normalUsername, User, usernameProblem, uuidOf } from '../platform/users.ts'
import { accountFields, displayNameLength, me, offIn, passwordMessage, redeemRefused, whyRefused, type SignInOptions } from './answers.ts'
import { checkRedemption, redeemLink } from './redeem.ts'
import { mayBeginAdding, signedInRecently } from './ways-in.ts'
import { askerOf, refuseAdding } from './guards.ts'
import { hashPassword, verifyPassword } from './passwords.ts'
import { authOf } from './request-auth.ts'
import { endSession, sessionEnd, sessionEnded, signIn, signOut, signOutOther } from './sessions.ts'
import { markDeleted } from './ending.ts'
import { adminCanSignIn, changeAccounts, LastAdmin } from './setup.ts'
import { signInMethods } from './settings.ts'
import { Device, Invite, Session } from './entities.ts'

/** The routes anyone may ask (no session needed): see the top. */
export function registerSignInRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const accounts = settings.mode === 'accounts'
  const off = offIn(settings)

  // What the sign-in page offers: nothing secret. methods: the ways in that work now (the OIDC provider only while it
  // can be reached: oidc.ts); oidc: its name, and whether it can be reached (else its button is off); passkeys: where
  // they work. A provider slow to answer holds the page up 2 seconds, then counts as not reached: the page asks again.
  app.get('/api/auth/config', async (_req, res) => {
    const available = !!options.oidc && !!(await options.oidc.configuration(2000))
    res.json({
      auth: settings.mode,
      methods: signInMethods(settings).filter((method) => method !== 'oidc' || available),
      setupPending: accounts && !(await adminCanSignIn(requestEm(), settings)),
      ...(options.oidc && { oidc: { name: options.oidc.settings.name, available } }),
      // passkeys: the one page address they work at (PUBLIC_URL's origin); the page at another offers none.
      ...(settings.passkeys && { passkeys: { origin: settings.passkeys.origin } }),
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
    if (!user || !ok) return res.status(401).json({ error: t().auth.wrongLogin })
    // Disabled or deleted: said only after the right password (so it tells nothing about whether a name is someone's).
    if (user.disabledAt) {
      const reason = whyRefused(user)
      return res.status(403).json({ error: t().auth[reason], reason })
    }
    if (rehash) await em.nativeUpdate(User, { id: user.id }, { passwordHash: await hashPassword(password) })
    await signIn(em, req, res, user.id, 'password', settings)
    res.json(await me(em, user.id, settings))
  })

  // Ends this person's session on this device (nothing to end: fine as well). { userId }: someone else's on this
  // device (the account switcher's list: switch.ts), whoever is active.
  app.post('/api/auth/logout', async (req, res) => {
    if (!accounts) return off(res)
    const userId = (req.body as { userId?: unknown } | undefined)?.userId
    if (typeof userId === 'string' && userId.toLowerCase() !== authOf(req).session?.userId) await signOutOther(requestEm(), req, res, userId, settings)
    else await signOut(requestEm(), req, res, settings)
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
    // (A person disabled since the link was made: as if it never was, and it is spent: redeem.ts.)
    const used = await redeemLink(em, options, { kind: 'login', token })
    if (!used.ok) return redeemRefused(res, used.problem)
    await signIn(em, req, res, used.personId, 'link', settings)
    log(`Sign-in link used: "${used.username}" signed in.`)
    res.json(await me(em, used.personId, settings))
  })

  // The admin's setup link (setup.ts): whether it works, and the admin it claims.
  app.get('/api/auth/setup', async (req, res) => {
    const em = requestEm()
    if (!accounts) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
    const checked = await checkRedemption(em, settings, { kind: 'setup', token: req.query.token })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    res.json({ username: checked.person!.username, displayName: checked.person!.displayName })
  })

  // Claims the admin: username, display name, password; signs them in. Then the setup is closed.
  app.post('/api/auth/setup', async (req, res) => {
    const em = requestEm()
    if (!accounts || (await adminCanSignIn(em, settings))) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
    if (!settings.passwordLogin) return res.status(403).json({ error: t().auth.passwordOff }) // (with OIDC: oidc.ts)
    const body = (req.body ?? {}) as { token?: unknown; username?: unknown; displayName?: unknown; password?: unknown }
    const { username, displayName, problem } = accountFields(body)
    if (problem) return res.status(400).json({ error: problem }) // before the link is used: a typo doesn't spend it
    const names = { username, displayName, ifTaken: 'refuse' } as const
    const checked = await checkRedemption(em, settings, { kind: 'setup', token: body.token, names })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    const hash = await hashPassword(body.password as string) // (outside the transaction: it takes a while)
    // (A username taken meanwhile: the same answer, the link not spent.)
    const claimed = await redeemLink(em, options, { kind: 'setup', token: body.token, names, wayIn: { kind: 'password', hash } })
    if (!claimed.ok) return redeemRefused(res, claimed.problem)
    await signIn(em, req, res, claimed.personId, 'setup', settings, claimed.wayIn)
    log(`Setup: the admin "${username}" was set up; the setup is closed.`)
    res.json(await me(em, claimed.personId, settings))
  })

  // An admin's invite (people.ts): whether it works, and the role it gives. Doesn't use it.
  app.get('/api/auth/invite', async (req, res) => {
    if (!accounts) return off(res)
    const checked = await checkRedemption(requestEm(), settings, { kind: 'invite', token: req.query.token })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    res.json({ role: checked.role })
  })

  // Accepts an invite: { token, username, displayName, password } makes the new person (with the invite's role and
  // what every person starts with: db.ts startUser) and signs them in on this device. Each field is checked before
  // the invite is used, so a typo or a taken username doesn't spend it.
  app.post('/api/auth/invite', async (req, res) => {
    if (!accounts) return off(res)
    if (!settings.passwordLogin) return res.status(403).json({ error: t().auth.passwordOff })
    const em = requestEm()
    const body = (req.body ?? {}) as { token?: unknown; username?: unknown; displayName?: unknown; password?: unknown }
    const { username, displayName, problem } = accountFields(body)
    if (problem) return res.status(400).json({ error: problem })
    const names = { username, displayName, ifTaken: 'refuse' } as const
    const checked = await checkRedemption(em, settings, { kind: 'invite', token: body.token, names })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    const hash = await hashPassword(body.password as string) // (outside the transaction: it takes a while)
    // (A username taken meanwhile: the same answer, the invite not spent.)
    const made = await redeemLink(em, options, { kind: 'invite', token: body.token, names, wayIn: { kind: 'password', hash } })
    if (!made.ok) return redeemRefused(res, made.problem)
    await signIn(em, req, res, made.personId, 'invite', settings, made.wayIn)
    log(`Invite used: "${username}" joined as ${made.role === 'admin' ? 'an admin' : 'a member'}.`)
    res.json(await me(em, made.personId, settings))
  })

  // An admin's reset link (people.ts): whether it works, and whose it is. Doesn't use it.
  app.get('/api/auth/reset', async (req, res) => {
    if (!accounts) return off(res)
    const checked = await checkRedemption(requestEm(), settings, { kind: 'reset', token: req.query.token })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    res.json({ username: checked.person!.username, displayName: checked.person!.displayName })
  })

  // Uses a reset link: { token, password } is the person's new password; every session of theirs ends (on every
  // device), and they are signed in on this one. The password is checked before the link is used.
  app.post('/api/auth/reset', async (req, res) => {
    if (!accounts) return off(res)
    if (!settings.passwordLogin) return res.status(403).json({ error: t().auth.passwordOff })
    const em = requestEm()
    const body = (req.body ?? {}) as { token?: unknown; password?: unknown }
    const problem = passwordMessage(body.password)
    if (problem) return res.status(400).json({ error: problem })
    const checked = await checkRedemption(em, settings, { kind: 'reset', token: body.token })
    if (!checked.ok) return redeemRefused(res, checked.problem)
    const hash = await hashPassword(body.password as string) // (outside the transaction: it takes a while)
    const reset = await redeemLink(em, options, { kind: 'reset', token: body.token, wayIn: { kind: 'password', hash } })
    if (!reset.ok) return redeemRefused(res, reset.problem)
    await signIn(em, req, res, reset.personId, 'reset', settings, reset.wayIn)
    log(`Reset link used: "${reset.username}" set a new password.`)
    res.json(await me(em, reset.personId, settings))
  })
}

/** The routes of the signed-in person (after requirePerson): see the top. */
export function registerAccountRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const accounts = settings.mode === 'accounts'
  const off = offIn(settings)

  app.get('/api/me', async (_req, res) => {
    const em = requestEm()
    res.json(await me(em, userOf(em), settings))
  })

  // { displayName }: the name the app shows for the person (also in the admin's list).
  app.put('/api/me', async (req, res) => {
    const name = (req.body as { displayName?: unknown } | undefined)?.displayName
    const displayName = typeof name === 'string' ? name.trim() : ''
    if (displayName.length < 1 || displayName.length > displayNameLength) return res.status(400).json({ error: t().auth.displayName(displayNameLength) })
    const em = requestEm()
    await em.nativeUpdate(User, { id: userOf(em) }, { displayName })
    res.json(await me(em, userOf(em), settings))
  })

  // Deletes the person's own account ({ password }: their current one, if they have one): as an admin's delete
  // (people.ts), disabled now and removed with all their data after 30 days, which an admin can undo until then; every
  // session of theirs ends, this one too. Not the last admin who can sign in (409).
  app.post('/api/me/delete', ...(options.reauthLimits ?? []), async (req, res) => {
    if (settings.mode === 'none') return off(res)
    const em = requestEm()
    const user = await em.findOneOrFail(User, { id: userOf(em) })
    const password = (req.body as { password?: unknown } | undefined)?.password
    // The password, to be sure it is them, if it is a way in (with AUTH=header or PASSWORD_LOGIN=false it isn't: the
    // proxy or the provider signed them in; the app asks once more, as for everyone).
    const asked = settings.mode === 'accounts' && settings.passwordLogin && user.passwordHash
    if (asked && !(await verifyPassword(asked, typeof password === 'string' ? password : '')).ok) {
      res.locals.wrongPassword = true // (counts as a failed sign-in: app.ts)
      return res.status(403).json({ error: t().auth.wrongCurrent })
    }
    try {
      // (Read again: other changes ran before this one's turn, and tx knows the person as loaded above.)
      await changeAccounts(em, settings, async (tx) => markDeleted(tx, await tx.findOneOrFail(User, { id: user.id }, { refresh: true }), new Date()))
    } catch (error) {
      if (error instanceof LastAdmin) return res.status(409).json({ error: t().people.lastAdmin })
      throw error
    }
    await signOut(em, req, res, settings) // (the session is gone already: the cookie goes when no one is left on the device)
    const { deleteAfter } = await em.fork().findOneOrFail(User, { id: user.id })
    log(`Account: "${user.username}" deleted their own account (removed in 30 days).`)
    res.json({ deleteAfter })
  })

  // A new password: the current one is needed, unless this session began with a sign-in link (the CLI's, for a
  // forgotten password) less than 15 minutes ago; without one (a first password), a sign-in less than 15 minutes ago.
  // Every other session of the person ends.
  app.post('/api/auth/password', ...(options.reauthLimits ?? []), async (req, res) => {
    if (!accounts) return off(res)
    if (!settings.passwordLogin) return res.status(403).json({ error: t().auth.passwordOff }) // (a password would be no way in)
    const em = requestEm()
    const { session } = authOf(req) as { session: NonNullable<ReturnType<typeof authOf>['session']> }
    const user = await em.findOneOrFail(User, { id: userOf(em) })
    const { current, next } = (req.body ?? {}) as { current?: unknown; next?: unknown }
    const fromLink = session.method === 'link' && signedInRecently(session) // (not after a switch into it: ways-in.ts)
    if (user.passwordHash && !fromLink) {
      const { ok } = await verifyPassword(user.passwordHash, typeof current === 'string' ? current : '')
      if (!ok) {
        res.locals.wrongPassword = true // (counts as a failed sign-in: app.ts)
        return res.status(403).json({ error: t().auth.wrongCurrent })
      }
    }
    // A first password is a new way in, as a passkey (ways-in.ts): only from the person's own page and within 15
    // minutes of signing in (by a link too); else sign in again first (someone using a session left open on a shared
    // device mustn't add one).
    if (!user.passwordHash) {
      const may = await mayBeginAdding(em, settings, askerOf(req))
      if (!may.ok) return refuseAdding(res, may.refusal)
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
    const id = uuidOf(String(req.params.id))
    const session = id ? await em.findOne(Session, { id, personId: userOf(em) }) : null
    if (!session) return res.status(404).json({ error: t().auth.noSuchSession })
    if (session.id === authOf(req).session?.sessionId) await signOut(em, req, res, settings)
    else await endSession(em, session.deviceId, session.id)
    res.status(204).end()
  })
}
