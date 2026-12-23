import { send } from './requests.ts'
import { testApp } from './test-databases.ts'

test('a request goes as the client sends it, JSON with or without a body, and the answer is 2xx or the status named', async () => {
  const { app } = await testApp()
  // A change without a body passes the CSRF guard (auth/csrf.ts) as the client's does: Content-Type: application/json.
  expect((await send(app, 'delete', '/api/weights/2026-11-05')).status).toBe(204)
  expect((await send(app, 'put', '/api/weights/2026-11-05', { kg: 80 })).body).toMatchObject({ kg: 80 })

  // A refusal fails the test, unless it is the one the test names.
  const refused = '{"error":"The date must be YYYY-MM-DD."}'
  await expect(send(app, 'get', '/api/weight/abc')).rejects.toThrow(`GET /api/weight/abc answered 400, not 2xx: ${refused}`)
  expect((await send(app, 'get', '/api/weight/abc', undefined, { status: 400 })).text).toBe(refused)
  await expect(send(app, 'get', '/api/weight/abc', undefined, { status: 404 })).rejects.toThrow('GET /api/weight/abc answered 400, not 404')
  await expect(send(app, 'delete', '/api/weights/2026-11-05', undefined, { status: 400 })).rejects.toThrow(
    'DELETE /api/weights/2026-11-05 answered 204, not 400',
  )
  // The body names the call, where a test sends one path many times.
  await expect(send(app, 'put', '/api/weights/abc', { kg: 80 })).rejects.toThrow('PUT /api/weights/abc {"kg":80} answered 400, not 2xx')
})
