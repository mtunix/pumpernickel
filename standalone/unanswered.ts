// The changes on their way to the worker, kept where a closing page can still write (localStorage, at once). A server
// goes on with a request when its page is closed; the worker goes with its page, and what was typed last with it. So
// each change is noted before it is sent and struck out once answered. What a page left behind is sent by the next one
// that starts, first thing, or by the tab that has the database (main.tsx: when it takes it over, and once a minute). It
// has its Idempotency-Key, so one that was run after all is not run again.
//
// Nobody waits for the answer to such a change any more, so it ends in one of three ways: made; refused, and the person
// is told (tell); or failed (no room left on the device), and then it stays for the next try. It never goes over
// something newer: it is tried again before every new change, and given up, with word to the person, as soon as a later
// one is made.
//
// A note has its tab's name, and every tab holds a Web Lock of that name for as long as it is there: so a tab leaves
// alone what another one has under way.
import { storage } from '../client/common/person.ts'
import { names } from './names.ts'
import type { ApiAnswer, ApiRequest } from './router.ts'

type Ask = (request: ApiRequest) => Promise<ApiAnswer>

const prefix = 'unanswered:'
const lockPrefix = `${names}tab:`
const tabOf = (note: string) => note.split(':')[3]
const isNote = (key: string) => key.startsWith(prefix)

function requestIn(note: string) {
  try {
    return JSON.parse(storage.get(note)!) as ApiRequest
  } catch {
    return undefined // not one of ours
  }
}

/** The Idempotency-Keys of all changes that may still be sent, any tab's: they must not be forgotten (app.ts forgetKeys). */
export const keysInNotes = () =>
  storage
    .keys()
    .filter(isNote)
    .flatMap((note) => Object.entries(requestIn(note)?.headers ?? {}).flatMap(([name, value]) => (name.toLowerCase() === 'idempotency-key' ? [value] : [])))

type Options = {
  /** This tab's name. */
  tab?: string
  /** The browser's; without locks every note is taken for a closed page's (the keys keep that harmless). */
  locks?: Pick<LockManager, 'request' | 'query'>
  /** Hears of a change from before that was not made and never will be; why: the app's words, if it was refused. */
  tell?: (request: ApiRequest, why?: string) => void
}

/** The app's answer in what matters here: made; running, in the worker for a tab that is gone; failed, may work later; or refused. */
function outcomeOf({ status, body }: ApiAnswer, method: string) {
  const { error = '', reason } = ((): { error?: string; reason?: string } => {
    try {
      return JSON.parse(body ?? '{}') ?? {}
    } catch {
      return {}
    }
  })()
  if (status < 400) return { made: true }
  if (status === 401) return {} // (the data of before a restore: meant to go)
  if (status === 404 && method === 'DELETE') return {} // (gone already)
  if (status === 409 && reason === 'running') return { running: true }
  return status >= 500 ? { failed: error } : { refused: error }
}

/** ask, with every change noted while it is on its way; sendLeft sends those of the pages that are gone. */
export function keepingUnanswered(ask: Ask, { tab = crypto.randomUUID(), locks = globalThis.navigator?.locks, tell = () => {} }: Options = {}) {
  let count = 0
  /** This tab's changes on their way. */
  const sending = new Set<string>()
  /** What failed when it was last tried. */
  const failed = new Set<string>()
  locks?.request(lockPrefix + tab, () => new Promise(() => {})).catch(() => {}) // (until the page is gone)

  /** A change was made: what failed before it (before: a note) is not tried any more, as it would go over it. */
  function giveUp(before = '~') {
    for (const older of [...failed].sort()) {
      if (older > before) continue
      const request = requestIn(older)
      failed.delete(older)
      storage.set(older, null)
      if (request) tell(request)
    }
  }

  const notHere = () =>
    storage
      .keys()
      .filter((key) => isNote(key) && !sending.has(key))
      .sort()

  async function sendAll() {
    if (!notHere().length) return
    const { held = [] } = (await locks?.query().catch(() => undefined)) ?? {}
    const there = new Set(held.map(({ name }) => name))
    for (const note of notHere()) {
      if (there.has(lockPrefix + tabOf(note))) continue
      const request = requestIn(note)
      if (!request) {
        storage.set(note, null)
        continue
      }
      const {
        made,
        running,
        failed: why,
        refused,
      } = await ask(request).then(
        (answer) => outcomeOf(answer, request.method),
        (error: Error) => ({ made: false, running: false, failed: error.message, refused: undefined }),
      )
      if (running) continue
      if (why !== undefined) {
        console.error('A change from before could not be saved for now:', why)
        failed.add(note)
        continue
      }
      failed.delete(note)
      storage.set(note, null)
      if (made) giveUp(note)
      if (refused !== undefined) tell(request, refused)
    }
  }

  let under: Promise<void> | undefined
  /** Sends what pages that are gone left, in its order; done once each is answered. One at a time. */
  const sendLeft = () => (under ??= sendAll().finally(() => (under = undefined)))

  // What was left goes first, also before anything is read: the page shows it then.
  const first = sendLeft()
  return {
    sendLeft,
    ask: async (request: ApiRequest) => {
      if (request.method === 'GET') return first.then(() => ask(request))
      // (In the order sent: the time, then a count within the same moment.)
      const note = `${prefix}${Date.now()}:${String(count++).padStart(9, '0')}:${tab}`
      storage.set(note, JSON.stringify(request))
      sending.add(note)
      await first
      if (notHere().length) await sendLeft()
      try {
        const answer = await ask(request)
        if (answer.status < 400) giveUp()
        return answer
      } finally {
        // Answered, or failed with the page told: either way not a matter for the next start.
        storage.set(note, null)
        sending.delete(note)
      }
    },
  }
}
