// A few promise helpers around IndexedDB (no library). One database per person on the device
// (pumpernickel-offline-<user id>, common/person.ts), with three stores: queue (writes waiting to be sent, in order),
// ids (temporary id → real id) and data (foods etc. for offline use). With nobody signed in there is none: the helpers
// reject, and the queue and saved foods last for the page only.

/** The database of a person. */
export const databaseName = (personId: string) => `pumpernickel-offline-${personId}`
/** The one database of the app before there were people (moved to the first admin: person-data.ts). */
export const legacyDatabaseName = 'training-offline'
export type StoreName = 'queue' | 'ids' | 'data'
const storeNames: StoreName[] = ['queue', 'ids', 'data']

let person: string | null = null
let opening: Promise<IDBDatabase> | undefined
const openTimeout = 3000

/** The person whose database the helpers use from now on (person-data.ts); the one open before is closed. */
export function setDatabasePerson(personId: string | null) {
  if (personId === person) return
  void close()
  person = personId
}

/** Whose database the helpers use (null: nobody's). */
export const databasePerson = () => person

async function close() {
  const before = opening
  opening = undefined
  if (before) (await before.catch(() => undefined))?.close()
}

/** The browser didn't answer in time whether a database opens. */
class NoAnswer extends Error {}

/** late: gets what the browser answered after all once the wait was given up (no connection: it failed). */
function openNamed(name: string, { create = true, late = (db?: IDBDatabase) => db?.close() } = {}) {
  return new Promise<IDBDatabase | null>((resolve, reject) => {
    let gaveUp = false
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = (event) => {
      if (!create && event.oldVersion === 0) return request.transaction!.abort() // not there: don't make it
      const db = request.result
      db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
      db.createObjectStore('ids', { keyPath: 'temp' })
      db.createObjectStore('data', { keyPath: 'key' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        deleted.add(db) // elsewhere (signing out in another tab)
        db.close()
      }
      if (gaveUp) late(db)
      else resolve(db)
    }
    request.onerror = () => {
      if (gaveUp) late()
      else if (!create && request.error?.name === 'AbortError') resolve(null)
      else reject(request.error)
    }
    // Some browsers never answer (private mode, a stuck upgrade): give up, so the app works online without it.
    setTimeout(() => {
      gaveUp = true
      reject(new NoAnswer('IndexedDB did not open'))
    }, openTimeout)
  })
}

/**
 * The connection to the person's database. One that failed to open is tried again at the next use. Without any answer
 * from the browser it isn't, as each use would wait openTimeout again: they fail at once until the answer comes.
 */
function open() {
  if (!person) return Promise.reject(new Error('Nobody is signed in: no offline database'))
  if (opening) return opening
  const attempt = openNamed(databaseName(person), {
    late(db) {
      if (opening === attempt) opening = db && Promise.resolve(db)
      else db?.close() // another person's by now
    },
  }) as Promise<IDBDatabase>
  attempt.catch((error: unknown) => {
    if (opening === attempt && !(error instanceof NoAnswer)) opening = undefined
  })
  return (opening = attempt)
}

function done<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * Does one thing in a store of the person's database. A connection the browser itself has closed (iOS does with an app
 * in the background) is opened again, once; not one whose database was deleted: that would make it anew.
 */
async function inStore<T>(name: StoreName, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const [mine, connection] = [person, open()]
  const db = await connection
  try {
    return await done(work(db.transaction(name, mode).objectStore(name)))
  } catch (error) {
    if (!isClosed(error) || deleted.has(db) || person !== mine) throw error
    if (opening === connection) opening = undefined
    return await done(work((await open()).transaction(name, mode).objectStore(name)))
  }
}

/** The connections closed because their database was deleted. */
const deleted = new WeakSet<IDBDatabase>()

/** What a closed connection answers: InvalidStateError, or UnknownError for what was under way. */
const isClosed = (error: unknown) => ['InvalidStateError', 'UnknownError'].includes((error as DOMException | null)?.name ?? '')

export const getAll = <T>(name: StoreName) => inStore(name, 'readonly', (store) => store.getAll()) as Promise<T[]>

export const get = <T>(name: StoreName, key: IDBValidKey) => inStore(name, 'readonly', (store) => store.get(key)) as Promise<T | undefined>

/** Stores a record. */
export async function put(name: StoreName, value: unknown) {
  await inStore(name, 'readwrite', (store) => store.put(value))
}

export async function remove(name: StoreName, key: IDBValidKey) {
  await inStore(name, 'readwrite', (store) => store.delete(key))
}

export async function clear(name: StoreName) {
  await inStore(name, 'readwrite', (store) => store.clear())
}

/**
 * How many writes wait in personId's queue on this device (the account switcher's "N changes waiting"), without
 * opening their database for the app or making it: 0 when it isn't there (or can't be read).
 */
export async function waitingIn(personId: string) {
  try {
    const db = await openNamed(databaseName(personId), { create: false })
    if (!db) return 0
    try {
      return db.objectStoreNames.contains('queue') ? await done(db.transaction('queue', 'readonly').objectStore('queue').count()) : 0
    } finally {
      db.close()
    }
  } catch {
    return 0
  }
}

/**
 * Empties the store storeName of personId's database on this device, without opening it for the app or making it
 * (nothing when it isn't there).
 */
export async function clearIn(personId: string, storeName: StoreName) {
  const db = await openNamed(databaseName(personId), { create: false })
  if (!db) return
  try {
    if (db.objectStoreNames.contains(storeName)) await done(db.transaction(storeName, 'readwrite').objectStore(storeName).clear())
  } finally {
    db.close()
  }
}

/** Deletes a database (a person's, signing out; for tests the open one): the connection to it is closed first. */
export async function deleteDatabase(name = person && databaseName(person)) {
  if (!name) return
  if (person && name === databaseName(person)) await close()
  await done(indexedDB.deleteDatabase(name))
}

/**
 * Copies every record of the database `from` into the database `to` (made if need be), then deletes `from`. Nothing
 * happens when `from` isn't there. For the move of the app's one database to its first person (person-data.ts).
 * change: what becomes of a store's records on the way (else they are copied as they are).
 */
export async function moveDatabase(from: string, to: string, change: Partial<Record<StoreName, (record: unknown) => unknown>> = {}) {
  const source = await openNamed(from, { create: false })
  if (!source) return
  try {
    const records = new Map<StoreName, unknown[]>()
    for (const name of storeNames)
      if (source.objectStoreNames.contains(name)) records.set(name, await done(source.transaction(name, 'readonly').objectStore(name).getAll()))
    const target = (await openNamed(to))!
    try {
      // The queue is numbered (seq: the order of sending): changes waiting in `to` already (a move that failed before,
      // and changes made since) would be overwritten by moved ones of the same number. All of them, renumbered: the
      // moved ones first (they are older), then those of `to`.
      const waiting = await done(target.transaction('queue', 'readonly').objectStore('queue').getAll())
      const moved = (records.get('queue') ?? []).map((value) => change.queue?.(value) ?? value)
      const queue = [...moved, ...waiting].map((value, index) => ({ ...(value as object), seq: index + 1 }))
      const transaction = target.transaction(storeNames, 'readwrite')
      transaction.objectStore('queue').clear()
      for (const value of queue) transaction.objectStore('queue').put(value)
      for (const [name, values] of records) if (name !== 'queue') for (const value of values) transaction.objectStore(name).put(change[name]?.(value) ?? value)
      await new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve()
        transaction.onerror = () => reject(transaction.error)
        transaction.onabort = () => reject(transaction.error)
      })
    } finally {
      target.close()
    }
  } finally {
    source.close()
  }
  await done(indexedDB.deleteDatabase(from))
}
