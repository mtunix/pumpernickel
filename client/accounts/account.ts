// Who is signed in on this device, as the server says (GET /api/me), and so what the page shows (app/Root.tsx): the app
// with that person's data (offline/person-data.ts), or, with nobody, the sign-in page. A start shows the person of the
// last start at once (also offline) and asks the server meanwhile. Any 401 of a request made for the person (their
// session ended, or someone else signed in on the device in another tab) asks again: nobody → the sign-in page, their
// saved answers and foods deleted from the device and their waiting changes kept (sent when they sign in again, and
// only then); someone else → that person's data.
// Several people can be signed in on one device (the account switcher: Switcher.tsx; server/auth/switch.ts): the server
// keeps which one is active; switching, locking (nobody active: the chooser) and signing someone else out are requests
// to it. Each change of who is signed in here is said to the app's other tabs (BroadcastChannel pumpernickel-account,
// a bare { type: 'changed' }: no id, no data), which ask the server again (checkMe) and follow.
import { useSyncExternalStore } from 'react'
import { getT } from '../i18n/index.ts'
import { HttpError, isNetworkError, json, onUnauthorized, send } from '../offline/http.ts'
import { waitingIn } from '../offline/idb.ts'
import { deleteDataOf, forgetSavedOf, showDataOf } from '../offline/person-data.ts'
import { accountChannel, personChanged } from './tell-tabs.ts'
import { flush, pendingWrites } from '../offline/queue.ts'
import { activePerson, setActivePerson, type Me } from '../common/person.ts'
import { navigate } from '../app/router.ts'
import { standalone } from '../common/standalone.ts'
import { passkeys } from './signin/webauthn.ts'
import { deviceOf } from '../common/user-agent.ts'

export type { Me }

export type Account =
  /** Nobody known on this device yet: asking the server. */
  | { status: 'starting' }
  /** adding: the sign-in page is shown to sign another person in next to me (Cancel: back to me). */
  | { status: 'signedIn'; me: Me; adding?: boolean }
  /**
   * Nobody signed in, or the server can't be asked and nobody was signed in at the last start. previous: who was until
   * the server said nobody is (their session ended), for the sign-in page. refused: the server's words when the person
   * is refused (AUTH=header: the proxy names an account that is disabled or deleted). adding: the switcher's "Add
   * person" by someone with a PIN: locked first, the sign-in page shown (its way back: the people to pick from).
   */
  | { status: 'signedOut'; previous?: Me; refused?: string; adding?: boolean }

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
  // (Still adding a person next to me, if that is what the page shows: the server answered me again, nothing more.)
  const adding = account.status === 'signedIn' && account.adding && account.me.id === me.id
  set({ status: 'signedIn', me, ...(adding && { adding }) })
}

/** Today, in place of the page open now: after a switch no address of the person before stays (app/router.ts). */
const home = () => navigate({ tab: 'today' }, { replace: true })

/** The app's other tabs: told when who is signed in here changes; they ask the server (checkMe). */
let channel: BroadcastChannel | undefined

/** Tells the app's other tabs that who is signed in on this device changed: nothing else (no id, no data). */
function announce() {
  channel?.postMessage(personChanged)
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
      if (asked !== signIns) return
      const before = account.status === 'signedIn' ? account.me.id : undefined
      await show(me)
      if (before && before !== me.id) home() // switched in another tab: none of the page of the one before stays
    } catch (error) {
      if (asked !== signIns) return // (e.g. a sign-in link's page signed someone in meanwhile)
      // 401: nobody; 403 disabled/deleted: the proxy (AUTH=header) names someone refused.
      const refused = error instanceof HttpError && error.status === 403 && (error.reason === 'disabled' || error.reason === 'deleted')
      if (error instanceof HttpError && (error.status === 401 || refused)) {
        const previous = account.status === 'signedIn' ? account.me : account.status === 'signedOut' ? account.previous : undefined
        await showDataOf(null)
        if (previous) await forgetSavedOf(previous.id) // (their waiting changes stay: person-data.ts)
        set({ status: 'signedOut', previous, ...(refused && { refused: error.message }) })
      } else if (account.status === 'starting') {
        if (standalone) console.error('The app could not start:', error)
        set({ status: 'signedOut' })
      }
    }
  })().finally(() => (checking = undefined))
  return checking
}

let stopListening: (() => void) | undefined

/** At start (main.tsx): the person of the last start at once, then the server's answer; again after any 401. */
export async function startAccount() {
  stopListening ??= onUnauthorized(() => void checkMe())
  if (!channel && typeof BroadcastChannel === 'function') {
    channel = new BroadcastChannel(accountChannel)
    channel.onmessage = (event: MessageEvent) => {
      if ((event.data as { type?: unknown } | null)?.type === personChanged.type) void checkMe()
    }
    ;(channel as { unref?: () => void }).unref?.() // (Node, in the tests: doesn't keep the process running)
  }
  const stored = activePerson()
  if (stored) await show(stored)
  await checkMe()
}

/**
 * A request of the sign-in pages: as nobody in particular (person: as that person, for adding a way into their account:
 * the server refuses it when someone else uses the app by now); no connection in the person's words.
 */
export async function ask<T>(method: string, url: string, body?: unknown, person: string | null = null): Promise<T> {
  try {
    return await json<T>(await send(method, url, body, undefined, person))
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().account.offline, { cause: error })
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
 * afterwards), an invite's or the setup link's token, linking the signed-in person's login, or the signed-in person
 * signing in again (reauth: the provider asks them anew; back to this page); then opens the
 * provider's page. The provider sends the browser back to the server, which opens the app's page (with ?oidc=… when
 * something went wrong: oidcResult). Throws the server's refusal (a used invite, the provider not reachable).
 */
export async function startOidc(intent: 'signin' | 'invite' | 'setup' | 'link' | 'reauth', token?: string, password?: string) {
  const here = new URL(window.location.href)
  here.searchParams.delete('oidc')
  const returnTo = intent === 'signin' || intent === 'reauth' ? here.pathname + here.search : undefined
  // (Linking, signing in again: as the person whose page it is, never for someone who uses the app by now.)
  const person = intent === 'link' || intent === 'reauth' ? (activePerson()?.id ?? null) : null
  const { url } = await ask<{ url: string }>('POST', '/api/auth/oidc/start', { intent, token, returnTo, ...(password && { password }) }, person)
  away.to(url)
}

/**
 * A passkey's ceremony (server/auth/passkeys.ts): the server's options for intent (with body's fields), the browser's
 * dialog (signin: use a passkey; else: make one), and the server's answer to it. Throws the server's refusal, or the
 * browser's (accounts/signin/webauthn.ts ceremonyEnd says which is a cancel).
 */
async function passkeyCeremony<T>(intent: 'signin' | 'add' | 'invite' | 'setup' | 'reset', body: object = {}, name?: string): Promise<T> {
  // (Adding: as the person whose page it is, never to someone who uses the app by now.)
  const person = intent === 'add' ? (activePerson()?.id ?? null) : null
  const { options } = await ask<{ options: never }>('POST', '/api/auth/passkeys/start', { intent, ...body }, person)
  const response = intent === 'signin' ? await passkeys.get(options) : await passkeys.create(options)
  return ask<T>('POST', '/api/auth/passkeys/finish', { response, ...(name && { name }) }, person)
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

/**
 * Shows the person the server just signed in (signing in, the setup and sign-in links). Signed in while adding a person
 * (the switcher's "Add person"): the new person's app opens at Today.
 */
export async function signedIn(me: Me) {
  signIns++
  const adding = account.status === 'signedIn' && account.adding
  await show(me)
  if (adding) home()
  announce()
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
    // (Named: a page of someone who used the app before a switch in another tab signs out that person, not the one
    // using it now.)
    await send('POST', '/api/auth/logout', { userId: me.id }, undefined, null)
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().account.signOut.offline, { cause: error })
    throw error
  }
  await forget(me)
}

/** Nobody signed in here any more: me's data on this device deleted, the sign-in page (or the chooser). */
async function forget(me: Me) {
  signIns++ // an answer of GET /api/me asked before is out of date
  await deleteDataOf(me.id)
  set({ status: 'signedOut' })
  announce()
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
    if (isNetworkError(error)) throw new Error(getT().offline.errors.needsConnection, { cause: error })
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

// ---- the account switcher (Switcher.tsx, with the chooser SignedOutPage; server/auth/switch.ts) ---------------------

/** A person signed in on this device, as GET /api/auth/device answers: names only. */
export type DevicePerson = { id: string; username: string; displayName: string; hasPin: boolean; active: boolean }

/** The people signed in on this device (oldest sign-in first); undefined without an answer (no connection). */
export async function devicePeople(): Promise<DevicePerson[] | undefined> {
  try {
    return (await ask<{ people: DevicePerson[] }>('GET', '/api/auth/device')).people
  } catch {
    return undefined
  }
}

/** How many of personId's changes wait on this device to be sent (their offline queue; 0: none, or none kept). */
export const waitingChangesOf = (personId: string) => waitingIn(personId)

/** A request of the switcher: as nobody in particular; without a connection "Switching needs a connection". */
async function askSwitcher<T>(method: string, url: string, body?: unknown): Promise<T> {
  try {
    return await json<T>(await send(method, url, body, undefined, null))
  } catch (error) {
    if (isNetworkError(error)) throw new Error(getT().account.switcher.offline, { cause: error })
    throw error
  }
}

/**
 * Makes userId (signed in on this device) the active person (POST /api/auth/switch; pin: theirs, if they have one) and
 * shows their app at Today; the page holds nothing of the person before (offline/person-data.ts; Root's App key).
 * Throws the server's refusal: a wrong PIN (reason 'pin', triesLeft), the fifth (reason 'pin-locked': their session
 * here ended; their data on this device is deleted unless changes of theirs wait, which are sent when they sign in
 * here again), no longer signed in here ('signed-out'); or no connection.
 */
export async function switchTo(userId: string, pin?: string) {
  let me: Me
  try {
    me = await askSwitcher<Me>('POST', '/api/auth/switch', { userId, ...(pin !== undefined && { pin }) })
  } catch (error) {
    if (error instanceof HttpError && (error.reason === 'pin-locked' || error.reason === 'signed-out')) {
      if (!(await waitingIn(userId))) await deleteDataOf(userId)
      announce()
    }
    throw error
  }
  signIns++ // an answer of GET /api/me asked before is out of date
  await show(me)
  home()
  announce()
}

/** Nobody active on this device (POST /api/auth/switch with null): the chooser, where each one's PIN is asked again. */
export async function lock(adding = false) {
  await askSwitcher('POST', '/api/auth/switch', { userId: null })
  signIns++
  await showDataOf(null)
  set({ status: 'signedOut', ...(adding && { adding }) })
  home()
  announce()
}

/**
 * Signs out another person on this device (POST /api/auth/logout { userId }), then deletes their data here (their
 * waiting changes too: the switcher warns first). Needs a connection; nothing is deleted without one.
 */
export async function signOutOther(userId: string) {
  await askSwitcher('POST', '/api/auth/logout', { userId })
  await deleteDataOf(userId)
  announce()
}

/**
 * The switcher's "Add person": the sign-in page, the person signed in now staying signed in (Cancel: back to them).
 * Someone with a PIN is locked first (lock(): needs a connection), so the way back to them asks their PIN: handing the
 * device to someone to sign in leaves nobody's app open.
 */
export async function startAdding() {
  if (account.status !== 'signedIn') return
  if (account.me.hasPin) return lock(true)
  set({ ...account, adding: true })
}

/** Back from adding a person to the person signed in now. */
export function cancelAdding() {
  if (account.status === 'signedIn') set({ status: 'signedIn', me: account.me })
}

/**
 * The app without a server has other data now, a backup's, which is someone else's to it (standalone/backup.ts): shows
 * them. (The worker tells the other tabs, standalone/serve.ts; what the device kept of the person before goes:
 * standalone/forget-before.ts.)
 */
export async function personReplaced() {
  signIns++ // an answer of GET /api/me asked before is out of date
  await checking
  await checkMe()
}

/** For tests: as before a start. */
export function resetAccount() {
  account = { status: 'starting' }
  stopListening?.()
  stopListening = undefined
  channel?.close()
  channel = undefined
}
