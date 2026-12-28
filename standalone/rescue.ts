// The way out when the app can't open its database (WayOut.tsx): the file as it is, read by the page itself,
// without SQLite, which may be what fails; and a worker that opens the files without the app, for a restore.
import { callsTo, type Port } from './calls.ts'
import { CannotStart } from './open.ts'
import { backupsOver } from './page-backups.ts'
import { lockName } from './tabs.ts'
import { databaseFile, poolFolder } from './wasm-sqlite.ts'

type Folder = { getDirectoryHandle: (name: string) => Promise<Folder>; values: () => AsyncIterable<{ kind: string; getFile: () => Promise<Blob> }> }

/** What SQLite's pool of files puts before the content of each: 4096 bytes, its name in the pool first, ended by a 0. */
const headerSize = 4096
const nameSize = 512

/**
 * The database as the browser's files hold it, and its journal when a change was under way (SQLite finishes such a file
 * only with it); undefined when there is none. Nothing is written.
 */
export async function savedDatabase(root = navigator.storage.getDirectory() as Promise<unknown>) {
  const found = new Map<string, Blob>()
  let folder: Folder
  try {
    folder = await (await ((await root) as Folder).getDirectoryHandle(poolFolder)).getDirectoryHandle('.opaque')
  } catch (error) {
    if ((error as Error).name === 'NotFoundError') return undefined
    throw error
  }
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file') continue
    const file = await entry.getFile()
    const name = new TextDecoder().decode(await file.slice(0, nameSize).arrayBuffer()).split('\0')[0]
    if (name && file.size > headerSize) found.set(name, file.slice(headerSize))
  }
  const database = found.get(databaseFile)
  return database && { database, journal: found.get(`${databaseFile}-journal`) }
}

/**
 * The backups on the files of an app that can't start: only look and restore work (serve.ts serveRescue). It takes the
 * lock of the tab that has the database, until this page goes: throws CannotStart held when another one has it, as the
 * app may well run there.
 */
export async function rescueBackups(locks: Pick<LockManager, 'request'> | undefined = navigator.locks) {
  const free = await new Promise<boolean>((resolve, reject) => {
    if (!locks) return resolve(true) // (tabs.ts goes without, too)
    locks
      .request(lockName, { ifAvailable: true }, (lock) => {
        resolve(!!lock)
        return lock ? new Promise(() => {}) : undefined
      })
      .catch(reject)
  })
  if (!free) throw new CannotStart('held')
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'rescue' })
  const calls = callsTo(worker as unknown as Port)
  worker.onerror = (event) => calls.stop(new Error(event.message || 'The worker could not be loaded.'))
  return backupsOver(calls.call)
}
