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
    throw new HttpError(error ?? getT().offline.errors.requestFailed(response.status), response.status)
  }
  return response
}

export async function json<T>(response: Response): Promise<T> {
  return response.status === 204 ? (undefined as T) : response.json()
}
