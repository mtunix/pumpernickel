// The adapter's way to the server: its HTTP API, as any program with a token reaches it (docs/reference.md, "Accounts
// and sign-in", "API tokens"). JSON in and out; the token, when there is one, as `Authorization: Bearer`. A change
// says it is one (`X-Pumpernickel: 1`, the server's check of a change, also for a DELETE without a body). An answer
// that isn't 2xx throws an ApiError that carries the status and the server's own message ({ error }, in the person's
// language), so the tool shows it. The token is never part of a message.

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

/**
 * The API of the server at url (http or https, without a trailing slash): path is the route's, from /api/. token: a
 * personal API token, or none (a server with AUTH=none). fetch: the edge (tests pass a fake).
 */
export function createApi({ url, token, fetch = globalThis.fetch }: { url: string; token?: string; fetch?: typeof globalThis.fetch }): Api {
  async function send(method: string, path: string, { query, body }: { query?: Query; body?: unknown } = {}) {
    const search = new URLSearchParams()
    for (const [key, value] of Object.entries(query ?? {})) if (value !== undefined) search.set(key, String(value))
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (token) headers.Authorization = `Bearer ${token}`
    if (method !== 'GET') headers['X-Pumpernickel'] = '1'
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    let response: Response
    try {
      response = await fetch(`${url}${path}${search.size ? `?${search}` : ''}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch (error) {
      const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
      const detail = cause instanceof Error ? cause.message : String(cause)
      throw new ApiError(0, detail, `Could not reach Pumpernickel at ${url}: ${detail}`)
    }
    const text = await response.text()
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
