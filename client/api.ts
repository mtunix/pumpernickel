import { isNetworkError, json, send } from './offline/http.ts'
import { keepForOffline, offlineAnswer } from './offline/local-data.ts'
import { applyPending } from './offline/overlay.ts'
import { isQueueable, pendingWrites, queueLoaded, realId, write, type Method } from './offline/queue.ts'
import { setStatus } from './offline/status.ts'

// The raw answers of this session: the energy overlay reads the day's diary from here, and they are the last
// resort when there is no network and the service worker has no saved copy either.
const seen = new Map<string, unknown>()

/**
 * GET: from the server; without a network from the service worker's saved copy (it marks those with
 * X-Served-From: cache) or the offline food data. Queued writes are laid over the answer.
 */
async function get<T>(url: string): Promise<T> {
  let data: unknown
  try {
    const response = await send('GET', url)
    data = await response.json()
    const fromCache = response.headers.get('X-Served-From') === 'cache'
    setStatus({ online: !fromCache, stale: fromCache })
    seen.set(url, data)
    if (!fromCache) keepForOffline(url, data)
  } catch (error) {
    if (!isNetworkError(error)) throw error
    setStatus({ online: false, stale: true })
    data = (await offlineAnswer(url)) ?? seen.get(url)
    if (data === undefined) throw new Error("No connection, and this wasn't loaded before.")
  }
  await queueLoaded() // just after a reload the saved queue may not be read yet
  const writes = pendingWrites()
  if (!writes.length) return data as T
  // The energy overlay works out "eaten" from the day's diary as loaded: load it first if this session hasn't yet
  // (e.g. the app opened with changes waiting; Today loads both at once and the energy may answer first).
  const energyDate = url.match(/^\/api\/energy\/([\d-]+)$/)?.[1]
  if (energyDate && !seen.has(`/api/days/${energyDate}/diary`)) await get(`/api/days/${energyDate}/diary`).catch(() => {})
  return applyPending(url, structuredClone(data), writes, { realId, seen: (seenUrl) => seen.get(seenUrl) }) as T
}

/** What a write shows until it is sent, when it has to wait for a connection (see offline/queue.ts). */
export type WriteOptions<T> = { optimistic?: T }

/** The common writes go through the offline queue; the others need a connection. */
async function change<T>(method: Method, url: string, body?: unknown, options?: WriteOptions<T>): Promise<T> {
  if (isQueueable(method, url)) return write<T>(method, url, body, options)
  try {
    return await json<T>(await send(method, url, body))
  } catch (error) {
    if (isNetworkError(error)) {
      setStatus({ online: false })
      throw new Error("You're offline. This needs a connection.")
    }
    throw error
  }
}

export const api = {
  get,
  post: <T>(url: string, body: unknown, options?: WriteOptions<T>) => change<T>('POST', url, body, options),
  put: <T>(url: string, body: unknown, options?: WriteOptions<T>) => change<T>('PUT', url, body, options),
  delete: (url: string) => change<void>('DELETE', url),
}
