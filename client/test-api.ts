import request from 'supertest'
import { type AppOptions } from '../server/app.ts'
import type { FoodOptions } from '../server/foods/routes.ts'
import { appWithoutLogin, newSqliteDatabase } from '../server/test-databases.ts'
import { track } from './test-requests.ts'

// Live Open Food Facts calls must not reach the stubbed fetch below (or the internet).
const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

/**
 * Lets the components under test talk to the real API (with an empty in-memory database)
 * by routing fetch() to it. Returns a supertest agent to fill the database.
 * foods: e.g. { dbPath } of a test foods.db, or a fake fetch for the live OFF calls. options: e.g. lower rate limits
 * (the real ones apply by default; the page tests stay well below them).
 */
export function startTestApi(foods: FoodOptions = {}, options: AppOptions = {}) {
  const app = appWithoutLogin(newSqliteDatabase(), { fetch: offline, ...foods }, options)
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) =>
    track(
      (async () => {
        const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'post' | 'put' | 'delete'
        // JSON as a string, uploads (a File/Blob, e.g. the ONT zip) as bytes with their own Content-Type.
        const binary = init.body instanceof Blob
        const headers = new Headers(init.headers)
        if (!headers.has('Content-Type')) headers.set('Content-Type', binary ? 'application/octet-stream' : 'application/json')
        const body = binary ? Buffer.from(await (init.body as Blob).arrayBuffer()) : (init.body as string)
        const response = await request(app)[method](url).set(Object.fromEntries(headers)).send(body)
        // The headers the client reads: the body's type, and the rate limit's (offline/http.ts, retryAfterOf).
        const answerHeaders = Object.fromEntries(
          ['content-type', 'retry-after', 'ratelimit', 'ratelimit-policy'].flatMap((name) =>
            response.headers[name] === undefined ? [] : [[name, String(response.headers[name])]],
          ),
        )
        return new Response(response.status === 204 ? null : response.text, { status: response.status, headers: answerHeaders })
      })(),
    ),
  )
  return request(app)
}
