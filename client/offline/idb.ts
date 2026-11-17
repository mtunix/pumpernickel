// A few promise helpers around IndexedDB (no library). One database with three stores:
// queue (writes waiting to be sent, in order), ids (temporary id → real id) and data (foods etc. for offline use).

const name = 'training-offline'
export type StoreName = 'queue' | 'ids' | 'data'

let opening: Promise<IDBDatabase> | undefined
const openTimeout = 3000

function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
      db.createObjectStore('ids', { keyPath: 'temp' })
      db.createObjectStore('data', { keyPath: 'key' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    // Some browsers never answer (private mode, a stuck upgrade): give up, so the app works online without it.
    setTimeout(() => reject(new Error('IndexedDB did not open')), openTimeout)
  })
  return opening
}

function done<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function store(storeName: StoreName, mode: IDBTransactionMode) {
  return (await open()).transaction(storeName, mode).objectStore(storeName)
}

export async function getAll<T>(storeName: StoreName): Promise<T[]> {
  return done((await store(storeName, 'readonly')).getAll()) as Promise<T[]>
}

export async function get<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
  return done((await store(storeName, 'readonly')).get(key)) as Promise<T | undefined>
}

/** Stores a record; answers its key (the new seq for the queue). */
export async function put(storeName: StoreName, value: unknown): Promise<IDBValidKey> {
  return done((await store(storeName, 'readwrite')).put(value))
}

export async function remove(storeName: StoreName, key: IDBValidKey) {
  await done((await store(storeName, 'readwrite')).delete(key))
}

export async function clear(storeName: StoreName) {
  await done((await store(storeName, 'readwrite')).clear())
}

/** For tests: forget the open connection and delete the database. */
export async function deleteDatabase() {
  if (opening) (await opening.catch(() => undefined))?.close()
  opening = undefined
  await done(indexedDB.deleteDatabase(name))
}
