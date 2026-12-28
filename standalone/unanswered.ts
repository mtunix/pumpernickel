// The changes on their way to the worker, kept where a closing page can still write (localStorage, at once). A server
// goes on with a request when its page is closed; the worker goes with its page, and what was typed last with it. So
// each change is noted before it is sent and struck out once answered. What a page left behind is sent by the next one
// that starts, first thing, or by the tab that takes the database over from it (tabs.ts). It has its Idempotency-Key,
// so one that was run after all is not run again.
//
// A note has its tab's name, and every tab holds a Web Lock of that name for as long as it is there: so a tab leaves
// alone what another one has under way.
import { storage } from '../client/common/person.ts'
import { names } from './names.ts'
import type { ApiAnswer, ApiRequest } from './router.ts'

type Ask = (request: ApiRequest) => Promise<ApiAnswer>

const prefix = 'unanswered:'
const lockPrefix = `${names}tab:`

type Options = {
  /** This tab's name. */
  tab?: string
  /** The browser's; without locks every note is taken for a closed page's (the keys keep that harmless). */
  locks?: Pick<LockManager, 'request' | 'query'>
}

/** ask, with every change noted while it is on its way; sendLeft sends those of the pages that are gone. */
export function keepingUnanswered(ask: Ask, { tab = crypto.randomUUID(), locks = globalThis.navigator?.locks }: Options = {}) {
  let count = 0
  const sending = new Set<string>()
  locks?.request(lockPrefix + tab, () => new Promise(() => {})).catch(() => {}) // (until the page is gone)

  async function send(note: string, request: ApiRequest) {
    sending.add(note)
    try {
      return await ask(request)
    } finally {
      // Answered, or failed with the page told: either way not a matter for the next start.
      storage.set(note, null)
      sending.delete(note)
    }
  }

  async function sendLeft() {
    const { held = [] } = (await locks?.query().catch(() => undefined)) ?? {}
    const there = new Set(held.map(({ name }) => name))
    const left = storage.keys().filter((key) => key.startsWith(prefix) && !sending.has(key) && !there.has(lockPrefix + key.split(':')[3]))
    for (const note of left.sort()) {
      let request: ApiRequest
      try {
        request = JSON.parse(storage.get(note)!) as ApiRequest
      } catch {
        storage.set(note, null) // (not one of ours)
        continue
      }
      void send(note, request).catch((error) => console.error('A change from before could not be saved:', error))
    }
  }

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
      return send(note, request)
    },
  }
}
