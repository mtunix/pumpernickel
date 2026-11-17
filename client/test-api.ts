import request from 'supertest'
import { createApp } from '../server/app.ts'
import { openDatabase } from '../server/db.ts'

/**
 * Lets the components under test talk to the real API (with an empty in-memory database)
 * by routing fetch() to it. Returns a supertest agent to fill the database.
 */
export function startTestApi() {
  const app = createApp(openDatabase(':memory:'))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'post' | 'put' | 'delete'
    const response = await request(app)[method](url).set('Content-Type', 'application/json').send(init.body as string)
    return new Response(response.status === 204 ? null : response.text, { status: response.status })
  })
  return request(app)
}
