// Whose data the app shows on this device. Several people can use one browser (each signs in; the account switcher
// switches between them: accounts/Switcher.tsx), so what is a person's is kept under their id, and the device itself
// keeps only a little:
// - localStorage `person`: the person the app is for now (their `Me`, so a start without a connection shows them
//   again); none while nobody is signed in;
// - localStorage `person:<id>:<key>`: a person's own (units, language, theme, the check-in closed: getPersonal);
// - localStorage `language`, `theme`: the last chosen on this device, for the sign-in page (nobody is known there yet);
//   `appVersion`: the server's version last seen (settings/AboutPage.tsx); `storage`, `legacy-settings`: the settings
//   of before there were people, put aside for the first admin (putLegacyAside);
// - IndexedDB `pumpernickel-offline-<id>`: a person's offline queue and saved foods (offline/idb.ts);
// - the service worker's cache `api-<id>`: a person's saved API answers (sw.js, by the X-Pumpernickel-Person header).
// The app without a server has its own name in front of each (own-names.ts).
// offline/person-data.ts switches between people and deletes a person's data on signing out.

import { ownName } from './own-names.ts'

/** The signed-in person, as GET /api/me (and signing in) answers. */
export type Me = {
  id: string
  username: string
  displayName: string
  role: 'admin' | 'member'
  /** The oldest account: what the device kept before there were accounts is theirs (person-data.ts moveLegacyData). */
  first?: boolean
  /** How people sign in here: on the app's own page (accounts), by the proxy in front (header), or not at all (none). */
  auth: 'accounts' | 'none' | 'header'
  /** The ways in the server offers (accounts): 'password', 'oidc', 'passkey'. */
  methods: string[]
  /** They have a password, and it is a way in now (so the server asks for it to delete the account or add a passkey). */
  hasPassword: boolean
  /** They set a PIN for switching to them on a shared device (AUTH=accounts). */
  hasPin: boolean
}

const activeKey = 'person'

/**
 * localStorage, or nothing when the browser blocks it (then what would be kept lasts for this page only). Every key goes
 * through here and gets the build's name in front (own-names.ts): the keys said here and answered by keys() are without it.
 */
export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(ownName(key))
    } catch {
      return null
    }
  },
  set(key: string, value: string | null) {
    try {
      if (value === null) localStorage.removeItem(ownName(key))
      else localStorage.setItem(ownName(key), value)
    } catch {
      // storage blocked
    }
  },
  /** The app's own keys. */
  keys(): string[] {
    try {
      const own = ownName('')
      return Object.keys(localStorage).flatMap((key) => (key.startsWith(own) ? [key.slice(own.length)] : []))
    } catch {
      return []
    }
  },
}

const isMe = (value: unknown): value is Me =>
  typeof value === 'object' && value !== null && typeof (value as Me).id === 'string' && typeof (value as Me).username === 'string'

function storedActive(): Me | null {
  try {
    const value: unknown = JSON.parse(storage.get(activeKey) ?? 'null')
    return isMe(value) ? value : null
  } catch {
    return null
  }
}

/**
 * The settings kept on a device before there were people (`units`, `language`, `theme`, `check-in-dismissed`, unprefixed),
 * put aside once, at the first start of this version, as `legacy-settings`: they are the first admin's who signs in
 * here (the app had one person then: offline/person-data.ts, moveLegacyData). `language` and `theme` stay the device's
 * as well. Done before anything reads or writes them, so a person who signs in first doesn't change what is put aside.
 */
export const legacyKeys = ['units', 'language', 'theme', 'check-in-dismissed'] as const
const versionKey = 'storage'

/** (Run once below, at load; exported for tests.) */
export function putLegacyAside() {
  if (storage.get(versionKey) === 'per-person') return
  const kept = Object.fromEntries(legacyKeys.flatMap((key) => (storage.get(key) === null ? [] : [[key, storage.get(key)]])))
  if (Object.keys(kept).length) storage.set('legacy-settings', JSON.stringify(kept))
  storage.set('units', null)
  storage.set('check-in-dismissed', null)
  storage.set(versionKey, 'per-person')
}

/** The settings put aside (putLegacyAside), once: they are gone after this. */
export function takeLegacySettings(): Partial<Record<(typeof legacyKeys)[number], string>> {
  const value = storage.get('legacy-settings')
  storage.set('legacy-settings', null)
  try {
    const parsed: unknown = JSON.parse(value ?? '{}')
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, string>) : {}
  } catch {
    return {}
  }
}

putLegacyAside()
let active = storedActive()

/** The person the app is for now (also after a start without a connection), or null. */
export const activePerson = () => active

/** Remembers who the app is for now: the function answers whether it still is (for what is answered later). */
export function sameActivePerson() {
  const id = active?.id
  return () => active?.id === id
}

/** Whom the app is for from now on (kept for the next start); null: nobody. person-data.ts's showDataOf calls it. */
export function setActivePerson(me: Me | null) {
  active = me
  storage.set(activeKey, me && JSON.stringify(me))
}

const kept = new Set<() => void>()

/**
 * For a module that keeps something of the person shown in memory (their answers, their foods): registers forget, which
 * drops it. Run whenever someone else is shown, or nobody (forgetKept), so nothing of one person reaches the next; the
 * tests' reset runs it too. Answers how to take it back.
 */
export function keptOfPerson(forget: () => void) {
  kept.add(forget)
  return () => void kept.delete(forget)
}

/** Forgets what the modules keep in memory of the person shown (offline/person-data.ts, before the next is active). */
export function forgetKept() {
  for (const forget of kept) forget()
}

/** The service worker's cache of a person's API answers (sw.js). */
export const apiCacheName = (personId: string) => ownName(`api-${personId}`)

/** The localStorage key of a person's own `key`. */
export const personalKey = (personId: string, key: string) => `person:${personId}:${key}`

/** The active person's own `key`; null when it isn't set, or nobody is signed in. */
export const getPersonal = (key: string) => (active ? storage.get(personalKey(active.id, key)) : null)

/** Keeps the active person's own `key` (null: removes it); with nobody signed in, nothing is kept. */
export function setPersonal(key: string, value: string | null) {
  if (active) storage.set(personalKey(active.id, key), value)
}

/** Deletes everything the person keeps in localStorage (signing out). */
export function forgetPersonal(personId: string) {
  const prefix = personalKey(personId, '')
  for (const key of storage.keys()) if (key.startsWith(prefix)) storage.set(key, null)
}
