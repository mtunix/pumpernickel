// Who is signed in on this device, as the server says (GET /api/me), and so what the page shows (Root.tsx): the app
// with that person's data (offline/person-data.ts), or, with nobody, the sign-in page. A start shows the person of the
// last start at once (also offline) and asks the server meanwhile. Any 401 of a request made for the person (their
// session ended, or someone else signed in on the device in another tab) asks again: nobody → the sign-in page, with
// everything of theirs kept on the device (their waiting changes are sent when they sign in again, and only then);
// someone else → that person's data.
import { useSyncExternalStore } from 'react'
import { getT } from './i18n/index.ts'
import { HttpError, isNetworkError, json, onUnauthorized, send } from './offline/http.ts'
import { deleteDataOf, showDataOf } from './offline/person-data.ts'
import { flush, pendingWrites } from './offline/queue.ts'
import { activePerson, setActivePerson, type Me } from './person.ts'
import { passkeys } from './signin/webauthn.ts'
import { deviceOf } from './user-agent.ts'

export type { Me }

export type Account =
  /** Nobody known on this device yet: asking the server. */
  | { status: 'starting' }
  | { status: 'signedIn'; me: Me }
  /**
   * Nobody signed in, or the server can't be asked and nobody was signed in at the last start. previous: who was until
   * the server said nobody is (their session ended), for the sign-in page. refused: the server's words when the person
   * is refused (AUTH=header: the proxy names an account that is disabled or deleted).
   */
  | { status: 'signedOut'; previous?: Me; refused?: string }

/**
 * What the sign-in page offers (GET /api/auth/config): the mode, the ways in that work now, whether the admin's setup
 * is pending, the OIDC provider if there is one (its name, and whether it can be reached now), and with passkeys on the
 * one page address they work at.
 */
export type AuthConfig = {
  auth: Me['auth']
  methods: string[]
  setupPending: boolean
  oidc?: { name: string; available: boolean }
  passkeys?: { origin: string }
}

/**
 * Where passkeys can be used, by config: 'here' (on, this browser has them, and this page is at their address),
 * 'elsewhere' (on, but only at config.passkeys.origin: this page is at another), or undefined (off, or this browser
 * can't).
 */
export function passkeysHere(config: AuthConfig | null | undefined): 'here' | 'elsewhere' | undefined {
  if (!config?.methods.includes('passkey') || !config.passkeys || !passkeys.supported()) return undefined
  return window.location.origin === config.passkeys.origin ? 'here' : 'elsewhere'
}

let account: Account = { status: 'starting' }
const changed = new Set<() => void>()

function set(next: Account) {
  account = next
  for (const onChange of changed) onChange()
}

export const getAccount = () => account

function subscribe(onChange: () => void) {
  changed.add(onChange)
  return () => changed.delete(onChange)
}

/** The account; the component renders again when it changes. */
export const useAccount = () => useSyncExternalStore(subscribe, getAccount)

/** The person signed in now, or undefined. */
export const useMe = () => {
  const now = useAccount()
  return now.status === 'signedIn' ? now.me : undefined
}

/** Shows me's data and the app. */
async function show(me: Me) {
  await showDataOf(me)
  set({ status: 'signedIn', me })
}

let checking: Promise<void> | undefined
let signIns = 0 // signed in on this page so far: an answer of GET /api/me asked before the last is out of date

/**
 * Asks the server who is signed in (GET /api/me, as nobody in particular) and shows it; nobody: the sign-in page, the
 * data of the one before kept on the device. Without an answer the page stays as it is (the person of the last start,
 * offline). One question at a time (a 401 often comes for several requests at once).
 */
export function checkMe() {
  checking ??= (async () => {
    const asked = signIns
    try {
      const me = await json<Me>(await send('GET', '/api/me', undefined, undefined, null))
      if (asked === signIns) await show(me)
    } catch (error) {
      if (asked !== signIns) return // (e.g. a sign-in link's page signed someone in meanwhile)
      // 401: nobody; 403 disabled/deleted: the proxy (AUTH=header) names someone refused.
      const refused = error instanceof HttpError && error.status === 403 && (error.reason === 'disabled' || error.reason === 'deleted')
      if (error instanceof HttpError && (error.status === 401 || refused)) {
        const previous = account.status === 'signedIn' ? account.me : account.status === 'signedOut' ? account.previous : undefined
        await showDataOf(null)
        set({ status: 'signedOut', previous, ...(refused && { refused: error.message }) })
      } else if (account.status === 'starting') set({ status: 'signedOut' })
    }
  })().finally(() => (checking = undefined))
  return checking
}

let stopListening: (() => void) | undefined

/** At start (main.tsx): the person of the last start at once, then the server's answer; again after any 401. */
export async function startAccount() {
  stopListening ??= onUnauthorized(() => void checkMe())
  const stored = activePerson()
  if (stored) await show(stored)
  await checkMe()
}

/** A request of the sign-in pages: as nobody in particular; no connection in the person's words. */
export async function ask<T>(method: string, url: string, body?: unknown): Promise<T> {
  try {
    return await json<T>(await send(method, url, body, undefined, null))
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().account.offline)
    throw error
  }
}

/** What the sign-in page offers; undefined without a connection. */
export async function authConfig(): Promise<AuthConfig | undefined> {
  try {
    return await ask<AuthConfig>('GET', '/api/auth/config')
  } catch {
    return undefined
  }
}

/** Leaving the app for another site (the OIDC provider's page); tests replace it. */
export const away = { to: (url: string) => window.location.assign(url) }

/**
 * Begins signing in with the OIDC provider (POST /api/auth/oidc/start), for intent: signing in (back to this page
 * afterwards), an invite's or the setup link's token, or linking the signed-in person's login; then opens the
 * provider's page. The provider sends the browser back to the server, which opens the app's page (with ?oidc=… when
 * something went wrong: oidcResult). Throws the server's refusal (a used invite, the provider not reachable).
 */
export async function startOidc(intent: 'signin' | 'invite' | 'setup' | 'link', token?: string, password?: string) {
  const here = new URL(window.location.href)
  here.searchParams.delete('oidc')
  const returnTo = intent === 'signin' ? here.pathname + here.search : undefined
  const { url } = await ask<{ url: string }>('POST', '/api/auth/oidc/start', { intent, token, returnTo, ...(password && { password }) })
  away.to(url)
}

/**
 * A passkey's ceremony (server/auth/passkeys.ts): the server's options for intent (with body's fields), the browser's
 * dialog (signin: use a passkey; else: make one), and the server's answer to it. Throws the server's refusal, or the
 * browser's (signin/webauthn.ts ceremonyEnd says which is a cancel).
 */
async function passkeyCeremony<T>(intent: 'signin' | 'add' | 'invite' | 'setup' | 'reset', body: object = {}, name?: string): Promise<T> {
  const { options } = await ask<{ options: never }>('POST', '/api/auth/passkeys/start', { intent, ...body })
  const response = intent === 'signin' ? await passkeys.get(options) : await passkeys.create(options)
  return ask<T>('POST', '/api/auth/passkeys/finish', { response, ...(name && { name }) })
}

/** The name a new passkey gets unless the person gives one: this browser ("Firefox on Android"). */
export function passkeyName() {
  const { browser, system } = deviceOf(navigator.userAgent)
  return getT().account.devices.name(browser, system) || getT().account.passkeys.defaultName
}

/** Signs in with a passkey (the browser offers the ones it has for this site) and shows that person's data. */
export async function signInWithPasskey() {
  await signedIn(await passkeyCeremony<Me>('signin'))
}

/** An invite's account made with a passkey instead of a password (the fields: username, display name). */
export async function signUpWithPasskey(token: string, fields: { username: string; displayName: string }) {
  await signedIn(await passkeyCeremony<Me>('invite', { token, ...fields }, passkeyName()))
}

/** The admin's setup link completed with a passkey instead of a password. */
export async function setUpWithPasskey(token: string, fields: { username: string; displayName: string }) {
  await signedIn(await passkeyCeremony<Me>('setup', { token, ...fields }, passkeyName()))
}

/** A reset link completed with a new passkey instead of a new password (signed out everywhere else, signed in here). */
export async function resetWithPasskey(token: string) {
  await signedIn(await passkeyCeremony<Me>('reset', { token }, passkeyName()))
}

/** A passkey as More → Account lists it (GET /api/auth/passkeys). */
export type PasskeyRow = { id: string; name: string; createdAt: string; lastUsedAt: string | null; backedUp: boolean; removable: boolean }

/**
 * Adds a passkey to the signed-in person (named name, else this browser): needs a sign-in within 15 minutes, or
 * password where a password is a way in for them (the server says 403 reason 'reauth' otherwise: sign in again).
 */
export async function addPasskey(password?: string, name = passkeyName()) {
  return passkeyCeremony<PasskeyRow>('add', password ? { password } : {}, name)
}

/** Signs in with a password (POST /api/auth/login) and shows that person's data. Throws the server's refusal. */
export async function signIn(username: string, password: string) {
  await signedIn(await ask<Me>('POST', '/api/auth/login', { username, password }))
}

/** Shows the person the server just signed in (signing in, the setup and sign-in links). */
export function signedIn(me: Me) {
  signIns++
  return show(me)
}

/**
 * Before signing out: sends what is waiting, if it can; answers how many of the person's changes are still not sent
 * (no connection, or refused): signing out deletes them.
 */
export async function changesNotSent() {
  await flush().catch(() => {})
  return pendingWrites().length
}

/**
 * Signs the person out (POST /api/auth/logout), then deletes their data on this device (their offline database, queue
 * included, saved answers and own settings; changesNotSent says what would be lost): the sign-in page then, nobody
 * signed in. Without a connection it throws, and nothing is deleted.
 */
export async function signOut() {
  if (account.status !== 'signedIn') return
  const { me } = account
  try {
    await send('POST', '/api/auth/logout', undefined, undefined, null)
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().account.signOut.offline)
    throw error
  }
  await forget(me)
}

/** Nobody signed in here any more: me's data on this device deleted, the sign-in page. */
async function forget(me: Me) {
  signIns++ // an answer of GET /api/me asked before is out of date
  await deleteDataOf(me.id)
  set({ status: 'signedOut' })
}

/**
 * Deletes the person's own account (POST /api/me/delete with their password; the server ends every session of theirs,
 * this one too), then their data on this device, as signing out does: the sign-in page. Throws the server's refusal
 * (a wrong password, the last admin), and nothing is deleted then.
 */
export async function deleteAccount(password: string) {
  if (account.status !== 'signedIn') return
  const { me } = account
  try {
    await json(await send('POST', '/api/me/delete', { password }, undefined, me.id))
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().offline.errors.needsConnection)
    throw error
  }
  await forget(me)
}

/** The person's account as the server answered a change of it (their name): shown at once, kept for the next start. */
export function meChanged(me: Me) {
  if (account.status !== 'signedIn' || account.me.id !== me.id) return
  setActivePerson(me)
  set({ status: 'signedIn', me })
}

/** For tests: as before a start. */
export function resetAccount() {
  account = { status: 'starting' }
  stopListening?.()
  stopListening = undefined
}
