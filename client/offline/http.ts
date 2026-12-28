// The one place that sends requests to the API (by fetch(), or whatever transport is set): JSON in and out, errors of
// the server as HttpError.
import { getLocale, getT } from '../i18n/index.ts'
import { activePerson, sameActivePerson } from '../common/person.ts'

/**
 * The locale the app shows, as Accept-Language: the server writes its messages in it when the language setting is
 * 'auto' (server/settings/request-locale.ts). Also for what sends no JSON (callApi: uploads).
 */
export const languageHeaders = () => ({ 'Accept-Language': getLocale() })

/**
 * Whose data a request is for, as X-Pumpernickel-Person: the server answers 401 when someone else is the device's
 * active person by now (signed in in another tab), and the service worker keeps the answer in that person's cache
 * (sw.js). None with nobody signed in. personId: whose (the offline queue sends its own person's); default the active.
 */
export function personHeaders(personId: string | null = activePerson()?.id ?? null): Record<string, string> {
  return personId ? { 'X-Pumpernickel-Person': personId } : {}
}

const unauthorized = new Set<() => void>()

/**
 * Hears every 401 of a request made for someone (with X-Pumpernickel-Person): their session ended, or someone else is
 * signed in on the device now. accounts/account.ts asks then who is (GET /api/me).
 */
export function onUnauthorized(listener: () => void) {
  unauthorized.add(listener)
  return () => void unauthorized.delete(listener)
}

/** The server answered, but not with success (the message is the server's `error`; reason: its `reason`, if any). */
export class HttpError extends Error {
  status: number
  reason?: string
  constructor(message: string, status: number, reason?: string) {
    super(message)
    this.status = status
    this.reason = reason
  }
}

/**
 * The server's rate limit answered 429: too many requests from this phone for now (server/platform/rate-limit.ts).
 * Temporary, like no connection: a queued change stays queued and is sent again after `retryAfter` seconds
 * (offline/queue.ts), a read shows the saved data if there is any (common/api.ts). Other writes show the server's
 * message, as for a refusal.
 */
export class RateLimited extends HttpError {
  retryAfter: number
  constructor(message: string, retryAfter: number) {
    super(message, 429)
    this.name = 'RateLimited'
    this.retryAfter = retryAfter
  }
}

/**
 * Seconds until a 429 may be tried again: Retry-After (seconds or a date), else the reset of the RateLimit header
 * (`"general"; r=0; t=42`), else a minute.
 */
export function retryAfterOf(response: Response) {
  const header = response.headers.get('Retry-After')?.trim()
  if (header && /^\d+$/.test(header)) return Number(header)
  const date = header ? Date.parse(header) : NaN
  if (!Number.isNaN(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000))
  const reset = response.headers.get('RateLimit')?.match(/\bt=(\d+)/)
  return reset ? Number(reset[1]) : 60
}

/**
 * The proxy in front of the app (e.g. tailscale serve, Caddy) answered 502/503/504 without the server's JSON: the app
 * itself is not running (e.g. restarting during a deploy). That counts as no connection, not as a refusal.
 */
export class ServerUnreachable extends Error {
  constructor(status: number) {
    super(getT().offline.errors.unreachable(status))
    this.name = 'ServerUnreachable'
  }
}

/** A gateway error of the proxy rather than an answer of the app (which always sends JSON). */
const isGatewayError = (response: Response) => [502, 503, 504].includes(response.status) && !response.headers.get('Content-Type')?.includes('application/json')

/** No answer at all: no network, the server unreachable, or no answer in time. fetch() rejects with a TypeError then. */
export function isNetworkError(error: unknown) {
  return (
    error instanceof TypeError || error instanceof ServerUnreachable || ['AbortError', 'TimeoutError'].includes((error as { name?: string } | null)?.name ?? '') // a DOMException, not always an Error
  )
}

/** Writes give up after 15 s on a bad connection (and are queued; the Idempotency-Key makes a resend safe). */
const writeTimeout = 15_000
/**
 * Reads give up after 10 s (then the saved data is shown): with the server down but a VPN such as Tailscale up a request can hang for
 * minutes. The service worker answers saved API data after 6 s already; this covers the rest (e.g. the food search).
 */
const readTimeout = 10_000

/** Takes a request to the API to whoever answers it: fetch() to the server, or what the app without one sets. */
export type Transport = (url: string, init: RequestInit) => Promise<Response>

let transport: Transport = (url, init) => fetch(url, init)
let inOrder = false
let onDevice = false

/**
 * Sets who answers the API's requests, before the app starts (standalone/main.tsx: the worker in the browser). inOrder:
 * in the order they are made (keepsOrder). onDevice: on this device, so without a connection too (reachable).
 */
export function setTransport(next: Transport, options: { inOrder?: boolean; onDevice?: boolean } = {}) {
  transport = next
  inOrder = options.inOrder ?? false
  onDevice = options.onDevice ?? false
}

/**
 * A request to the API as it is, for what isn't JSON (the upload of a file); everything else goes through request and
 * send, which end here too.
 */
export const callApi: Transport = (url, init) => transport(url, init)

/** Whether requests are answered in the order they are made: a write then need not wait for the one before (queue.ts). */
export const keepsOrder = () => inOrder

/** Whether requests can get to who answers them, as far as the browser knows: it is online, or needn't be. */
export const reachable = () => onDevice || navigator.onLine !== false

/**
 * A request to the API and its answer, whatever its status; throws (isNetworkError) when the app gave none: no network,
 * not in time, or only the proxy answered. person as for send.
 */
export async function request(method: string, url: string, body?: unknown, idempotencyKey?: string, person?: string | null) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...languageHeaders(), ...personHeaders(person) }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  const response = await callApi(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    // A change goes on to the server when the page is closed right after it (a page may keep 64 KB on their way so).
    keepalive: method !== 'GET' && JSON.stringify(body ?? '').length < 16_000,
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(method === 'GET' ? readTimeout : writeTimeout) : undefined,
  })
  if (isGatewayError(response)) throw new ServerUnreachable(response.status)
  return response
}

/**
 * A request to the API; throws HttpError (RateLimited, ServerUnreachable) unless it succeeded. person: whose data it is
 * for (personHeaders; null: nobody's, e.g. GET /api/me and signing in), default the active person's.
 */
export async function send(method: string, url: string, body?: unknown, idempotencyKey?: string, person?: string | null) {
  const forPerson = personHeaders(person)
  const response = await request(method, url, body, idempotencyKey, person)
  if (!response.ok) {
    const { error, reason } = await response.json().catch(() => ({}))
    const message = refusedAsAnotherSite(response.status, error)
      ? getT().offline.errors.anotherSite
      : (error ?? getT().offline.errors.requestFailed(response.status))
    if (response.status === 429) throw new RateLimited(message, retryAfterOf(response))
    if (response.status === 401 && forPerson['X-Pumpernickel-Person']) for (const listener of unauthorized) listener()
    throw new HttpError(message, response.status, typeof reason === 'string' ? reason : undefined)
  }
  return response
}

/**
 * The server's refusal of a change as another site's (server/auth/csrf.ts, in English): the app's own requests are
 * never that, unless a proxy in front changes the address the server sees.
 */
const refusedAsAnotherSite = (status: number, error: unknown) =>
  status === 403 && typeof error === 'string' && (error.startsWith('A change needs Content-Type') || error.startsWith('This change comes from another site'))

export async function json<T>(response: Response): Promise<T> {
  return response.status === 204 ? (undefined as T) : response.json()
}

/**
 * The answer to a request for the active person's data. Refused when someone else uses the app by the time it is there
 * (the account switcher): it is the person's before, and must neither show nor be kept among the new person's.
 * savedCopy: the service worker's of an earlier answer (sw.js), without a connection.
 */
export async function answerTo<T>(method: string, url: string, body?: unknown): Promise<{ data: T; savedCopy: boolean }> {
  const stillTheirs = sameActivePerson()
  const response = await send(method, url, body)
  const data = await json<T>(response)
  if (!stillTheirs()) throw new Error(getT().offline.errors.otherPerson)
  return { data, savedCopy: response.headers.get('X-Served-From') === 'cache' }
}
