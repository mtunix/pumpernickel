// The one place that calls fetch() for the API: JSON in and out, errors of the server as HttpError.

/** The server answered, but not with success (the message is the server's `error`). */
export class HttpError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** No answer at all: no network, the server unreachable, or no answer in time. fetch() rejects with a TypeError then. */
export function isNetworkError(error: unknown) {
  return error instanceof TypeError || (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError'))
}

/** Writes give up after 15 s on a bad connection (and are queued; the Idempotency-Key makes a resend safe). */
const writeTimeout = 15_000

export async function send(method: string, url: string, body?: unknown, idempotencyKey?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: method !== 'GET' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(writeTimeout) : undefined,
  })
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}))
    throw new HttpError(error ?? `Request failed (${response.status})`, response.status)
  }
  return response
}

export async function json<T>(response: Response): Promise<T> {
  return response.status === 204 ? (undefined as T) : response.json()
}
