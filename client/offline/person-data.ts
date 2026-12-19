// Whose data the page shows (common/person.ts keeps who): switching to a person, the move of what a device kept before
// there were people to its first admin, and deleting a person's data from the device when they sign out.
import { forgetSeen } from '../common/api.ts'
import { showStoredPreferences } from '../app/app-settings.ts'
import { forgetPersonal, legacyKeys, type Me, personalKey, setActivePerson, storage, takeLegacySettings } from '../common/person.ts'
import * as idb from './idb.ts'
import { resetLocalData } from './local-data.ts'
import { type QueuedWrite, resumeSync, unloadQueue } from './queue.ts'
import { setStatus } from './status.ts'

/** The service worker's cache of a person's API answers (sw.js), and the one of before there were people. */
export const apiCacheName = (personId: string) => `api-${personId}`
const legacyApiCache = 'api'

let showing: string | null | undefined // whose data this page has loaded (undefined: nobody's yet)
const shown = new Set<() => void>()

/** Hears whenever a person's data is shown (main.tsx: their foods and combos are loaded for offline use). */
export function onDataShown(listener: () => void) {
  shown.add(listener)
}

/**
 * Shows me's data from now on; null: nobody's. The same person again (e.g. signed in again after their session ended):
 * their Me is kept anew (the name may have changed) and their waiting changes are sent. Another person: what the page
 * holds of the one before is forgotten (it stays on the device, their queue waiting for them), and me's database,
 * preferences and queue are used. The oldest account (me.first) gets what the device kept before there were people
 * (moveLegacyData) first.
 */
export function showDataOf(me: Me | null) {
  const next = switching.then(() => switchTo(me)) // one after the other: a switch waits for the one before
  switching = next.catch(() => {})
  return next
}

let switching = Promise.resolve()

async function switchTo(me: Me | null) {
  if (!me && showing === null) return
  if (me && me.id === showing) {
    setActivePerson(me)
    resumeSync()
    return
  }
  await unloadQueue() // nothing of the one before is sent from now on (and the status bar's count is theirs no more)
  resetLocalData()
  forgetSeen()
  setStatus({ stale: false }) // (whether the last answer shown was a saved one: the one before's)
  setActivePerson(me)
  idb.setDatabasePerson(me?.id ?? null)
  showing = me?.id ?? null
  if (me?.first) await moveLegacyData(me)
  showStoredPreferences()
  if (!me) return
  resumeSync()
  for (const listener of shown) listener()
}

/** Whose data this page shows (null: nobody's; undefined: not decided yet). */
export const shownPerson = () => showing

/**
 * The device's data from before there were people, to me, the oldest account (the app had one person then, who got
 * every row when accounts came: server/platform/users.ts; the server says so, Me.first): the settings put aside
 * (common/person.ts), the offline database `training-offline` (the queue, the saved foods), the service worker's cache
 * `api`. Each is moved once (then it is gone); anyone else signing in first, an admin too, leaves them for that person.
 * A failure is tried again at the next sign-in or start.
 */
export async function moveLegacyData(me: Me) {
  for (const [key, value] of Object.entries(takeLegacySettings()))
    if ((legacyKeys as readonly string[]).includes(key) && typeof value === 'string' && storage.get(personalKey(me.id, key)) === null)
      storage.set(personalKey(me.id, key), value)
  try {
    await idb.moveDatabase(idb.legacyDatabaseName, idb.databaseName(me.id), { queue: notRefused })
  } catch (error) {
    console.warn('offline data: could not move the saved changes and foods of before', error)
  }
  try {
    if (typeof caches !== 'undefined' && (await caches.has(legacyApiCache))) {
      const from = await caches.open(legacyApiCache)
      const to = await caches.open(apiCacheName(me.id))
      for (const request of await from.keys()) {
        const response = await from.match(request)
        if (response && !(await to.match(request))) await to.put(request, response)
      }
      await caches.delete(legacyApiCache)
    }
  } catch (error) {
    console.warn('offline data: could not move the saved answers of before', error)
  }
}

/**
 * A waiting change of before, refused or not, waits to be sent again. The app of before knew no sign-in, and is still
 * the one running when the server has been updated (until the new version takes over): it sends its waiting changes to
 * a server that answers 401 "Please sign in." now, and keeps each as refused by that. So they are sent again as the
 * first account's, without anyone having to tap Retry; a real refusal comes back as one.
 */
function notRefused(record: unknown) {
  const { error: _refused, ...waiting } = record as QueuedWrite
  return waiting
}

/**
 * Deletes everything of the person on this device (signing out): their offline database (queue included), saved API
 * answers and own settings. When their data is shown, nobody's is from now on.
 */
export async function deleteDataOf(personId: string) {
  if (showing === personId) await showDataOf(null)
  await idb.deleteDatabase(idb.databaseName(personId))
  if (typeof caches !== 'undefined') await caches.delete(apiCacheName(personId)).catch(() => false)
  forgetPersonal(personId)
}

/**
 * The person's session ended elsewhere (a 401: signed out everywhere, a new password, the account disabled): their
 * saved API answers and saved foods go from the device, so whoever uses it next doesn't find them; their waiting
 * changes (and the temporary ids they use) stay, sent when they sign in again. Their own settings stay too.
 */
export async function forgetSavedOf(personId: string) {
  if (typeof caches !== 'undefined') await caches.delete(apiCacheName(personId)).catch(() => false)
  await idb.clearIn(personId, 'data').catch((error: unknown) => console.warn('offline data: could not delete the saved foods', error))
}

/** For tests: nobody's data loaded, as at a start. */
export function resetShown() {
  showing = undefined
}
