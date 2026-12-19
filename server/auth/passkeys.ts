// Passkeys (WebAuthn; docs/reference.md, "Accounts and sign-in"), with @simplewebauthn/server: signing in with one,
// adding one to one's account, and an invite, the admin's setup link or a reset link completed with one. On only with
// AUTH=accounts and a PUBLIC_URL WebAuthn works at (settings.ts): its hostname is the RP ID, its origin the one page
// address the answers must come from; never the request's Host or X-Forwarded-*.
//
// A flow, shaped like an OIDC provider's (oidc.ts): POST /api/auth/passkeys/start (a JSON request of this app's page:
// CSRF-checked) with what it is for (intent) answers the options for the browser (navigator.credentials.create or
// .get) and keeps the challenge, with what it is for, in a cookie of 5 minutes, pn_passkey (HttpOnly, SameSite=Strict,
// its path the passkey routes only), signed with a key of this instance (sealed.ts; instance_settings
// passkey_flow_key, made once). POST /api/auth/passkeys/finish with the browser's answer deletes the cookie whatever
// comes of it, refuses a flow that is missing, changed, ended or used before (used challenges are kept in memory until
// they end), and checks the answer against the cookie's challenge, the origin, the RP ID, and user verification
// (required: a passkey stands for a password, so having the device is not enough).
// - signin: discoverable (no username asked): the passkey is found by its credential id among those for this RP ID,
//   its user handle must be its person's, its signature by its key, its counter above the one stored (unless both are
//   0: synced passkeys send 0; one that went back is refused and logged: a cloned passkey, maybe).
// - add: for the person signed in on the device, who must still be the one (with the same session) at the finish,
//   and signed in within 15 minutes or giving their password (where a password is a way in): someone using a session
//   left open must not add a lasting way into the account. At most 20 per person.
// - invite, setup, reset: as their password forms (auth.routes.ts), each field checked at the start, before the link is
//   used, and the link used at the finish, in the transaction that stores the passkey.
// The person's routes (registerPasskeyRoutes, after requirePerson): their passkeys for this RP ID, renamed, removed
// (not their last way in: ways-in.ts).
import { randomUUID } from 'node:crypto'
import { UniqueConstraintViolationException, type EntityManager } from '@mikro-orm/core'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
  type VerifiedRegistrationResponse,
} from '@simplewebauthn/server'
import { isoBase64URL } from '@simplewebauthn/server/helpers'
import type { Express, Request, Response } from 'express'
import { t } from '../../shared/i18n/index.ts'
import { userEmIn, userOf } from '../platform/owner.ts'
import { notTheirPage, requestEm } from '../platform/request-em.ts'
import { createUser, User } from '../platform/users.ts'
import { parseCookies, setCookie } from './cookies.ts'
import { checkInvite, checkLink, useInvite, useLink } from './links.ts'
import { changeAccounts, endEverySession, LastAdmin } from './people.ts'
import { accountFields, linkRefused, me, offIn, resetPerson, usernameTaken, type SignInOptions } from './auth.routes.ts'
import { instanceKey, opened, sealed } from './sealed.ts'
import { authOf, signIn } from './sessions.ts'
import type { AuthSettings, PasskeySettings } from './settings.ts'
import { adminCanSignIn } from './setup.ts'
import { Invite, Passkey, Session, type PasskeyRow } from './entities.ts'
import { hashToken } from './tokens.ts'
import { forIntent, recentSignIn, switchedInSince } from './reauth.ts'
import { LastWayIn, waysIn } from './ways-in.ts'

/** The cookie of a flow: its path is the passkey routes only. */
export const passkeyCookie = 'pn_passkey'
const flowPath = '/api/auth/passkeys'
/** How long a flow may take, from the start to the finish (the browser's own timeout is the same). */
export const passkeyFlowMs = 5 * 60_000
/** The most passkeys a person can have (for this RP ID). */
export const maxPasskeys = 20
/** A passkey's name: trimmed, 1 to this many characters. */
export const passkeyNameLength = 60
/** The signature algorithms taken: ES256, EdDSA, RS256 (what authenticators make). */
const algorithms = [-7, -8, -257]

/** What a flow is for: signing in, adding a passkey to the signed-in person, an invite, the setup, a reset link. */
export type PasskeyIntent = 'signin' | 'add' | 'invite' | 'setup' | 'reset'
const intents: PasskeyIntent[] = ['signin', 'add', 'invite', 'setup', 'reset']

/** What the cookie keeps of a flow. */
type Flow = {
  intent: PasskeyIntent
  /** The challenge the browser was given (base64url): its answer must have signed it. */
  challenge: string
  /** When the flow ends (ms). */
  expires: number
  /** add: the person; invite: the new person's id (chosen at the start); setup, reset: the link's person. */
  userId?: string
  /** add: the session it began in (still the device's active one at the finish, or refused). */
  sessionId?: string
  /** add: when it began (ms): a switch into the session since then refuses the finish (reauth.ts). */
  begun?: number
  /** invite, setup, reset: the link's token. */
  token?: string
  /** invite, setup: the new account's names, checked at the start. */
  username?: string
  displayName?: string
}

/** The id a passkey stores for its person (WebAuthn's user.id, its user handle): the UTF-8 bytes of their UUID. */
const userHandleOf = (userId: string) => new TextEncoder().encode(userId)

const transportsOf = (row: { transports?: string | null }) => (row.transports ? (JSON.parse(row.transports) as AuthenticatorTransportFuture[]) : undefined)

/** A passkey as the person's list shows it. */
const listed = (row: PasskeyRow, removable: boolean) => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt,
  lastUsedAt: row.lastUsedAt ?? null,
  backedUp: row.backedUp,
  removable,
})

/** A passkey's name from what was sent: trimmed and at most passkeyNameLength; otherwise "Passkey". */
const nameOf = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, passkeyNameLength) : 'Passkey')

/** The row of a new passkey of personId from a verified registration, for rpId. */
function newRow(info: NonNullable<VerifiedRegistrationResponse['registrationInfo']>, personId: string, rpId: string, name: string, now: string) {
  const { credential } = info
  return {
    id: randomUUID(),
    credentialId: credential.id,
    personId,
    rpId,
    publicKey: isoBase64URL.fromBuffer(credential.publicKey),
    counter: credential.counter,
    transports: credential.transports?.length ? JSON.stringify(credential.transports) : null,
    deviceType: info.credentialDeviceType,
    backedUp: info.credentialBackedUp,
    name,
    createdAt: now,
    lastUsedAt: null,
  }
}

/** The answer when passkeys are off (or the mode has no sign-in page: offIn). */
const passkeysOff = (settings: AuthSettings, res: Response) =>
  settings.mode !== 'accounts' ? offIn(settings)(res) : res.status(404).json({ error: t().auth.passkeysOff, reason: 'off' })

/**
 * Why the library refused an answer, as a fixed phrase for the log: never its own text, which quotes the challenge and
 * what the browser sent (the origin, the ceremony's type: anyone's words, new lines too).
 */
export function refusalOf(error: unknown) {
  const message = error instanceof Error ? error.message : ''
  const kinds: [RegExp, string][] = [
    [/^Unexpected \w+ response challenge|^Custom challenge verifier/, "not the flow's challenge"],
    [/^Unexpected \w+ response origin/, 'another origin'],
    [/^Unexpected RP ID hash/, 'another RP ID'],
    [/^User verification/, 'no user verification'],
    [/^User (presence|not present)/, 'no user presence'],
    [/^Unexpected (\w+ response type|credential type)/, 'another ceremony'],
    [/^Unexpected public key alg|missing numeric alg/, 'an algorithm not allowed'],
  ]
  return kinds.find(([pattern]) => pattern.test(message))?.[1] ?? 'malformed, or the signature is wrong'
}

/**
 * The routes of a flow (see the top), with or without a session: POST /api/auth/passkeys/start, POST
 * /api/auth/passkeys/finish. With passkeys off they answer 404 (reason "off"); with AUTH=none/header as offIn.
 */
export function registerPasskeyFlowRoutes(app: Express, options: SignInOptions) {
  const { settings, log, startUser } = options
  /** Challenges a finish took, until their flow would have ended: none comes back. */
  const used = new Map<string, number>()

  const cookieHeader = (req: Request, value: string, maxAge: number) =>
    setCookie(passkeyCookie, value, {
      maxAge,
      path: flowPath,
      sameSite: 'Strict',
      secure: settings.cookieSecure === 'auto' ? req.secure : settings.cookieSecure,
    })

  // { intent, token?, username?, displayName?, password? }: a new flow; answers { options } (for the browser) and sets
  // the flow's cookie.
  // (The password limits, failed tries per address and person, for intent add only: the one that checks a password.)
  app.post(`${flowPath}/start`, forIntent('add', options.reauthLimits), async (req, res) => {
    const passkeys = settings.passkeys
    if (settings.mode !== 'accounts' || !passkeys) return passkeysOff(settings, res)
    const body = (req.body ?? {}) as { intent?: unknown; token?: unknown; username?: unknown; displayName?: unknown; password?: unknown }
    const intent = body.intent as PasskeyIntent
    if (!intents.includes(intent)) return res.status(400).json({ error: 'intent is signin, add, invite, setup or reset.' })
    const em = requestEm()
    const flow: Omit<Flow, 'challenge' | 'expires'> = { intent }
    let options: object
    if (intent === 'signin') {
      // Discoverable: no allow list, the authenticator offers the passkeys it has for this RP ID.
      options = await generateAuthenticationOptions({ rpID: passkeys.rpId, userVerification: 'required', allowCredentials: [], timeout: passkeyFlowMs })
    } else {
      let user: { id: string; username: string; displayName: string }
      if (intent === 'add') {
        const { session } = authOf(req)
        if (!session) return res.status(401).json({ error: t().auth.signIn })
        // (A page of someone else, who used the app here before a switch: not into this person's account.)
        if (notTheirPage(req, session.userId)) return res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
        const person = await em.findOneOrFail(User, { id: session.userId })
        // Signed in recently, or the password (where it is a way in); else sign in again first (reauth.ts).
        const recent = await recentSignIn(em, settings, session, body.password)
        if (recent === 'reauth') return res.status(403).json({ error: t().auth.reauth, reason: 'reauth' })
        if (recent === 'wrong') {
          res.locals.wrongPassword = true // (counts as a failed sign-in: app.ts)
          return res.status(403).json({ error: t().auth.wrongCurrent })
        }
        if ((await em.count(Passkey, { personId: person.id, rpId: passkeys.rpId })) >= maxPasskeys)
          return res.status(409).json({ error: t().auth.passkeysTooMany(maxPasskeys), reason: 'too-many' })
        user = person
        Object.assign(flow, { userId: person.id, sessionId: session.sessionId, begun: Date.now() })
      } else if (intent === 'reset') {
        const checked = await resetPerson(em, body.token)
        if (!checked.ok) return linkRefused(res, checked.problem)
        user = checked.person
        Object.assign(flow, { userId: user.id, token: body.token })
      } else {
        // invite, setup: the new account's names (a password is not asked), checked before anything else.
        if (intent === 'setup' && (await adminCanSignIn(em, settings))) return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
        const { username, displayName, problem } = accountFields(body, { password: false })
        if (problem) return res.status(400).json({ error: problem })
        const checked = intent === 'invite' ? await checkInvite(em, body.token) : await checkLink(em, 'setup', body.token)
        if (!checked.ok) return linkRefused(res, checked.problem)
        const id = 'personId' in checked ? checked.personId : randomUUID() // (an invite's person: a new id, theirs from now on)
        if (await usernameTaken(em, username, intent === 'setup' ? id : undefined)) return res.status(400).json({ error: t().auth.usernameTaken })
        user = { id, username, displayName }
        Object.assign(flow, { userId: id, token: body.token, username, displayName })
      }
      const theirs = intent === 'invite' ? [] : await em.find(Passkey, { personId: user.id, rpId: passkeys.rpId })
      options = await generateRegistrationOptions({
        rpName: 'Pumpernickel',
        rpID: passkeys.rpId,
        userName: user.username,
        userDisplayName: user.displayName,
        userID: userHandleOf(user.id),
        attestationType: 'none',
        // A discoverable credential (signing in without a username), with user verification; any authenticator: the
        // device's own or a security key.
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: theirs.map((row) => ({ id: row.credentialId, transports: transportsOf(row) })),
        supportedAlgorithmIDs: algorithms,
        timeout: passkeyFlowMs,
      })
    }
    const full: Flow = { ...flow, challenge: (options as { challenge: string }).challenge, expires: Date.now() + passkeyFlowMs }
    res.append('Set-Cookie', cookieHeader(req, sealed(await instanceKey(em, 'passkey_flow_key'), 'passkey', full), passkeyFlowMs / 1000))
    res.json({ options })
  })

  // { response, name? }: the browser's answer to the flow's options (see the top).
  app.post(`${flowPath}/finish`, ...(options.addressLimits ?? []), async (req, res) => {
    const passkeys = settings.passkeys
    if (settings.mode !== 'accounts' || !passkeys) return passkeysOff(settings, res)
    const em = requestEm()
    const now = Date.now()
    res.append('Set-Cookie', cookieHeader(req, '', 0)) // the flow is over, whatever comes of it
    for (const [challenge, until] of used) if (until <= now) used.delete(challenge)
    const flow = opened<Flow>(await instanceKey(em, 'passkey_flow_key'), 'passkey', parseCookies(req.get('Cookie')).get(passkeyCookie), now)
    if (!flow || used.has(flow.challenge)) {
      log('Passkey: an answer came without its flow (no cookie, a changed or ended one, or one used before): refused.')
      return res.status(400).json({ error: t().auth.passkeyFlow, reason: 'flow' })
    }
    used.set(flow.challenge, flow.expires)
    if (flow.intent === 'add') res.locals.onlyWrongPassword = true // (a signed-in person's: no failed sign-in, app.ts)
    const body = (req.body ?? {}) as { response?: unknown; name?: unknown }
    const response = body.response
    if (!response || typeof response !== 'object' || typeof (response as { id?: unknown }).id !== 'string')
      return res.status(400).json({ error: t().auth.passkeyFailed, reason: 'failed' })
    const at = new Date(now).toISOString()
    if (flow.intent === 'signin') return finishSignIn(req, res, em, passkeys, flow, response as AuthenticationResponseJSON, at)

    // Adding a passkey: the person and the session that began it, still the device's active ones.
    const { session } = authOf(req)
    if (flow.intent === 'add' && (!session || session.userId !== flow.userId || session.sessionId !== flow.sessionId))
      return res.status(401).json({ error: t().auth.passkeySignedOut, reason: 'signed-out' })
    if (flow.intent === 'add' && notTheirPage(req, flow.userId!)) return res.status(401).json({ error: t().auth.otherPerson, reason: 'person' })
    if (flow.intent === 'add' && switchedInSince(session!, flow.begun ?? 0)) return res.status(403).json({ error: t().auth.reauth, reason: 'reauth' })
    let info: NonNullable<VerifiedRegistrationResponse['registrationInfo']>
    try {
      const verified = await verifyRegistrationResponse({
        response: response as RegistrationResponseJSON,
        expectedChallenge: flow.challenge,
        expectedOrigin: passkeys.origin,
        expectedRPID: passkeys.rpId,
        requireUserVerification: true,
        supportedAlgorithmIDs: algorithms,
      })
      if (!verified.verified) throw new Error('not verified')
      info = verified.registrationInfo
    } catch (error) {
      log(`Passkey: a new passkey was refused (${flow.intent}): ${refusalOf(error)}.`)
      return res.status(400).json({ error: t().auth.passkeyFailed, reason: 'failed' })
    }
    const name = nameOf(body.name)
    const taken = () => res.status(409).json({ error: t().auth.passkeyTaken, reason: 'taken' })

    if (flow.intent === 'add') {
      const userId = flow.userId!
      let row
      try {
        row = await em.transactional(async (tx) => {
          if ((await tx.count(Passkey, { personId: userId, rpId: passkeys.rpId })) >= maxPasskeys) return undefined
          const made = newRow(info, userId, passkeys.rpId, name, at)
          await tx.insert(Passkey, made)
          return made
        })
      } catch (error) {
        if (error instanceof UniqueConstraintViolationException) return taken()
        throw error
      }
      if (!row) return res.status(409).json({ error: t().auth.passkeysTooMany(maxPasskeys), reason: 'too-many' })
      const { username } = await em.findOneOrFail(User, { id: userId })
      log(`Passkey: "${username}" added a passkey.`)
      // (Removable as the list says: another way in besides it, e.g. while passkeys at an old address count for nothing.)
      return res.status(201).json(listed(row as PasskeyRow, (await waysIn(em, settings, userId)) > 1))
    }

    // invite, setup, reset: the link used and the passkey stored together, or neither.
    const row = newRow(info, flow.userId!, passkeys.rpId, name, at)
    type Done =
      { ok: true; personId: string; username: string; role?: string } | { ok: false; problem: 'unknown' | 'used' | 'expired' | 'closed' | 'taken' | 'username' }
    let done: Done
    try {
      done = await em.transactional(async (tx): Promise<Done> => {
        const userId = flow.userId!
        if (flow.intent === 'invite') {
          const usedInvite = await useInvite(tx, flow.token)
          if (!usedInvite.ok) return usedInvite
          await createUser(tx, { id: userId, username: flow.username!, displayName: flow.displayName!, role: usedInvite.role })
          await tx.nativeUpdate(Invite, { tokenHash: hashToken(flow.token!) }, { personId: userId }) // who it made
          await tx.insert(Passkey, row)
          await startUser(userEmIn(tx, userId))
          return { ok: true, personId: userId, username: flow.username!, role: usedInvite.role }
        }
        if (flow.intent === 'setup') {
          if (await adminCanSignIn(tx, settings)) return { ok: false, problem: 'closed' }
          const usedLink = await useLink(tx, 'setup', flow.token)
          if (!usedLink.ok) return usedLink
          if (usedLink.personId !== userId) return { ok: false, problem: 'unknown' } // (a new setup link: a restart)
          await tx.nativeUpdate(User, { id: userId }, { username: flow.username!, displayName: flow.displayName! })
          await tx.insert(Passkey, row)
          return { ok: true, personId: userId, username: flow.username! }
        }
        const usedLink = await useLink(tx, 'reset', flow.token)
        if (!usedLink.ok) return usedLink
        const person = await tx.findOne(User, { id: usedLink.personId, disabledAt: null })
        if (!person || person.id !== userId) return { ok: false, problem: 'unknown' }
        await tx.insert(Passkey, row)
        await endEverySession(tx, userId)
        return { ok: true, personId: userId, username: person.username }
      })
    } catch (error) {
      if (!(error instanceof UniqueConstraintViolationException)) throw error
      // Taken meanwhile: the username (the transaction undone, the link not spent), else the passkey.
      const username = flow.intent !== 'reset' && (await usernameTaken(em.fork(), flow.username!, flow.intent === 'setup' ? flow.userId : undefined))
      done = { ok: false, problem: username ? 'username' : 'taken' }
    }
    if (!done.ok) {
      if (done.problem === 'closed') return res.status(404).json({ error: t().auth.setupClosed, reason: 'closed' })
      if (done.problem === 'username') return res.status(400).json({ error: t().auth.usernameTaken })
      if (done.problem === 'taken') return taken()
      return linkRefused(res, done.problem)
    }
    await signIn(em, req, res, done.personId, 'passkey', settings, { passkeyId: row.id })
    if (flow.intent === 'invite') log(`Invite used: "${done.username}" joined as ${done.role === 'admin' ? 'an admin' : 'a member'}, with a passkey.`)
    else if (flow.intent === 'setup') log(`Setup: the admin "${done.username}" was set up with a passkey; the setup is closed.`)
    else log(`Reset link used: "${done.username}" added a passkey.`)
    res.json(await me(em, done.personId, settings))
  })

  /** signin's finish: the passkey (by its id, for this RP ID), its person, its signature; then signed in. */
  async function finishSignIn(
    req: Request,
    res: Response,
    em: EntityManager,
    passkeys: PasskeySettings,
    flow: Flow,
    response: AuthenticationResponseJSON,
    at: string,
  ) {
    const refused = () => res.status(401).json({ error: t().auth.passkeyFailed, reason: 'failed' })
    const row = await em.findOne(Passkey, { credentialId: response.id, rpId: passkeys.rpId })
    if (!row) return res.status(401).json({ error: t().auth.passkeyUnknown, reason: 'unknown' })
    // The user handle (where the authenticator sends it) is the passkey's person's: a passkey never signs in another.
    const handle = response.response?.userHandle
    if (handle !== undefined && handle !== null) {
      const sent = typeof handle === 'string' && isoBase64URL.isBase64URL(handle) ? Buffer.from(handle, 'base64url').toString('utf8') : undefined
      if (sent !== row.personId) {
        log("Passkey: a sign-in was refused: its user handle is not the passkey's person's.")
        return refused()
      }
    }
    let verified
    try {
      // The counter is compared below, once the signature checked out (the library compares it first: a forged answer
      // with a low counter would look like a cloned passkey).
      verified = await verifyAuthenticationResponse({
        response,
        expectedChallenge: flow.challenge,
        expectedOrigin: passkeys.origin,
        expectedRPID: passkeys.rpId,
        credential: { id: row.credentialId, publicKey: isoBase64URL.toBuffer(row.publicKey), counter: 0, transports: transportsOf(row) },
        requireUserVerification: true,
      })
    } catch (error) {
      const { username } = await em.findOneOrFail(User, { id: row.personId })
      log(`Passkey: a sign-in of "${username}" was refused: ${refusalOf(error)}.`)
      return refused()
    }
    if (!verified.verified) {
      log('Passkey: a sign-in was refused: the signature is wrong.')
      return refused()
    }
    const user = await em.findOneOrFail(User, { id: row.personId })
    // Signed by the passkey, but its counter didn't go up (either is above 0; synced passkeys keep 0): two copies of it.
    const { newCounter } = verified.authenticationInfo
    if ((newCounter > 0 || row.counter > 0) && newCounter <= row.counter) {
      log(`Passkey: a sign-in of "${user.username}" was refused: the passkey's counter did not go up (a cloned passkey, maybe).`)
      return refused()
    }
    // Disabled or deleted: said only after the passkey checked out (as a password sign-in does).
    if (user.disabledAt) {
      const reason = user.deleteAfter ? 'deleted' : 'disabled'
      return res.status(403).json({ error: t().auth[reason], reason })
    }
    const { credentialBackedUp, credentialDeviceType } = verified.authenticationInfo
    // Only from the counter checked (two answers at once with the same counter: one of them).
    const changed = await em.nativeUpdate(
      Passkey,
      { id: row.id, counter: row.counter },
      { counter: newCounter, backedUp: credentialBackedUp, deviceType: credentialDeviceType, lastUsedAt: at },
    )
    if (!changed) return refused()
    await signIn(em, req, res, user.id, 'passkey', settings, { passkeyId: row.id })
    res.json(await me(em, user.id, settings))
  }
}

/**
 * The signed-in person's passkeys (after requirePerson): GET /api/auth/passkeys (for this RP ID, with whether each can
 * be removed), PUT /api/auth/passkeys/:id { name }, DELETE /api/auth/passkeys/:id (not their last way in: 409).
 */
export function registerPasskeyRoutes(app: Express, options: SignInOptions) {
  const { settings, log } = options

  /** The person's passkey :id names (for this RP ID), or a 404 answered (undefined); with passkeys off, that answered. */
  async function theirs(req: Request, res: Response, em: EntityManager) {
    const passkeys = settings.passkeys
    if (settings.mode !== 'accounts' || !passkeys) return void passkeysOff(settings, res)
    const id = String(req.params.id).toLowerCase()
    const row = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
      ? await em.findOne(Passkey, { id, personId: userOf(em), rpId: passkeys.rpId })
      : null
    if (!row) return void res.status(404).json({ error: t().auth.noSuchPasskey })
    return row
  }

  app.get(flowPath, async (_req, res) => {
    const passkeys = settings.passkeys
    if (settings.mode !== 'accounts' || !passkeys) return passkeysOff(settings, res)
    const em = requestEm()
    const rows = await em.find(Passkey, { personId: userOf(em), rpId: passkeys.rpId }, { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    const removable = (await waysIn(em, settings, userOf(em))) > 1
    res.json(rows.map((row) => listed(row, removable)))
  })

  // { name }: the passkey's name (1 to 60 characters, trimmed).
  app.put(`${flowPath}/:id`, async (req, res) => {
    const em = requestEm()
    const row = await theirs(req, res, em)
    if (!row) return
    const value = (req.body as { name?: unknown } | undefined)?.name
    const name = typeof value === 'string' ? value.trim() : ''
    if (name.length < 1 || name.length > passkeyNameLength) return res.status(400).json({ error: t().auth.passkeyName(passkeyNameLength) })
    await em.nativeUpdate(Passkey, { id: row.id }, { name })
    res.json(listed({ ...row, name }, (await waysIn(em, settings, row.personId)) > 1))
  })

  app.delete(`${flowPath}/:id`, async (req, res) => {
    const em = requestEm()
    const row = await theirs(req, res, em)
    if (!row) return
    try {
      await changeAccounts(em, settings, async (tx) => {
        await tx.nativeDelete(Passkey, { id: row.id })
        if ((await waysIn(tx, settings, row.personId)) < 1) throw new LastWayIn()
        // The sessions signed in with it end (a lost phone's), but the one removing it.
        const current = authOf(req).session?.sessionId
        await tx.nativeDelete(Session, { personId: row.personId, passkeyId: row.id, ...(current && { id: { $ne: current } }) })
      })
    } catch (error) {
      if (error instanceof LastWayIn) return res.status(409).json({ error: t().auth.lastWayIn, reason: 'lastWayIn' })
      if (error instanceof LastAdmin) return res.status(409).json({ error: t().people.lastAdmin, reason: 'lastAdmin' })
      throw error
    }
    const { username } = await em.findOneOrFail(User, { id: row.personId })
    log(`Passkey: "${username}" removed a passkey.`)
    res.status(204).end()
  })
}
