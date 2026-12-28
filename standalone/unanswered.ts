// The changes on their way to the worker, kept where a closing page can still write (localStorage, at once). A server
// goes on with a request when its page is closed; the worker goes with its page, and what was typed last with it. So
// each change is noted before it is sent and struck out once answered; what the page before left is sent first thing
// at the next start. It has its Idempotency-Key, so one that was run after all is not run again.
import { storage } from '../client/common/person.ts'
import type { ApiAnswer, ApiRequest } from './router.ts'

type Ask = (request: ApiRequest) => Promise<ApiAnswer>

const prefix = 'unanswered:'
let count = 0

/** ask, with every change noted while it is on its way; those left from before are sent at once, in their order. */
export function keepingUnanswered(ask: Ask): Ask {
  async function askNoted(note: string, request: ApiRequest) {
    try {
      return await ask(request)
    } finally {
      // Answered, or refused with an error the page is told: either way not a matter for the next start.
      storage.set(note, null)
    }
  }

  const left = storage.keys().filter((key) => key.startsWith(prefix))
  for (const note of left.sort()) {
    try {
      // (Struck out only when answered: with no answer, the database held by another tab, it waits for the next start.)
      ask(JSON.parse(storage.get(note)!) as ApiRequest).then(
        () => storage.set(note, null),
        (error) => console.error('A change from before could not be saved yet:', error),
      )
    } catch {
      storage.set(note, null) // (not one of ours)
    }
  }

  return (request) => {
    if (request.method === 'GET') return ask(request)
    // (In the order sent: the time, then a count within the same moment.)
    const note = `${prefix}${Date.now()}:${String(count++).padStart(9, '0')}`
    storage.set(note, JSON.stringify(request))
    return askNoted(note, request)
  }
}
