// The page's requests to the API, answered by the worker instead of a server: the transport (client/offline/http.ts)
// the page's entry (main.ts) sets.
import type { Transport } from '../client/offline/http.ts'
import type { ApiAnswer, ApiRequest } from './router.ts'

/**
 * A transport over ask. The request's signal (its time limit) is left alone: an answer always comes, and giving up
 * would only show the app as offline while it is still being worked out.
 */
export const answeredBy =
  (ask: (request: ApiRequest) => Promise<ApiAnswer>): Transport =>
  async (url, init) => {
    const { body } = init
    if (body !== undefined && body !== null && typeof body !== 'string') throw new Error(`${url} sends no text: only a server takes that.`)
    const method = init.method ?? 'GET'
    const headers = new Headers(init.headers)
    // Every change has a key, so ask may send the same request once more when it can't know whether it was run (the
    // worker was gone before it answered): it is then answered from the table (server/platform/idempotency.ts).
    if (method !== 'GET' && !headers.has('Idempotency-Key')) headers.set('Idempotency-Key', crypto.randomUUID())
    const answer = await ask({ method, url, headers: Object.fromEntries(headers), body: body ?? undefined })
    return new Response(answer.body, { status: answer.status, headers: answer.headers })
  }
