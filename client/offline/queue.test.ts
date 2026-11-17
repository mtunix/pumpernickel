import { api } from '../api.ts'
import type { DiaryDay, DiaryEntry } from '../diary-types.ts'
import { startTestApi } from '../test-api.ts'
import { optimisticQuick } from './optimistic.ts'
import { deleteDatabase } from './idb.ts'
import { discard, flush, pendingWrites, resetQueue, retry } from './queue.ts'
import { getStatus, setStatus } from './status.ts'

const date = '2026-11-10'
const quick = (name: string, kcal: number) => ({ meal: 'breakfast' as const, quick: { name, nutrients: { kcal } } })
const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

/** The test API, and switches between it and no network. Every request's method, url and Idempotency-Key is noted. */
function setup() {
  const server = startTestApi()
  const online = globalThis.fetch
  const calls: { method: string; url: string; key?: string }[] = []
  const noting = (async (url: string, init: RequestInit = {}) => {
    calls.push({ method: init.method ?? 'GET', url, key: (init.headers as Record<string, string> | undefined)?.['Idempotency-Key'] })
    return online(url, init)
  }) as typeof fetch
  vi.stubGlobal('fetch', noting)
  return {
    server,
    calls,
    goOffline: () => vi.stubGlobal('fetch', noNetwork),
    goOnline: () => vi.stubGlobal('fetch', noting),
    /** The request reaches the server, but its answer is lost on the way back. */
    loseAnswers: () =>
      vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => {
        await noting(url, init)
        throw new TypeError('Network connection lost')
      }) as typeof fetch),
  }
}

const entriesOn = async (server: ReturnType<typeof startTestApi>) =>
  ((await server.get(`/api/days/${date}/diary`)).body as DiaryDay).meals.flatMap((meal) => meal.entries)

beforeEach(async () => {
  await resetQueue()
  setStatus({ online: true, stale: false })
})

test('online, a write goes straight to the server with an Idempotency-Key', async () => {
  const { server, calls } = setup()
  const entry = await api.post<DiaryEntry>(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic: optimisticQuick(date, quick('Riegel', 200)) })
  expect(entry.id).toBeGreaterThan(0)
  expect(calls).toEqual([{ method: 'POST', url: `/api/days/${date}/diary`, key: expect.any(String) }])
  expect(await entriesOn(server)).toHaveLength(1)
  expect(getStatus().pending).toBe(0)
})

test('offline, writes are queued in order, shown at once, and sent when the connection is back', async () => {
  const { server, goOffline, goOnline, calls } = setup()
  goOffline()
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  const entry = await api.post<DiaryEntry>(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic })
  expect(entry).toBe(optimistic)
  expect(entry.id).toBeLessThan(0)
  await api.put(`/api/weights/${date}`, { kg: 80 })
  await api.put(`/api/days/${date}/status`, { complete: true })
  expect(getStatus()).toMatchObject({ pending: 3, online: false })
  expect(pendingWrites().map((w) => w.label)).toEqual(['Log food · “Riegel” · 2026-11-10', 'Weigh-in · 2026-11-10', 'Day complete · 2026-11-10'])

  goOnline()
  await flush()
  expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`POST /api/days/${date}/diary`, `PUT /api/weights/${date}`, `PUT /api/days/${date}/status`])
  expect(getStatus()).toMatchObject({ pending: 0, online: true, syncing: false })
  expect(await entriesOn(server)).toMatchObject([{ name: 'Riegel' }])
  expect((await server.get(`/api/days/${date}/status`)).body.complete).toBe(true)
})

test('an entry created offline can be changed and deleted before it is synced: the real id is used when sending', async () => {
  const { server, goOffline, goOnline, calls } = setup()
  goOffline()
  const a = await api.post<DiaryEntry>(`/api/days/${date}/diary`, quick('A', 100), { optimistic: optimisticQuick(date, quick('A', 100)) })
  const b = await api.post<DiaryEntry>(`/api/days/${date}/diary`, quick('B', 100), { optimistic: optimisticQuick(date, quick('B', 100)) })
  await api.put(`/api/diary/${a.id}`, { nutrients: { kcal: 150 } })
  await api.delete(`/api/diary/${b.id}`)
  goOnline()
  await flush()
  const entries = await entriesOn(server)
  expect(entries.map((e) => [e.name, e.nutrients.kcal])).toEqual([['A', 150]])
  expect(calls.slice(2).map((c) => `${c.method} ${c.url}`)).toEqual([`PUT /api/diary/${entries[0].id}`, `DELETE /api/diary/${entries[0].id + 1}`])

  // later, online: the page still shows the temporary id; it is sent with the real one
  await api.put(`/api/diary/${a.id}`, { nutrients: { kcal: 160 } })
  expect((await entriesOn(server))[0].nutrients.kcal).toBe(160)
})

test('a resend after a lost answer is not stored twice (Idempotency-Key)', async () => {
  const { server, loseAnswers, goOnline, calls } = setup()
  loseAnswers()
  await api.post(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic: optimisticQuick(date, quick('Riegel', 200)) })
  expect(await entriesOn(server)).toHaveLength(1) // it did arrive
  expect(getStatus().pending).toBe(1) // but the phone doesn't know
  await flush() // answer lost again
  goOnline()
  await flush()
  expect(await entriesOn(server)).toHaveLength(1)
  expect(calls.length).toBeGreaterThanOrEqual(3)
  expect(new Set(calls.map((c) => c.key)).size).toBe(1) // the same key every time
  expect(getStatus().pending).toBe(0)
})

test('a write the server refuses stops the queue until it is discarded; changes to what it created go with it', async () => {
  const { server, goOffline, goOnline } = setup()
  goOffline()
  const bad = await api.post<DiaryEntry>(`/api/days/${date}/diary`, { meal: 'brunch', quick: { name: 'X', nutrients: { kcal: 1 } } }, { optimistic: optimisticQuick(date, quick('X', 1)) })
  await api.put(`/api/diary/${bad.id}`, { nutrients: { kcal: 2 } })
  await api.put(`/api/weights/${date}`, { kg: 80 })
  goOnline()
  await flush()
  expect(getStatus()).toMatchObject({ pending: 3, failed: { label: 'Log food · “X” · 2026-11-10', error: 'Choose a meal.' } })
  expect((await server.get(`/api/weight/${date}`)).body).toBeNull() // waits behind the failed one

  await retry(getStatus().failed!.seq) // refused again
  expect(getStatus().failed?.error).toBe('Choose a meal.')

  await discard(getStatus().failed!.seq)
  await flush()
  expect(getStatus()).toMatchObject({ pending: 0, failed: null })
  expect((await server.get(`/api/weight/${date}`)).body.weighIn).toBe(80)
  expect(await entriesOn(server)).toEqual([])
})

test('the queue is kept on the phone: after a reload it is still there and is sent', async () => {
  const { server, goOffline, goOnline } = setup()
  goOffline()
  await api.put(`/api/weights/${date}`, { kg: 81 })
  await resetQueue({ keepSaved: true }) // the page is reloaded
  expect(pendingWrites()).toHaveLength(0)
  goOnline()
  await flush()
  expect((await server.get(`/api/weight/${date}`)).body.weighIn).toBe(81)
  expect(getStatus().pending).toBe(0)
})

test('writes that need the server fail offline with a clear message; reads show what was loaded before', async () => {
  const { goOffline } = setup()
  await api.post('/api/your-foods', { name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  const foods = await api.get('/api/your-foods')
  goOffline()
  await expect(api.post('/api/your-foods', { name: 'Quark', unit: 'g', nutrients: { kcal: 70 } })).rejects.toThrow("You're offline. This needs a connection.")
  expect(await api.get('/api/your-foods')).toEqual(foods)
  expect(getStatus()).toMatchObject({ online: false, stale: true })
  await expect(api.get('/api/plan')).rejects.toThrow("No connection, and this wasn't loaded before.")
})

test('while something waits, new writes queue behind it even when online, so the order holds', async () => {
  const { server, goOffline, goOnline, calls } = setup()
  goOffline()
  await api.put(`/api/days/${date}/exercises/1`, { setsDone: 1 })
  goOnline()
  vi.stubGlobal('navigator', { ...navigator, onLine: true })
  await server.post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
  await api.put(`/api/days/${date}/exercises/1`, { setsDone: 2 })
  await flush()
  expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`PUT /api/days/${date}/exercises/1`, `PUT /api/days/${date}/exercises/1`])
  expect((await server.get(`/api/days/${date}`)).body.entries[0]).toMatchObject({ setsDone: 2 })
})

test('the server restarting behind the proxy (502 without JSON) counts as no connection: queued, not refused', async () => {
  const { server, goOnline } = setup()
  vi.stubGlobal('fetch', (async () => new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } })) as typeof fetch)
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  expect(await api.post<DiaryEntry>(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic })).toBe(optimistic)
  await flush()
  expect(getStatus()).toMatchObject({ pending: 1, failed: null, online: false })
  await expect(api.post('/api/your-foods', { name: 'X' })).rejects.toThrow("You're offline")

  goOnline()
  await flush()
  expect(getStatus()).toMatchObject({ pending: 0, failed: null })
  expect(await entriesOn(server)).toMatchObject([{ name: 'Riegel' }])
})

test('without a working IndexedDB (it never answers) writes still go straight to the server', async () => {
  await deleteDatabase()
  vi.useFakeTimers({ toFake: ['setTimeout'] })
  vi.stubGlobal('indexedDB', { open: () => ({}) }) // no onsuccess, no onerror, ever
  try {
    await resetQueue({ keepSaved: true })
    const { server } = setup()
    const writing = api.post(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic: optimisticQuick(date, quick('Riegel', 200)) })
    await vi.advanceTimersByTimeAsync(3000)
    expect(await writing).toMatchObject({ id: expect.any(Number), name: 'Riegel' })
    expect(await entriesOn(server)).toHaveLength(1)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await deleteDatabase()
  }
})

test('right after a reload the first reads already show the saved waiting changes', async () => {
  const { goOffline, goOnline } = setup()
  goOffline()
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  await api.post(`/api/days/${date}/diary`, quick('Riegel', 200), { optimistic })
  await resetQueue({ keepSaved: true }) // the page is reloaded; nothing has read the saved queue yet
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) => ((init?.method ?? 'GET') === 'GET' ? (goOnline(), globalThis.fetch(url, init)) : noNetwork(url, init))) as typeof fetch)
  const day = await api.get<DiaryDay>(`/api/days/${date}/diary`)
  expect(day.totals.kcal).toBe(200)
  expect(day.meals[0].entries).toMatchObject([{ name: 'Riegel' }])
})

test('a write made while an earlier one is still on its way waits for it: the order holds when the earlier one fails', async () => {
  const { server, calls } = setup()
  const online = globalThis.fetch
  let fail = () => {}
  vi.stubGlobal('fetch', ((url: string, init?: RequestInit) =>
    calls.length === 0 // the first write hangs, then fails for lack of a network
      ? (calls.push({ method: init?.method ?? 'GET', url }), new Promise((_, reject) => (fail = () => reject(new TypeError('Failed to fetch')))))
      : online(url, init)) as typeof fetch)
  const first = api.put(`/api/days/${date}/status`, { complete: true })
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  const second = api.put(`/api/days/${date}/status`, { complete: false })
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(calls).toHaveLength(1) // the second waits
  fail()
  await first
  await second
  await flush()
  expect(getStatus().pending).toBe(0)
  expect((await server.get(`/api/days/${date}/status`)).body.complete).toBe(false)
})

test('a read that hangs (Pi down, Tailscale up) gives up and shows what was loaded before', async () => {
  const { server } = setup()
  await server.post('/api/your-foods').send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  const loaded = await api.get('/api/your-foods')
  const timeout = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
  vi.stubGlobal('fetch', ((_url: string, init?: RequestInit) =>
    new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch)
  const reading = api.get('/api/your-foods')
  timeout.abort(new DOMException('The operation timed out.', 'TimeoutError'))
  expect(await reading).toEqual(loaded)
  expect(getStatus()).toMatchObject({ online: false, stale: true })
  vi.restoreAllMocks()
})
