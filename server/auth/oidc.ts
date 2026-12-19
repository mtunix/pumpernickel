// Signing in with an OpenID Connect provider (docs/reference.md, "Accounts and sign-in"): OIDC_ISSUER, OIDC_CLIENT_ID,
// OIDC_CLIENT_SECRET (settings.ts), with openid-client: the authorization code flow with PKCE (S256), a state and a
// nonce, the scopes openid, profile and email. The provider's `sub` (at its issuer) is who someone is (an identity,
// entities.ts); the e-mail address is kept for display only.
//
// Invited only: a provider's login signs in the account it was linked to; else, in a flow that began on an invite's
// page, it makes the invited account with it (as the password invite does: auth.routes.ts); else it is refused, and
// nothing is made. A signed-in person links their provider's login in More → Account, and may unlink it unless it is
// their last way in. The admin's setup link (setup.ts) can be completed with it too. "Sign in again" (intent reauth:
// before something that needs a recent sign-in, reauth.ts) asks the provider to ask the person anew (prompt=login,
// max_age=0) and takes only an ID token whose auth_time is after the flow began (60 s of clock skew): a provider that
// answers from its session of before is refused ("stale"), else the sign-in would prove nothing.
//
// A flow: POST /api/auth/oidc/start (a JSON request of this app's page: CSRF-checked) makes a PKCE verifier, a state
// and a nonce, keeps them (with what the flow is for) in a cookie of 10 minutes, pn_oidc, signed with a key of this
// instance (sealed.ts, HMAC-SHA256; instance_settings oidc_state_key, made once), and answers the provider's address, which the
// page opens. The provider sends the browser back to PUBLIC_URL/api/auth/oidc/callback with a code and the state;
// openid-client checks the state against the cookie's, sends the code with the verifier, and checks the ID token (its
// signature by the provider's keys, issuer, audience, expiry, and the nonce). The cookie is deleted then, and its state can't come
// back (used states are kept in memory until they expire). The callback answers with a redirect to a page of the app,
// with ?oidc=… saying what went wrong (or that a login was linked).
//
// The provider's discovery document is fetched at start and kept; while the provider can't be reached, the button is
// hidden (GET /api/auth/config: oidc.available false) and discovery is tried again at the next config request after
// 30 seconds, then after twice as long each time, up to 15 minutes. The server starts either way.
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import type { Express, Request, Response } from 'express'
import * as client from 'openid-client'
import { t } from '../../shared/i18n/index.ts'
import { userEmIn, userOf } from '../platform/owner.ts'
import { namesSomeoneElse, notTheirPage, requestEm } from '../platform/request-em.ts'
import { createUser, freeUsername, normalUsername, User } from '../platform/users.ts'
import { checkInvite, checkLink, useInvite, useLink } from './links.ts'
import { changeAccounts, isUuid, LastAdmin } from './people.ts'
import type { SignInOptions } from './auth.routes.ts'
import { parseCookies, setCookie } from './cookies.ts'
import { instanceKey, opened, sealed } from './sealed.ts'
import { authOf, signIn } from './sessions.ts'
import type { OidcSettings } from './settings.ts'
import { adminCanSignIn } from './setup.ts'
import { Identity, Invite, Session } from './entities.ts'
import { hashToken } from './tokens.ts'
import { forIntent, recentSignIn, switchedInSince } from './reauth.ts'
import { LastWayIn, waysIn } from './ways-in.ts'

/** The cookie of a flow: its path is the flow's routes only. */
export const flowCookie = 'pn_oidc'
const flowPath = '/api/auth/oidc'
/** How long a flow may take, from the start to the callback. */
export const flowMs = 10 * 60_000

/**
 * What a flow is for: signing in, making an invited account, linking the signed-in person's login, the admin's setup;
 * reauth: the signed-in person signing in again (the provider asked to ask them anew), before something that needs a
 * recent sign-in (reauth.ts).
 */
export type Intent = 'signin' | 'invite' | 'link' | 'setup' | 'reauth'

/**
 * What kind of error error is, for the log: its name and code where they are plain words (an Error's name, the
 * library's codes such as OAUTH_JWT_CLAIM_COMPARISON_FAILED), else "of an unknown kind". Never its message: it can hold
 * what the provider or the browser sent.
 */
export function errorKind(error: unknown) {
  const fields = typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {}
  const words = [fields.name, fields.code].filter((word): word is string => typeof word === 'string' && /^[A-Za-z_]{1,40}$/.test(word))
  return words.length ? words.join(' ') : 'of an unknown kind'
}

/** How far the provider's clock may be off ours, for a reauth's auth_time. */
const clockSkewS = 60

/** What the cookie keeps of a flow. */
type Flow = {
  state: string
  nonce: string
  verifier: string
  intent: Intent
  /** invite, setup: the link's token. */
  token?: string
  /** link: who started it (still the one signed in at the callback, or refused); reauth: whose login it must be. */
  userId?: string
  /** signin, reauth: the app's page to open afterwards (a path of this app). */
  returnTo?: string
  /** reauth: when it began (ms): the provider's sign-in (auth_time) must be no older. link: a switch into the session
   * since then refuses the callback (reauth.ts). */
  begun?: number
  /** When the flow ends (ms). */
  expires: number
}

/** The provider: its configuration (from discovery), fetched at start and again after a failure (see the top). */
export type OidcProvider = {
  settings: OidcSettings
  /** The configuration, if discovery worked (now or before); tries again when due. Never throws. */
  configuration(): Promise<client.Configuration | undefined>
}

const firstRetryMs = 30_000
const lastRetryMs = 15 * 60_000

/** The provider of settings, discovery begun at once. log hears whether it worked. */
export function oidcProvider(settings: OidcSettings, log: (message: string) => void): OidcProvider {
  let configuration: client.Configuration | undefined
  let trying: Promise<void> | undefined
  let retryAt = 0
  let waitMs = firstRetryMs
  const issuer = new URL(settings.issuer)
  const insecure = issuer.protocol === 'http:' // (settings.ts: only on this machine)

  async function discover() {
    try {
      const options = { timeout: 10, ...(insecure && { execute: [client.allowInsecureRequests] }) }
      const found = await client.discovery(issuer, settings.clientId, settings.clientSecret, undefined, options)
      // The client authentication the provider takes: client_secret_basic where it says so or says nothing (the
      // standard's default), else client_secret_post.
      const methods = found.serverMetadata().token_endpoint_auth_methods_supported
      const basic = !methods || methods.includes('client_secret_basic')
      const auth = basic ? client.ClientSecretBasic(settings.clientSecret) : client.ClientSecretPost(settings.clientSecret)
      const chosen = new client.Configuration(found.serverMetadata(), settings.clientId, settings.clientSecret, auth)
      chosen.timeout = 10
      if (insecure) client.allowInsecureRequests(chosen)
      // The ID token's signature checked against the provider's keys (its JWKS) too, not only the TLS of the token
      // request (which the standard allows): a token answered by anyone else is refused.
      client.enableNonRepudiationChecks(chosen)
      configuration = chosen
      log(`OIDC: ${settings.name} (${settings.issuer}) is ready for signing in.`)
    } catch (error) {
      retryAt = Date.now() + waitMs
      log(
        `OIDC: ${settings.name} (${settings.issuer}) could not be reached (${errorKind(error)}); its button is hidden, tried again in ${Math.round(waitMs / 1000)} s.`,
      )
      waitMs = Math.min(waitMs * 2, lastRetryMs)
    }
  }

  function due() {
    if (!configuration && !trying && Date.now() >= retryAt) trying = discover().finally(() => (trying = undefined))
    return trying
  }
  void due()

  return {
    settings,
    async configuration() {
      await due()
      return configuration
    },
  }
}

/** A path of this app to open after signing in, or undefined: one slash, not the API, nothing odd. */
export function appPath(value: unknown) {
  if (typeof value !== 'string' || value.length > 500 || !/^\/(?![/\\])[\x21-\x7e]*$/.test(value) || /^\/api(\/|$)/i.test(value)) return undefined
  // As it stands, not after the URL parser's clean-up: "/.//evil.example" becomes "//evil.example", another site.
  const url = new URL(value, 'http://app')
  return url.origin === 'http://app' && url.pathname + url.search + url.hash === value ? value : undefined
}

/** What the provider says of the person, for a new account: a username and a name to show. */
async function namesFrom(em: EntityManager, claims: client.IDToken, except?: string) {
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
  const wanted = normalUsername(text(claims.preferred_username) || text(claims.email) || 'person')
  const username = await freeUsername(em, wanted, except)
  const displayName = (text(claims.name) || text(claims.given_name) || username).slice(0, 100)
  return { username, displayName }
}

/**
 * The routes of signing in with the provider (see the top), with or without a session: POST /api/auth/oidc/start, GET
 * /api/auth/oidc/callback. Without OIDC settings (or with AUTH=none/header) they answer 404.
 */
export function registerOidcRoutes(app: Express, options: SignInOptions, provider: OidcProvider | undefined) {
  const { settings, log, startUser } = options
  const off = (res: Response) => res.status(404).json({ error: t().auth.oidcOff, reason: 'off' })
  /** States used by a callback, until their flow would have ended: none comes back. */
  const used = new Map<string, number>()

  const cookieHeader = (req: Request, value: string, maxAge: number) =>
    setCookie(flowCookie, value, { maxAge, path: flowPath, secure: settings.cookieSecure === 'auto' ? req.secure : settings.cookieSecure })

  // { intent, token?, returnTo?, password? }: a new flow; answers { url } (the provider's page) and sets the flow's
  // cookie. (The password limits for intent link only: the one that may check a password.)
  app.post('/api/auth/oidc/start', forIntent('link', options.reauthLimits), async (req, res) => {
    if (!provider) return off(res)
    const body = (req.body ?? {}) as { intent?: unknown; token?: unknown; returnTo?: unknown; password?: unknown }
    const intent = body.intent
    if (intent !== 'signin' && intent !== 'invite' && intent !== 'link' && intent !== 'setup' && intent !== 'reauth')
      return res.status(400).json({ error: 'intent is signin, invite, link, setup or reauth.' })
    const em = requestEm()
    const flow: Partial<Flow> = { intent }
    if (intent === 'link') {
      // Only for the person signed in on this device, who must still be the one at the callback; signed in recently,
      // or with their password (reauth.ts): a lasting way into the account.
      const { session } = authOf(req)
      if (!session) return res.status(401).json({ error: t().auth.signIn })
      if (notTheirPage(req, session.userId)) return res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
      const recent = await recentSignIn(em, settings, session, body.password)
      if (recent === 'reauth') return res.status(403).json({ error: t().auth.reauth, reason: 'reauth' })
      if (recent === 'wrong') {
        res.locals.wrongPassword = true // (counts as a failed sign-in: app.ts)
        return res.status(403).json({ error: t().auth.wrongCurrent })
      }
      flow.userId = session.userId
      flow.begun = Date.now()
    } else if (intent === 'reauth') {
      // The person signed in on this device, signing in again: the provider is asked to ask them anew.
      const { session } = authOf(req)
      if (!session) return res.status(401).json({ error: t().auth.signIn })
      if (namesSomeoneElse(req, session.userId)) return res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
      Object.assign(flow, { userId: session.userId, returnTo: appPath(body.returnTo), begun: Date.now() })
    } else if (intent === 'invite') {
      const checked = await checkInvite(em, body.token)
      if (!checked.ok) return res.status(404).json({ error: t().auth[`link${problemName(checked.problem)}`], reason: checked.problem })
      flow.token = body.token as string
    } else if (intent === 'setup') {
      if (await adminCanSignIn(em, settings)) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
      const checked = await checkLink(em, 'setup', body.token)
      if (!checked.ok) return res.status(404).json({ error: t().auth[`link${problemName(checked.problem)}`], reason: checked.problem })
      flow.token = body.token as string
    } else flow.returnTo = appPath(body.returnTo)
    const configuration = await provider.configuration()
    if (!configuration) return res.status(503).json({ error: t().auth.oidcUnavailable(provider.settings.name), reason: 'unavailable' })
    const verifier = client.randomPKCECodeVerifier()
    const full: Flow = { ...flow, intent, state: client.randomState(), nonce: client.randomNonce(), verifier, expires: Date.now() + flowMs }
    const url = client.buildAuthorizationUrl(configuration, {
      redirect_uri: `${settings.publicUrl}${flowPath}/callback`,
      scope: 'openid profile email',
      code_challenge: await client.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state: full.state,
      nonce: full.nonce,
      // (A sign-in again: not the provider's own session of before, the person is asked now; checked at the callback.)
      ...(intent === 'reauth' && { prompt: 'login', max_age: '0' }),
    })
    res.append('Set-Cookie', cookieHeader(req, sealed(await instanceKey(em, 'oidc_state_key'), 'oidc', full), flowMs / 1000))
    res.json({ url: url.href })
  })

  // The provider sends the browser back here (see the top). Every answer is a redirect to a page of the app.
  app.get('/api/auth/oidc/callback', async (req, res) => {
    if (!provider) return off(res)
    const em = requestEm()
    const now = Date.now()
    res.set('Cache-Control', 'no-store')
    res.append('Set-Cookie', cookieHeader(req, '', 0)) // the flow is over, whatever comes of it
    for (const [state, until] of used) if (until <= now) used.delete(state)
    const flow = opened<Flow>(await instanceKey(em, 'oidc_state_key'), 'oidc', parseCookies(req.get('Cookie')).get(flowCookie), now)
    const back = (code: string, intent = flow?.intent) => {
      if (intent !== 'reauth') return res.redirect(`${intent === 'link' ? '/more/account' : '/'}?oidc=${code}`)
      const page = new URL(flow?.returnTo ?? '/more/account', 'http://app')
      page.searchParams.set('oidc', code)
      res.redirect(page.pathname + page.search)
    }
    if (!flow || used.has(flow.state)) {
      log(`OIDC: a sign-in with ${provider.settings.name} came back without its flow (no cookie, a changed or ended one, or one used before): refused.`)
      return back('failed')
    }
    used.set(flow.state, flow.expires)
    const configuration = await provider.configuration()
    if (!configuration) return back('unavailable')
    let claims: client.IDToken
    try {
      const query = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''
      const tokens = await client.authorizationCodeGrant(configuration, new URL(`${settings.publicUrl}${flowPath}/callback${query}`), {
        pkceCodeVerifier: flow.verifier,
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      })
      claims = tokens.claims()!
      if (typeof claims.email !== 'string' && tokens.access_token) {
        // (Some providers put the address only in the userinfo answer: for display, so it may fail.)
        const info = await client.fetchUserInfo(configuration, tokens.access_token, claims.sub).catch(() => undefined)
        if (typeof info?.email === 'string') claims = { ...claims, email: info.email }
      }
    } catch (error) {
      const cancelled = error instanceof client.AuthorizationResponseError && error.error === 'access_denied'
      log(
        `OIDC: a sign-in with ${provider.settings.name} ${cancelled ? 'was cancelled at the provider' : `failed: its answer was refused (${errorKind(error)})`}.`,
      )
      return back(cancelled ? 'cancelled' : 'failed')
    }
    const issuer = provider.settings.issuer
    const email = typeof claims.email === 'string' ? claims.email.slice(0, 254) : null
    const identity = await em.findOne(Identity, { provider: issuer, subject: claims.sub })

    if (flow.intent === 'link') {
      // The person who started it, still signed in on this device.
      const { session } = authOf(req)
      const userId = session?.userId
      if (!session || !userId || userId !== flow.userId) return back('signed-out')
      // Switched into since it began: whoever switched in may not be the person (reauth.ts).
      if (switchedInSince(session, flow.begun ?? 0)) return back('reauth')
      if (identity) return back(identity.personId === userId ? 'linked' : 'taken')
      if (await em.count(Identity, { provider: issuer, personId: userId })) return back('already')
      try {
        await em.insert(Identity, { id: randomUUID(), provider: issuer, subject: claims.sub, personId: userId, email, createdAt: new Date(now).toISOString() })
      } catch (error) {
        if (error instanceof UniqueConstraintViolationException) return back('taken') // (linked meanwhile)
        throw error
      }
      const { username } = await em.findOneOrFail(User, { id: userId })
      log(`OIDC: "${username}" linked their ${provider.settings.name} login.`)
      return back('linked')
    }

    if (flow.intent === 'reauth') {
      // The person who started it, with their own login, and asked by the provider since (auth_time; a provider that
      // keeps its session of before despite prompt=login and max_age=0 is refused: the sign-in would prove nothing).
      if (!identity || identity.personId !== flow.userId) return back('reauth-other')
      const authTime = claims.auth_time
      if (typeof authTime !== 'number' || authTime < Math.floor(flow.begun! / 1000) - clockSkewS) {
        log(
          `OIDC: a sign-in again with ${provider.settings.name} was refused: the provider did not ask anew (auth_time ${typeof authTime === 'number' ? 'before the start' : 'missing'}).`,
        )
        return back('stale')
      }
      const user = await em.findOneOrFail(User, { id: identity.personId })
      if (user.disabledAt) return back(user.deleteAfter ? 'deleted' : 'disabled')
      await signIn(em, req, res, user.id, 'oidc', settings, { identityId: identity.id })
      return res.redirect(flow.returnTo ?? '/more/account')
    }

    if (flow.intent === 'setup') {
      if (identity) return back('taken')
      const done = await taken(() =>
        em.transactional(async (tx) => {
          if (await adminCanSignIn(tx, settings)) return { ok: false, problem: 'closed' } as const
          const usedLink = await useLink(tx, 'setup', flow.token)
          if (!usedLink.ok) return usedLink
          const { username, displayName } = await namesFrom(tx, claims, usedLink.personId)
          await tx.nativeUpdate(User, { id: usedLink.personId }, { username, displayName })
          const identityId = randomUUID()
          await tx.insert(Identity, {
            id: identityId,
            provider: issuer,
            subject: claims.sub,
            personId: usedLink.personId,
            email,
            createdAt: new Date(now).toISOString(),
          })
          return { ok: true, id: usedLink.personId, username, identityId } as const
        }),
      )
      if (!done.ok) return back(done.problem === 'closed' ? 'setup-closed' : done.problem === 'taken' ? 'taken' : `link-${done.problem}`)
      await signIn(em, req, res, done.id, 'oidc', settings, { identityId: done.identityId })
      log(`Setup: the admin "${done.username}" was set up with ${provider.settings.name}; the setup is closed.`)
      return res.redirect('/')
    }

    if (identity) {
      // signin, or an invite's flow of someone who has an account already: signs it in (the invite stays unused).
      const user = await em.findOneOrFail(User, { id: identity.personId })
      if (user.disabledAt) return back(user.deleteAfter ? 'deleted' : 'disabled')
      await signIn(em, req, res, user.id, 'oidc', settings, { identityId: identity.id })
      return res.redirect(flow.returnTo ?? '/')
    }
    if (flow.intent !== 'invite') {
      log(`OIDC: a ${provider.settings.name} login that no account here has was refused (invited only).`)
      return back('not-invited')
    }
    // An invite: the new person, with the invite's role and their own start, as the password invite makes them.
    const made = await taken(() =>
      em.transactional(async (tx) => {
        const usedInvite = await useInvite(tx, flow.token)
        if (!usedInvite.ok) return usedInvite
        const { username, displayName } = await namesFrom(tx, claims)
        const id = await createUser(tx, { username, displayName, role: usedInvite.role })
        await tx.nativeUpdate(Invite, { tokenHash: hashToken(flow.token!) }, { personId: id }) // who it made
        const identityId = randomUUID()
        await tx.insert(Identity, { id: identityId, provider: issuer, subject: claims.sub, personId: id, email, createdAt: new Date(now).toISOString() })
        await startUser(userEmIn(tx, id))
        return { ok: true, id, username, role: usedInvite.role, identityId } as const
      }),
    )
    if (!made.ok) return back(made.problem === 'taken' ? 'taken' : `invite-${made.problem}`)
    await signIn(em, req, res, made.id, 'oidc', settings, { identityId: made.identityId })
    log(`Invite used: "${made.username}" joined as ${made.role === 'admin' ? 'an admin' : 'a member'}, with ${provider.settings.name}.`)
    res.redirect('/')
  })
}

/**
 * work, or (the transaction undone) problem 'taken' when a unique key refused it: the identity linked to someone
 * meanwhile (or a username taken meanwhile: tried once more would find a free one, but this is rare enough to say so).
 */
async function taken<T>(work: () => Promise<T>): Promise<T | { ok: false; problem: 'taken' }> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof UniqueConstraintViolationException) return { ok: false, problem: 'taken' }
    throw error
  }
}

/** 'unknown' → 'Unknown': the key of the link's message (t().auth.linkUnknown, …). */
const problemName = (problem: 'unknown' | 'used' | 'expired') => (problem[0].toUpperCase() + problem.slice(1)) as 'Unknown' | 'Used' | 'Expired'

/**
 * The signed-in person's logins of the provider (after requirePerson): GET /api/auth/identities (with whether each can
 * be unlinked), DELETE /api/auth/identities/:id (not their last way in: 409).
 */
export function registerIdentityRoutes(app: Express, options: SignInOptions, provider: OidcProvider | undefined) {
  const { settings, log } = options
  const off = (res: Response) => res.status(404).json({ error: t().auth.oidcOff, reason: 'off' })

  app.get('/api/auth/identities', async (_req, res) => {
    if (!provider) return off(res)
    const em = requestEm()
    const rows = await em.find(Identity, { personId: userOf(em), provider: provider.settings.issuer }, { orderBy: { createdAt: 'asc' } })
    const removable = (await waysIn(em, settings, userOf(em))) > 1
    res.json(rows.map((row) => ({ id: row.id, provider: provider.settings.name, email: row.email ?? null, createdAt: row.createdAt, removable })))
  })

  app.delete('/api/auth/identities/:id', async (req, res) => {
    if (!provider) return off(res)
    const em = requestEm()
    const me = userOf(em)
    const id = String(req.params.id).toLowerCase()
    const identity = isUuid(id) ? await em.findOne(Identity, { id, personId: me, provider: provider.settings.issuer }) : null
    if (!identity) return res.status(404).json({ error: t().auth.noSuchIdentity })
    try {
      await changeAccounts(em, settings, async (tx) => {
        await tx.nativeDelete(Identity, { id: identity.id })
        if ((await waysIn(tx, settings, me)) < 1) throw new LastWayIn()
        // The sessions signed in with it end (a lost phone's), but the one unlinking it.
        const current = authOf(req).session?.sessionId
        await tx.nativeDelete(Session, { personId: me, identityId: identity.id, ...(current && { id: { $ne: current } }) })
      })
    } catch (error) {
      if (error instanceof LastWayIn) return res.status(409).json({ error: t().auth.lastWayIn, reason: 'lastWayIn' })
      if (error instanceof LastAdmin) return res.status(409).json({ error: t().people.lastAdmin, reason: 'lastAdmin' })
      throw error
    }
    const { username } = await em.findOneOrFail(User, { id: me })
    log(`OIDC: "${username}" unlinked their ${provider.settings.name} login.`)
    res.status(204).end()
  })
}
