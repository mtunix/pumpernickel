// The adapter's way to the server: its HTTP API, as any program with a token reaches it (docs/reference/accounts.md,
// "Accounts and sign-in", "API tokens"). JSON in and out; the token, when there is one, as `Authorization: Bearer`. A
// change says it is one (`X-Pumpernickel: 1`, the server's check of a change, also for a DELETE without a body). An
// answer that isn't 2xx throws an ApiError that carries the status and the server's own message ({ error }, in the
// person's language), so the tool shows it. The token is never part of a message. A redirect is not followed: fetch
// would turn a POST into a GET without its body (a write that reports success and wrote nothing) and leave the token
// out on another origin (a token that looks refused). It throws, naming where to. A server that hasn't answered (all of
// it) within 30 s throws too, rather than keep a tool call waiting.

/** A refusal of the server (status: its answer; detail: its message) or a server that wasn't reached (status 0). */
export class ApiError extends Error {
  status: number
  detail: string
  constructor(status: number, detail: string, message = `Pumpernickel answered ${status}: ${detail}`) {
    super(message)
    this.status = status
    this.detail = detail
  }
}

/** A query's values; one undefined is left out. */
export type Query = Record<string, string | number | undefined>

export type Api = {
  get(path: string, query?: Query): Promise<unknown>
  post(path: string, body: unknown): Promise<unknown>
  put(path: string, body: unknown): Promise<unknown>
  /** null for 204 No Content. */
  delete(path: string): Promise<unknown>
}

/** The server's message in an answer that isn't 2xx: its { error }, else the text (a proxy's page), shortened. */
function messageOf(text: string) {
  try {
    const { error } = JSON.parse(text) as { error?: unknown }
    if (typeof error === 'string' && error) return error
  } catch {
    // not JSON: the text itself
  }
  return text.trim().slice(0, 300)
}

/** How long a request may take, its answer read to the end. */
export const answerWithinMs = 30_000

/**
 * The error for a redirect (not followed): where to, and the PUMPERNICKEL_URL to set when the new address is the
 * same request under another base (a proxy's http → https, another host or port).
 */
function redirected(url: string, method: string, requested: string, response: Response) {
  const path = requested.slice(url.length)
  const location = response.headers.get('Location')
  const to = location ? new URL(location, requested).href : undefined
  const base = to?.endsWith(path) ? to.slice(0, -path.length) : undefined
  return new ApiError(
    response.status,
    to ? `a redirect to ${to}` : 'a redirect',
    `Pumpernickel at ${url} redirected ${method} ${path}${to ? ` to ${to}` : ''} (${response.status}), and the request was not sent there: ` +
      `set PUMPERNICKEL_URL to the address it redirects to${base ? ` (${base})` : ''}.`,
  )
}

/**
 * The API of the server at url (http or https, without a trailing slash): path is the route's, from /api/. token: a
 * personal API token, or none (a server with AUTH=none). fetch: the edge; timeout: the signal that ends a request
 * after ms (tests pass fakes).
 */
export function createApi({
  url,
  token,
  fetch = globalThis.fetch,
  timeout = (ms) => AbortSignal.timeout(ms),
}: {
  url: string
  token?: string
  fetch?: typeof globalThis.fetch
  timeout?: (ms: number) => AbortSignal
}): Api {
  async function send(method: string, path: string, { query, body }: { query?: Query; body?: unknown } = {}) {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) search.set(key, String(value))
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    if (method !== 'GET') headers['X-Pumpernickel'] = '1'
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const requested = `${url}${path}${search.size ? `?${search}` : ''}`
    let response: Response
    let text: string
    try {
      response = await fetch(requested, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'manual',
        signal: timeout(answerWithinMs),
      })
      text = await response.text()
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError')
        throw new ApiError(0, 'no answer', `Pumpernickel at ${url} did not answer ${method} ${path} within ${answerWithinMs / 1000} s.`)
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
      const detail = cause instanceof Error ? cause.message : String(cause)
      throw new ApiError(0, detail, `Could not reach Pumpernickel at ${url}: ${detail}`)
    }
    if (response.status >= 300 && response.status < 400) throw redirected(url, method, requested, response)
    if (!response.ok) throw new ApiError(response.status, messageOf(text) || response.statusText)
    try {
      return text ? JSON.parse(text) : null
    } catch {
      // Not the API: e.g. a proxy's page, or PUMPERNICKEL_URL is some other server's.
      throw new ApiError(
        response.status,
        text.trim().slice(0, 300),
        `Pumpernickel answered ${response.status}, but not with JSON: ${text.trim().slice(0, 300)}`,
      )
    }
  }
  return {
    get: (path, query) => send('GET', path, { query }),
    post: (path, body) => send('POST', path, { body }),
    put: (path, body) => send('PUT', path, { body }),
    delete: (path) => send('DELETE', path),
  }
}
