// What the routes of signing in share (auth.routes.ts, oidc.ts, passkeys.ts, switch.ts, api-tokens.ts, people.ts): the
// options createApp hands them, and the answers and checks several of them give alike.
import type { EntityManager } from '@mikro-orm/core'
import type { NextFunction, Request, RequestHandler, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { userOf } from '../platform/owner.ts'
import { normalUsername, User, usernameLength, usernameProblem, type UserRow } from '../platform/users.ts'
import { getInstanceSetting } from '../settings/index.ts'
import type { LinkProblem } from './links.ts'
import type { OidcProvider } from './oidc.ts'
import { passwordLength, passwordProblem } from './passwords.ts'
import type { RedeemProblem } from './redeem.ts'
import { signInMethods, type AuthSettings } from './settings.ts'

export type SignInOptions = {
  settings: AuthSettings
  /** Hears what the log should have: a claimed setup, a sign-in link used. */
  log: (message: string) => void
  /** Before the sign-in with a password: the rate limits of failed tries, per address and per username tried. */
  passwordLimits?: RequestHandler[]
  /**
   * Before the routes of a signed-in person that check their password (a password change, deleting the account, adding
   * a way in): per address and per person, never per a username in the body (a new one each try
   * would be a new count each time).
   */
  reauthLimits?: RequestHandler[]
  /** An admin's reset link and invite (people.ts): only a wrong password of re-authentication counts, per person. */
  linkLimits?: RequestHandler[]
  /**
   * Before a sign-in without a username (a passkey's): the limit of failed tries per address only (per name it would
   * be one count for every such request, so anyone could stop everyone's).
   */
  addressLimits?: RequestHandler[]
  /** The OpenID Connect provider (oidc.ts), with OIDC_* set. */
  oidc?: OidcProvider
  /** What a new person needs to start (their first plan; em is theirs): db.ts startUser, handed in by app.ts. */
  startUser: (em: EntityManager) => Promise<void>
}

/** A display name: trimmed, 1 to 100 characters. */
export const displayNameLength = 100

/**
 * The person as GET /api/me (and a sign-in) answers. hasPassword: they have a password and it is a way in now;
 * hasPin: they set a PIN for the account switcher (AUTH=accounts only).
 */
export async function me(em: EntityManager, userId: string, settings: AuthSettings) {
  const user = await em.findOneOrFail(User, { id: userId })
  // first: whether this is the account the migration to accounts gave every row there was (db.ts keeps its id): what
  // a device kept from before there were accounts (its offline queue, saved answers, settings) is theirs, and moves
  // to them on the device (client/offline/person-data.ts), never to anyone else, an admin included.
  const owner = await getInstanceSetting<string>(em, 'device_data_owner')
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    first: owner === user.id,
    auth: settings.mode,
    methods: signInMethods(settings),
    hasPassword: settings.mode === 'accounts' && settings.passwordLogin && !!user.passwordHash,
    hasPin: settings.mode === 'accounts' && !!user.switchPinHash,
  }
}

/**
 * The answer of a route of signing in that settings' mode has not: 404 with why (AUTH=none: nobody signs in;
 * AUTH=header: the proxy does, reason "proxy").
 */
export const offIn = (settings: AuthSettings) => (res: Response) =>
  settings.mode === 'header' ? res.status(404).json({ error: t().auth.proxy, reason: 'proxy' }) : res.status(404).json({ error: t().auth.off })

/**
 * handlers (the rate limits of failed password tries) for a request whose body's intent is intent only; the others
 * go on untouched.
 */
export function forIntent(intent: string, handlers: RequestHandler[] = []) {
  return (req: Request, res: Response, next: NextFunction) => {
    if ((req.body as { intent?: unknown } | undefined)?.intent !== intent) return next()
    const chain = [...handlers]
    const step = (error?: unknown): void => {
      if (error) return next(error)
      const handler = chain.shift()
      if (!handler) return next()
      void handler(req, res, step)
    }
    step()
  }
}

/** The username of the person em is for, as the log names them. */
export const usernameOf = async (em: EntityManager) => (await em.findOneOrFail(User, { id: userOf(em) })).username

/** Why someone disabled (user.disabledAt) can't sign in: an admin disabled them, or the account is deleted (30 days). */
export const whyRefused = (user: Pick<UserRow, 'deleteAfter'>) => (user.deleteAfter ? 'deleted' : 'disabled')

/** The answer to a link that doesn't work: 404 with why. */
export const linkRefused = (res: Response, problem: LinkProblem) => {
  const error = { unknown: t().auth.linkUnknown, used: t().auth.linkUsed, expired: t().auth.linkExpired }[problem]
  res.status(404).json({ error, reason: problem })
}

/**
 * The answer to a link not redeemed (redeem.ts): the link's 404 (linkRefused), 404 reason closed (the setup), 400 the
 * username taken, 409 reason taken (a passkey someone has).
 */
export function redeemRefused(res: Response, problem: RedeemProblem) {
  if (problem === 'closed') return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
  if (problem === 'usernameTaken') return res.status(400).json({ error: t().auth.usernameTaken })
  if (problem === 'wayInTaken') return res.status(409).json({ error: t().auth.passkeyTaken, reason: 'taken' })
  return linkRefused(res, problem)
}

/** What is wrong with a new password, in the request's language, or undefined. */
export function passwordMessage(password: unknown) {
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

/**
 * A new account's (or the setup's) username, display name and password from body (without the password: with a
 * passkey instead): the username normalised and the display name trimmed, or what is wrong with one of them, in the
 * request's language.
 */
export function accountFields(body: { username?: unknown; displayName?: unknown; password?: unknown }, { password = true } = {}) {
  const username = typeof body.username === 'string' ? normalUsername(body.username) : ''
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
  const problem =
    usernameMessage(username) ??
    (displayName.length < 1 || displayName.length > displayNameLength ? t().auth.displayName(displayNameLength) : undefined) ??
    (password ? passwordMessage(body.password) : undefined)
  return { username, displayName, problem }
}
