// The one place that calls fetch() for the API: JSON in and out, errors of the server as HttpError.
import { getLocale, getT } from '../i18n/index.ts'

/**
 * The locale the app shows, as Accept-Language: the server writes its messages in it when the language setting is
 * 'auto' (server/request-locale.ts). Also for the few fetch() calls of their own (uploads, the barcode lookup).
 */
export const languageHeaders = () => ({ 'Accept-Language': getLocale() })

/** The server answered, but not with success (the message is the server's `error`). */
export class HttpError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/**
 * The server's rate limit answered 429: too many requests from this phone for now (server/rate-limit.ts). Temporary,
 * like no connection: a queued change stays queued and is sent again after `retryAfter` seconds (offline/queue.ts),
 * a read shows the saved data if there is any (api.ts). Other writes show the server's message, as for a refusal.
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
export const isGatewayError = (response: Response) =>
  [502, 503, 504].includes(response.status) && !response.headers.get('Content-Type')?.includes('application/json')

/** No answer at all: no network, the server unreachable, or no answer in time. fetch() rejects with a TypeError then. */
export function isNetworkError(error: unknown) {
  return (
    error instanceof TypeError ||
    error instanceof ServerUnreachable ||
    ['AbortError', 'TimeoutError'].includes((error as { name?: string } | null)?.name ?? '') // a DOMException, not always an Error
  )
}

/** Writes give up after 15 s on a bad connection (and are queued; the Idempotency-Key makes a resend safe). */
const writeTimeout = 15_000
/**
 * Reads give up after 10 s (then the saved data is shown): with the server down but a VPN such as Tailscale up a request can hang for
 * minutes. The service worker answers saved API data after 6 s already; this covers the rest (e.g. the food search).
 */
const readTimeout = 10_000

export async function send(method: string, url: string, body?: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...languageHeaders() }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(method === 'GET' ? readTimeout : writeTimeout) : undefined,
  })
  if (!response.ok) {
    if (isGatewayError(response)) throw new ServerUnreachable(response.status)
    const { error } = await response.json().catch(() => ({}))
    const message = error ?? getT().offline.errors.requestFailed(response.status)
    if (response.status === 429) throw new RateLimited(message, retryAfterOf(response))
    throw new HttpError(message, response.status)
  }
  return response
}

export async function json<T>(response: Response): Promise<T> {
  return response.status === 204 ? (undefined as T) : response.json()
}
