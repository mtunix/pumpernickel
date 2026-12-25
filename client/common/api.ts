import { getT } from '../i18n/index.ts'
import { isNetworkError, json, RateLimited, send } from '../offline/http.ts'
import { keepForOffline, offlineAnswer } from '../offline/local-data.ts'
import { pendingWrites, queueLoaded, realId, write } from '../offline/queue.ts'
import { setStatus } from '../offline/status.ts'
import { applyPending, isQueueable, needsBefore, type Method, type OverlayContext, type PendingWrite } from '../offline/writes.ts'
import { activePerson, keptOfPerson } from './person.ts'

// The raw answers of this session: the energy overlay reads the day's diary from here, and they are the last
// resort when there is no network and the service worker has no saved copy either.
const seen = new Map<string, unknown>()

keptOfPerson(() => seen.clear())

/** The answers given that are the phone's saved copy (isSavedCopy). */
const savedCopies = new WeakSet<object>()

/** Whether an answer of get is the phone's saved copy, which may be from before the last change the server took. */
export const isSavedCopy = (answer: unknown) => typeof answer === 'object' && answer !== null && savedCopies.has(answer)

const overlay: OverlayContext = { realId, seen: (url) => seen.get(url) }

/**
 * GET: from the server; without a network from the service worker's saved copy (it marks those with
 * X-Served-From: cache) or the offline food data. The same when the server's rate limit says "not now" (429): the
 * saved data if there is any, else its message. Queued writes are laid over the answer.
 */
async function get<T>(url: string): Promise<T> {
  let data: unknown
  let fromCache = false
  const asked = activePerson()?.id ?? null // whose answer it is (send's X-Pumpernickel-Person)
  try {
    const response = await send('GET', url)
    data = await response.json()
    // Someone else uses the app by now (the account switcher, accounts/account.ts): the answer is the person's before,
    // kept for neither the session nor offline use (it would land among the new person's), and the page that asked is
    // gone.
    if ((activePerson()?.id ?? null) !== asked) throw new Error(getT().offline.errors.otherPerson)
    fromCache = response.headers.get('X-Served-From') === 'cache'
    setStatus({ online: !fromCache, stale: fromCache })
    seen.set(url, data)
    if (!fromCache) keepForOffline(url, data)
  } catch (error) {
    const limited = error instanceof RateLimited // the server is there, so still online
    if (!limited && !isNetworkError(error)) throw error
    setStatus(limited ? { stale: true } : { online: false, stale: true })
    data = (await offlineAnswer(url)) ?? seen.get(url)
    fromCache = true
    if (data === undefined) throw limited ? error : new Error(getT().offline.errors.notLoaded)
  }
  await queueLoaded() // just after a reload the saved queue may not be read yet
  const writes = pendingWrites()
  if (!writes.length) return marked(data as T)
  // The energy overlay works out "eaten" from the day's diary as loaded: load it first if this session hasn't yet
  // (e.g. the app opened with changes waiting; Today loads both at once and the energy may answer first).
  for (const needed of needsBefore(url)) if (!seen.has(needed)) await get(needed).catch(() => {})
  return marked(applyPending(url, structuredClone(data), writes, overlay) as T)

  function marked(answer: T) {
    if (typeof answer !== 'object' || answer === null) return answer
    if (fromCache) savedCopies.add(answer)
    else savedCopies.delete(answer) // (kept in seen, and given again)
    return answer
  }
}

/** The answer of a url with one queueable change laid over it, as it shows until the server has it (a copy). */
export function withWrite<T>(url: string, data: T, change: PendingWrite): T {
  return applyPending(url, structuredClone(data), [change], overlay) as T
}

/**
 * The changes that need a connection. A queueable one (offline/writes.ts) is refused: it is sent as itself, with
 * api.send, so it is defined once (a programming error, found by any test that walks the page).
 */
function change<T>(method: Method, url: string, body?: unknown): Promise<T> {
  if (isQueueable(method, url)) throw new Error(`${method} ${url} is a queueable change: send it with api.send(writes.…)`)
  return sendNow<T>(method, url, body)
}

async function sendNow<T>(method: Method, url: string, body?: unknown): Promise<T> {
  try {
    return await json<T>(await send(method, url, body))
  } catch (error) {
    if (isNetworkError(error)) {
      setStatus({ online: false })
      throw new Error(getT().offline.errors.needsConnection, { cause: error })
    }
    throw error
  }
}

export const api = {
  get,
  /** Sends a queueable change (made by offline/writes.ts's builders) through the offline queue. */
  send: <A>(change: PendingWrite<A>) => write<A>(change.method, change.url, change.body, { optimistic: change.optimistic as A }),
  post: <T>(url: string, body: unknown) => change<T>('POST', url, body),
  put: <T>(url: string, body: unknown) => change<T>('PUT', url, body),
  delete: (url: string) => change<void>('DELETE', url),
}
