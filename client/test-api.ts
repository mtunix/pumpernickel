import request from 'supertest'
import { createApp } from '../server/app.ts'
import { openDatabase } from '../server/db.ts'
import type { FoodOptions } from '../server/foods/routes.ts'
import { track } from './test-requests.ts'

// Live Open Food Facts calls must not reach the stubbed fetch below (or the internet).
const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

/**
 * Lets the components under test talk to the real API (with an empty in-memory database)
 * by routing fetch() to it. Returns a supertest agent to fill the database.
 * foods: e.g. { dbPath } of a test foods.db, or a fake fetch for the live OFF calls.
 */
export function startTestApi(foods: FoodOptions = {}) {
  const app = createApp(openDatabase(':memory:'), { fetch: offline, ...foods })
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) =>
    track(
      (async () => {
        const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'post' | 'put' | 'delete'
        const headers = { 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) }
        const response = await request(app)[method](url).set(headers).send(init.body as string)
        return new Response(response.status === 204 ? null : response.text, { status: response.status })
      })(),
    ),
  )
  return request(app)
}
