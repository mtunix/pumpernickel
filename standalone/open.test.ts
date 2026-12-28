// Getting at the database (open.ts), with a browser that fails as real ones did; and what SQLite is asked for
// (wasm-sqlite.ts), as its default would delete the data after one failure.
import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm'
import { CannotStart, notLoaded, patiently, storageHere, workerError } from './open.ts'
import { loadSqlite, openInBrowser } from './wasm-sqlite.ts'

const handles = { createSyncAccessHandle() {} }
const named = (name: string, message = name) => Object.assign(new Error(message), { name })

test('storage that is there is taken', async () => {
  await expect(storageHere({ getDirectory: async () => ({}) }, { handles })).resolves.toBeUndefined()
})

test.each([
  ['a browser without files', undefined, handles],
  ['a browser too old for files in a worker', { getDirectory: async () => ({}) }, {}],
  ['a private window that refuses', { getDirectory: () => Promise.reject(named('SecurityError')) }, handles],
  ['a private window that never answers', { getDirectory: () => new Promise(() => {}) }, handles],
])('%s: no storage here', async (_name, storage, handles) => {
  await expect(storageHere(storage, { handles, limitMs: 10 })).rejects.toMatchObject({ name: 'CannotStart', problem: 'noStorage' })
})

test('opening is tried again, whatever the error is called, until it works', async () => {
  const open = vi.fn().mockRejectedValueOnce(named('InvalidStateError')).mockRejectedValueOnce(named('SomethingNew')).mockResolvedValue('open')
  expect(await patiently(open, { everyMs: 1 })).toBe('open')
  expect(open).toHaveBeenCalledTimes(3)
})

test.each([
  ['NoModificationAllowedError', 'held'],
  ['InvalidStateError', 'held'],
  ['QuotaExceededError', 'other'],
])('after its time a %s is said to be: %s', async (name, problem) => {
  const open = vi.fn(() => Promise.reject(named(name, 'the browser said so')))
  const failure = await patiently(open, { everyMs: 1, forMs: 10 }).catch((error: unknown) => error)
  expect(failure).toBeInstanceOf(CannotStart)
  expect(failure).toMatchObject({ problem, message: 'the browser said so' })
  expect(open.mock.calls.length).toBeGreaterThan(1)
})

test('SQLite keeps the files after a failed start, and tries again when asked again', async () => {
  const installOpfsSAHPoolVfs = vi.fn().mockRejectedValue(named('NoModificationAllowedError'))
  await expect(openInBrowser({ installOpfsSAHPoolVfs } as unknown as Sqlite3Static)).rejects.toThrow()
  expect(installOpfsSAHPoolVfs).toHaveBeenCalledWith(expect.objectContaining({ preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true }))
  expect(installOpfsSAHPoolVfs.mock.calls[0][0]).not.toHaveProperty('clearOnInit')
})

test('what did not arrive is not data that cannot be opened: the worker, its code, or SQLite', async () => {
  // (A worker that can't be fetched gets a plain event; an error in its code one with a message.)
  expect(workerError({ message: undefined })).toMatchObject({ problem: 'notLoaded' })
  expect(workerError({ message: 'x is not a function' })).not.toHaveProperty('problem')
  await expect(notLoaded(Promise.reject(new TypeError('Failed to fetch dynamically imported module')))).rejects.toMatchObject({ problem: 'notLoaded' })
  const refused = () => Promise.reject(new Error('Aborted(both async and sync fetching of the wasm failed)'))
  await expect(loadSqlite(refused)).rejects.toMatchObject({ problem: 'notLoaded', message: expect.stringMatching(/fetching of the wasm/) })
})
