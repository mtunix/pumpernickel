import { callApi, setTransport, onUnauthorized, retryAfterOf, send } from './http.ts'

const answer = (headers: Record<string, string>) => new Response(null, { status: 429, headers })

test('the wait after a 429: Retry-After in seconds or as a date, else the RateLimit reset, else a minute', () => {
  expect(retryAfterOf(answer({ 'Retry-After': '42' }))).toBe(42)
  const inTwoMinutes = new Date(Date.now() + 120_000).toUTCString()
  expect(retryAfterOf(answer({ 'Retry-After': inTwoMinutes }))).toBeGreaterThanOrEqual(119)
  expect(retryAfterOf(answer({ 'Retry-After': inTwoMinutes }))).toBeLessThanOrEqual(120)
  expect(retryAfterOf(answer({ RateLimit: '"general"; r=0; t=17' }))).toBe(17)
  expect(retryAfterOf(answer({}))).toBe(60)
})

test('a change goes on when the page is closed right after it; a read or a large change does not', async () => {
  const sent: (boolean | undefined)[] = []
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(init.keepalive)
    return Response.json({})
  })
  await send('PUT', '/api/days/2026-11-02/exercises/1/sets/1', { reps: 11 })
  await send('DELETE', '/api/milestones/1')
  await send('GET', '/api/days/2026-11-02')
  await send('POST', '/api/recipes', { note: 'x'.repeat(64_000) }) // more than a browser lets a closed page send: refused at once
  expect(sent).toEqual([true, true, false, false])
})

test("a change refused as another site's (a proxy changing the address) says so, not the server's English", async () => {
  for (const error of [
    'A change needs Content-Type: application/json or the header X-Pumpernickel: 1.',
    'This change comes from another site (its Origin) and is refused.',
  ]) {
    vi.stubGlobal('fetch', async () => Response.json({ error }, { status: 403 }))
    await expect(send('PUT', '/api/weights/2026-12-16', { kg: 80 })).rejects.toThrow(/^The server refused this as coming from another site\./)
  }
  vi.stubGlobal('fetch', async () => Response.json({ error: 'Only an admin can do this.' }, { status: 403 }))
  await expect(send('PUT', '/api/food-country', { country: 'DE' })).rejects.toThrow('Only an admin can do this.')
})

test('a 401 of a request made for someone is told (account.ts asks who is signed in then); one made for nobody is not', async () => {
  const heard = vi.fn()
  const stop = onUnauthorized(heard)
  vi.stubGlobal('fetch', async () => Response.json({ error: 'Please sign in.' }, { status: 401 }))
  await expect(send('GET', '/api/settings', undefined, undefined, 'ann-id')).rejects.toThrow('Please sign in.')
  expect(heard).toHaveBeenCalledTimes(1)
  await expect(send('POST', '/api/auth/login', {}, undefined, null)).rejects.toThrow('Please sign in.') // (a wrong password)
  expect(heard).toHaveBeenCalledTimes(1)
  stop()
})

test('another transport answers every request, also one that is no JSON', async () => {
  const fetched = vi.fn()
  vi.stubGlobal('fetch', fetched)
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  const asked = vi.fn(async (url: string, _init: RequestInit) => Response.json({ url }))
  setTransport(asked)
  expect(await (await send('PUT', '/api/weights/2026-12-28', { kg: 70 }, 'key-1')).json()).toEqual({ url: '/api/weights/2026-12-28' })
  expect(asked.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: '{"kg":70}', headers: { 'Idempotency-Key': 'key-1' } })
  await callApi('/api/import/ont', { method: 'POST', body: new Blob(['zip']) })
  expect(asked).toHaveBeenCalledTimes(2)
  expect(fetched).not.toHaveBeenCalled()
})
