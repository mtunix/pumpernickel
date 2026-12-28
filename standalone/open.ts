// Getting at the database in the browser's own files, which can fail in ways that pass and ways that don't (tried in
// Chromium, Firefox and WebKit, 2026-12-28). Nothing here, nor in what uses it, deletes or replaces the database
// because it could not be opened: what failed today may open tomorrow.
//
// - A private window of Firefox or Safari has no such files, and says so only when asked: WebKit then never answers
//   SQLite's own opening. So the storage is asked for first, with a time limit (storageHere). (One of Chromium has them,
//   and deletes them when it is closed.)
// - The files are held for one worker at a time. After a reload the one before may hold them for a moment more, so
//   opening is tried again for a while (patiently), whatever the error: browsers name it differently.

/**
 * Why the app can't start here: notLoaded, a part of the app did not arrive (a connection that dropped at the first
 * visit), so nobody has looked at the database yet; noStorage, this window keeps no files (a private one of Firefox or
 * Safari, or a browser too old); held, the database is open elsewhere (another window that is not the app's: its tabs
 * share it, tabs.ts); newer, a newer version of the app has changed the database (database.ts); other, anything else.
 */
export type StartProblem = 'notLoaded' | 'noStorage' | 'held' | 'newer' | 'other'

export class CannotStart extends Error {
  readonly problem: StartProblem
  constructor(problem: StartProblem, cause?: unknown) {
    super((cause as Error | undefined)?.message || problem, { cause })
    this.name = 'CannotStart'
    this.problem = problem
  }
}

/** part, a part of the app on its way; when it doesn't arrive, CannotStart notLoaded. */
export const notLoaded = <T>(part: Promise<T>): Promise<T> =>
  part.catch((error) => {
    throw new CannotStart('notLoaded', error)
  })

/** What a worker's error event says: a plain one, without a message, is of a worker whose file did not arrive. */
export const workerError = ({ message }: { message?: string }) =>
  message ? new Error(message) : new CannotStart('notLoaded', new Error('The worker could not be loaded.'))

/** What the check needs of the browser. */
type Storage = { getDirectory?: () => Promise<unknown> }

/** Throws CannotStart noStorage unless the browser gives this window files of its own, within limitMs. */
export async function storageHere(
  storage: Storage | undefined = globalThis.navigator?.storage,
  { limitMs = 3000, handles = (globalThis as { FileSystemFileHandle?: { prototype: object } }).FileSystemFileHandle?.prototype } = {},
) {
  if (!storage?.getDirectory || !handles || !('createSyncAccessHandle' in handles))
    throw new CannotStart('noStorage', new Error('The browser has no files for a worker (OPFS).'))
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The browser's files did not answer in ${limitMs} ms.`)), limitMs)
  })
  try {
    await Promise.race([storage.getDirectory(), late])
  } catch (error) {
    throw new CannotStart('noStorage', error)
  } finally {
    clearTimeout(timer)
  }
}

/** The bytes the browser still lets the app write, if it says. */
export async function roomLeft() {
  const { quota, usage } = await navigator.storage.estimate()
  return quota === undefined ? undefined : quota - (usage ?? 0)
}

/** The names browsers give the error for a file another worker holds (Chromium and Firefox; WebKit). */
const heldNames = ['NoModificationAllowedError', 'InvalidStateError']

/** open, tried again every everyMs for forMs after its first failure; then CannotStart, with the last error's reason. */
export async function patiently<T>(open: () => Promise<T>, { everyMs = 50, forMs = 8000 } = {}): Promise<T> {
  const until = Date.now() + forMs
  for (;;) {
    try {
      return await open()
    } catch (error) {
      if (Date.now() >= until) throw new CannotStart(heldNames.includes((error as Error)?.name) ? 'held' : 'other', error)
      await new Promise((resolve) => setTimeout(resolve, everyMs))
    }
  }
}
