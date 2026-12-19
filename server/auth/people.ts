// The admin's management of people (More → Users; docs/reference.md, "Accounts and sign-in", has the requests and
// answers). Every route is under /api/admin, behind one check for the whole prefix (registerPeopleRoutes): a member
// gets 403, and with AUTH=none (nobody signs in) they answer 404. With AUTH=header the proxy lets people in and
// AUTH_ADMINS says who is an admin (header.ts): roles, invites and reset links answer 409 there.
// - GET /api/admin/users: the people: username, display name, role, created, last sign-in, disabled, deleted (until
//   when). Nothing of anyone's data, not even how much of it there is: an admin manages accounts, never data.
// - PUT /api/admin/users/:id/role, POST …/disable, …/enable, …/delete, …/restore: the account's role and state.
// - POST /api/admin/users/:id/reset-link: a link (a day, once) with which the person sets a new password (or adds a
//   passkey); the admin never sets or sees a password.
// - GET, POST /api/admin/invites, DELETE /api/admin/invites/:id: the open invites (a week, once), a new one, withdrawn.
// A reset link and an invite let someone in: they need the admin's own page (401 reason person), and a sign-in less
// than 15 minutes ago or the admin's password where it is a way in (reauth.ts; 403 reason reauth: sign in again). The
// command line's links (cli.ts) don't.
// The rule over all of it: never leave the instance without an admin who can sign in (setup.ts adminCanSignIn); a
// change that would is refused (409) and changes nothing. Disabling or deleting someone ends their sessions on every
// device at once. A deleted person is disabled, and removed with all their data 30 days later (purge.ts) unless an
// admin undoes it first. The log hears what an admin did, with both usernames; never a link's token.
import type { EntityManager } from '@mikro-orm/core'
import type { Express, NextFunction, Request, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { userOf } from '../platform/owner.ts'
import { notTheirPage, requestEm } from '../platform/request-em.ts'
import { adminOnly } from './guards.ts'
import { User, type Role, type UserRow } from '../platform/users.ts'
import { createInvite, createLink, linkLifetimeMs } from './links.ts'
import { recentSignIn } from './reauth.ts'
import type { SignInOptions } from './auth.routes.ts'
import { authOf } from './sessions.ts'
import { adminCanSignIn } from './setup.ts'
import type { AuthSettings } from './settings.ts'
import { Invite, Session } from './entities.ts'

const day = 86_400_000
/** How long a deleted person's account and data are kept, so that an admin can undo it. */
export const keepDeletedMs = 30 * day

/** An invite's note: at most this many characters. */
export const noteLength = 100

/** Whether text is a UUID (users' ids; anything else would be an error in Postgres's uuid column, not "none"). */
export const isUuid = (text: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)

/** A person as the admin's list shows them: their account, nothing of their data. you: the admin asking. */
export function personInfo(user: UserRow, you: string) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role as Role,
    createdAt: user.createdAt,
    lastSignInAt: user.lastSignInAt ?? null,
    disabledAt: user.disabledAt ?? null,
    deleteAfter: user.deleteAfter ?? null,
    you: user.id === you,
  }
}

/** Refused: afterwards no admin could sign in. */
export class LastAdmin extends Error {}

let changing: Promise<unknown> = Promise.resolve()

/**
 * Runs work when the account changes before it are done, one at a time in this process (changeAccounts, and the
 * accounts AUTH=header makes: auth/header.ts): the server is one process (as its rate limits assume).
 */
export function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = changing.then(work)
  changing = run.catch(() => {})
  return run
}

/**
 * Changes accounts with change, in a transaction, all or nothing; refused (LastAdmin, nothing changed) when afterwards
 * no admin could sign in (with settings' ways in). One change at a time (oneAtATime), so that two at once (two admins
 * demoting each other) can't both see the other still there.
 */
export function changeAccounts<T>(em: EntityManager, settings: AuthSettings, change: (tx: EntityManager) => Promise<T>): Promise<T> {
  return oneAtATime(() =>
    em.transactional(async (tx) => {
      const result = await change(tx)
      if (!(await adminCanSignIn(tx, settings))) throw new LastAdmin()
      return result
    }),
  )
}

/**
 * Ends every session of the person, on every device (a device on which they were active has nobody active from its
 * next request on: sessions.ts resolveRequest), and their sign-in and reset links that weren't used. Returns how many
 * sessions ended.
 */
export async function endEverySession(em: EntityManager, personId: string) {
  await em.nativeDelete(Invite, { personId, kind: { $in: ['login', 'reset'] }, usedAt: null })
  return em.nativeDelete(Session, { personId })
}

/** The person's account deleted at now: disabled (since now, unless before), removed after keepDeletedMs. */
export async function markDeleted(em: EntityManager, user: UserRow, now: Date) {
  const deleteAfter = new Date(now.getTime() + keepDeletedMs).toISOString()
  await em.nativeUpdate(User, { id: user.id }, { disabledAt: user.disabledAt ?? now.toISOString(), deleteAfter })
  await endEverySession(em, user.id)
}

/** Where a link points: PUBLIC_URL's, else the server's own address (the page adds its origin). */
const linkTo = (options: SignInOptions, path: string, token: string) => `${options.settings.publicUrl ?? ''}${path}?token=${token}`

export function registerPeopleRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options
  const onlyAdmins = adminOnly(() => t().people.adminOnly)
  // One check for every route under the prefix (Express matches it regardless of case and of a trailing slash, as the
  // routes): nobody signs in with AUTH=none, so nobody is managed; else admins only.
  app.use('/api/admin', (req: Request, res: Response, next: NextFunction) => {
    if (settings.mode === 'none') return void res.status(404).json({ error: t().auth.off })
    onlyAdmins(req, res, next).catch(next)
  })

  /**
   * A link that lets someone in (a reset link: into that account; an invite: a new one) only from the admin's own page
   * (else 401 reason person, as adding a passkey), and from an admin who signed in less than 15 minutes ago, or gives
   * their password where it is a way in (reauth.ts): not from someone using an admin's session left open. Else
   * answered 403 (reason reauth: sign in again) and false.
   */
  async function recentEnough(req: Request, res: Response, em: EntityManager) {
    const { session } = authOf(req)
    if (!session) return true // (AUTH=none has no admin routes; AUTH=header no links)
    if (notTheirPage(req, session.userId)) {
      res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
      return false
    }
    const recent = await recentSignIn(em, settings, session, (req.body as { password?: unknown } | undefined)?.password)
    if (recent === 'reauth') res.status(403).json({ error: t().auth.reauth, reason: 'reauth' })
    if (recent === 'wrong') {
      res.locals.wrongPassword = true // (the one answer of these routes that counts as a failed sign-in: app.ts)
      res.status(403).json({ error: t().auth.wrongCurrent })
    }
    return recent === 'ok'
  }

  /** The admin asking: their username, for the log. */
  const adminName = async (em: EntityManager) => (await em.findOneOrFail(User, { id: userOf(em) })).username

  /** The person :id names, or a 404 answered (undefined). */
  async function personFor(req: Request, res: Response, em: EntityManager) {
    const id = String(req.params.id)
    const user = isUuid(id) ? await em.findOne(User, { id: id.toLowerCase() }) : null
    if (!user) res.status(404).json({ error: t().people.noSuchPerson })
    return user ?? undefined
  }

  /**
   * A change of :id's account (change: in the transaction, the person as they are; a string: refused with 409 and
   * that message), checked against the last-admin rule; answers the person as they are then. done: for the log, what
   * the admin did to the person (their username).
   */
  function accountRoute(done: (username: string) => string, change: (tx: EntityManager, user: UserRow, admin: string, now: Date) => Promise<string | void>) {
    return async (req: Request, res: Response) => {
      const em = requestEm()
      const user = await personFor(req, res, em)
      if (!user) return
      const admin = userOf(em)
      try {
        const refused = await changeAccounts(em, settings, async (tx) => {
          const now = new Date()
          const current = await tx.findOneOrFail(User, { id: user.id })
          return change(tx, current, admin, now)
        })
        if (refused) return res.status(409).json({ error: refused })
      } catch (error) {
        if (error instanceof LastAdmin) return res.status(409).json({ error: t().people.lastAdmin })
        throw error
      }
      log(`People: "${await adminName(em)}" ${done(`"${user.username}"`)}.`)
      const fresh = em.fork()
      res.json(personInfo(await fresh.findOneOrFail(User, { id: user.id }), admin))
    }
  }

  app.get('/api/admin/users', async (_req, res) => {
    const em = requestEm()
    const users = await em.find(User, {}, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    res.json(users.map((user) => personInfo(user, userOf(em))))
  })

  // { role: 'admin' | 'member' }. Also one's own (another admin who can sign in must be left).
  app.put('/api/admin/users/:id/role', async (req, res) => {
    if (settings.mode === 'header') return void res.status(409).json({ error: t().people.proxyRoles })
    const role = (req.body as { role?: unknown } | undefined)?.role
    if (role !== 'admin' && role !== 'member') return void res.status(400).json({ error: 'role is admin or member.' })
    await accountRoute(
      (name) => `made ${name} ${role === 'admin' ? 'an admin' : 'a member'}`,
      async (tx, user) => {
        await tx.nativeUpdate(User, { id: user.id }, { role })
      },
    )(req, res)
  })

  // Can't sign in until enabled again; signed out everywhere now. Not one's own (More → Account deletes it).
  app.post(
    '/api/admin/users/:id/disable',
    accountRoute(
      (name) => `disabled ${name}`,
      async (tx, user, admin, now) => {
        if (user.id === admin) return t().people.notYourself
        if (!user.disabledAt) await tx.nativeUpdate(User, { id: user.id }, { disabledAt: now.toISOString() })
        await endEverySession(tx, user.id)
      },
    ),
  )

  app.post(
    '/api/admin/users/:id/enable',
    accountRoute(
      (name) => `enabled ${name}`,
      async (tx, user) => {
        if (user.deleteAfter) return t().people.deletedRestore
        await tx.nativeUpdate(User, { id: user.id }, { disabledAt: null })
      },
    ),
  )

  // Disabled now, removed with all their data after 30 days (purge.ts); until then restore undoes it. A second delete
  // keeps the first date. Not one's own (More → Account).
  app.post(
    '/api/admin/users/:id/delete',
    accountRoute(
      (name) => `deleted ${name} (removed in 30 days)`,
      async (tx, user, admin, now) => {
        if (user.id === admin) return t().people.notYourself
        if (!user.deleteAfter) await markDeleted(tx, user, now)
      },
    ),
  )

  // Undoes a delete within the 30 days: the account as it was before, enabled, or disabled still when it was disabled
  // before the delete (markDeleted kept that date; the delete's own is deleteAfter − 30 days).
  app.post(
    '/api/admin/users/:id/restore',
    accountRoute(
      (name) => `undid the delete of ${name}`,
      async (tx, user) => {
        if (!user.deleteAfter) return t().people.notDeleted
        const deletedAt = Date.parse(user.deleteAfter) - keepDeletedMs
        const disabledBefore = !!user.disabledAt && Date.parse(user.disabledAt) < deletedAt
        await tx.nativeUpdate(User, { id: user.id }, { disabledAt: disabledBefore ? user.disabledAt : null, deleteAfter: null })
      },
    ),
  )

  // A reset link for the person (a day, once; a new one replaces an unused one): they set a new password with it, or
  // add a passkey, and are signed out everywhere else (auth.routes.ts, passkeys.ts). Not for a disabled person; not
  // without password sign-in or passkeys.
  app.post('/api/admin/users/:id/reset-link', ...(options.linkLimits ?? []), async (req, res) => {
    const em = requestEm()
    if (settings.mode === 'header') return res.status(409).json({ error: t().people.proxyLinks })
    if (!settings.passwordLogin && !settings.passkeys) return res.status(403).json({ error: t().auth.passwordOff }) // (nothing to set)
    if (!(await recentEnough(req, res, em))) return
    const user = await personFor(req, res, em)
    if (!user) return
    if (user.disabledAt) return res.status(409).json({ error: t().people.disabledNoLink })
    const now = new Date()
    const token = await createLink(em, 'reset', user.id, now, userOf(em))
    log(`People: "${await adminName(em)}" made a reset link for "${user.username}".`)
    res.json({ link: linkTo(options, '/reset', token), expiresAt: new Date(now.getTime() + linkLifetimeMs.reset).toISOString() })
  })

  /** An open invite as the list shows it: id (its token's hash: never the link), role, note, by whom, until when. */
  const inviteInfo = (
    invite: { tokenHash: string; role?: string | null; note?: string | null; createdAt: string; expiresAt: string },
    by: Map<string, string>,
    createdBy?: string | null,
  ) => ({
    id: invite.tokenHash,
    role: invite.role as Role,
    note: invite.note ?? null,
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
    createdBy: (createdBy && by.get(createdBy)) ?? null,
  })

  // The invites not used, withdrawn or expired yet, newest first.
  app.get('/api/admin/invites', async (_req, res) => {
    const em = requestEm()
    const open = await em.find(
      Invite,
      { kind: 'invite', usedAt: null, expiresAt: { $gt: new Date().toISOString() } },
      { orderBy: [{ createdAt: 'desc' }, { tokenHash: 'asc' }] },
    )
    const makers = [...new Set(open.map((invite) => invite.createdBy).filter((id): id is string => !!id))]
    const by = new Map((await em.find(User, { id: { $in: makers } })).map((user) => [user.id, user.username]))
    res.json(open.map((invite) => inviteInfo(invite, by, invite.createdBy)))
  })

  // { role, note? }: a new invite; its link is in this answer only.
  app.post('/api/admin/invites', ...(options.linkLimits ?? []), async (req, res) => {
    if (settings.mode === 'header') return res.status(409).json({ error: t().people.proxyLinks })
    if (!settings.passwordLogin && !settings.oidc && !settings.passkeys) return res.status(403).json({ error: t().auth.passwordOff }) // (nothing to accept it with)
    if (!(await recentEnough(req, res, requestEm()))) return
    const { role, note } = (req.body ?? {}) as { role?: unknown; note?: unknown }
    if (role !== 'admin' && role !== 'member') return res.status(400).json({ error: 'role is admin or member.' })
    if (note !== undefined && note !== null && typeof note !== 'string') return res.status(400).json({ error: 'note is text.' })
    const text = typeof note === 'string' ? note.trim() : ''
    if (text.length > noteLength) return res.status(400).json({ error: t().people.note(noteLength) })
    const em = requestEm()
    const admin = userOf(em)
    const made = await createInvite(em, { role, note: text || null, createdBy: admin })
    const name = await adminName(em)
    log(`People: "${name}" made an invite (${role}).`)
    const invite = await em.fork().findOneOrFail(Invite, { tokenHash: made.id })
    res.status(201).json({ link: linkTo(options, '/invite', made.token), invite: inviteInfo(invite, new Map([[admin, name]]), admin) })
  })

  // Withdraws an open invite: its link no longer works.
  app.delete('/api/admin/invites/:id', async (req, res) => {
    const em = requestEm()
    const id = String(req.params.id).toLowerCase()
    const gone = /^[0-9a-f]{64}$/.test(id) ? await em.nativeDelete(Invite, { tokenHash: id, kind: 'invite', usedAt: null }) : 0
    if (!gone) return res.status(404).json({ error: t().people.noSuchInvite })
    log(`People: "${await adminName(em)}" withdrew an invite.`)
    res.status(204).end()
  })
}
