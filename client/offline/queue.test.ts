import { api } from '../common/api.ts'
import { writes } from './writes.ts'
import type { DiaryDay } from '../diary/diary-types.ts'
import { setTransport } from './http.ts'
import { startTestApi } from '../testing/test-api.ts'
import { optimisticQuick } from './optimistic.ts'
import { databasePerson, deleteDatabase, setDatabasePerson } from './idb.ts'
import { discard, flush, pendingWrites, queueLoaded, resetQueue, retry } from './queue.ts'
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

/** The connection to the test person's database is closed: the next use opens it again. */
function closeDatabase() {
  const person = databasePerson()
  setDatabasePerson(null)
  setDatabasePerson(person)
}

const entriesOn = async (server: ReturnType<typeof startTestApi>) =>
  ((await server.get(`/api/days/${date}/diary`)).body as DiaryDay).meals.flatMap((meal) => meal.entries)

beforeEach(async () => {
  await resetQueue()
  setStatus({ online: true, stale: false })
})

test('online, a write goes straight to the server with an Idempotency-Key', async () => {
  const { server, calls } = setup()
  const entry = await api.send(writes.logFood({ date }, quick('Riegel', 200), optimisticQuick(date, quick('Riegel', 200))))
  expect(entry.id).toBeGreaterThan(0)
  expect(calls).toEqual([{ method: 'POST', url: `/api/days/${date}/diary`, key: expect.any(String) }])
  expect(await entriesOn(server)).toHaveLength(1)
  expect(getStatus().pending).toBe(0)
})

test('the phone could not open its storage at first: the changes made are kept on it once it can, in order', async () => {
  const { goOffline } = setup()
  goOffline()
  await api.send(writes.dayNote({ date }, 'saved before'))
  closeDatabase()
  await resetQueue({ keepSaved: true }) // the app starts again
  const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => {
    throw new DOMException('busy', 'UnknownError')
  })
  await api.send(writes.weighIn({ date }, 80))
  open.mockRestore()
  await api.send(writes.dayNote({ date }, 'later'))
  await resetQueue({ keepSaved: true })
  await queueLoaded()
  expect(pendingWrites().map((write) => write.body)).toEqual([{ note: 'saved before' }, { kg: 80 }, { note: 'later' }])
})

test('offline, writes are queued in order, shown at once, and sent when the connection is back', async () => {
  const { server, goOffline, goOnline, calls } = setup()
  goOffline()
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  const entry = await api.send(writes.logFood({ date }, quick('Riegel', 200), optimistic))
  expect(entry).toBe(optimistic)
  expect(entry.id).toBeLessThan(0)
  await api.send(writes.weighIn({ date }, 80))
  await api.send(writes.dayComplete({ date }, true))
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
  const a = await api.send(writes.logFood({ date }, quick('A', 100), optimisticQuick(date, quick('A', 100))))
  const b = await api.send(writes.logFood({ date }, quick('B', 100), optimisticQuick(date, quick('B', 100))))
  await api.send(writes.changeEntry({ id: a.id }, { nutrients: { kcal: 150 } }))
  await api.send(writes.deleteEntry({ id: b.id }))
  goOnline()
  await flush()
  const entries = await entriesOn(server)
  expect(entries.map((e) => [e.name, e.nutrients.kcal])).toEqual([['A', 150]])
  expect(calls.slice(2).map((c) => `${c.method} ${c.url}`)).toEqual([`PUT /api/diary/${entries[0].id}`, `DELETE /api/diary/${entries[0].id + 1}`])

  // later, online: the page still shows the temporary id; it is sent with the real one
  await api.send(writes.changeEntry({ id: a.id }, { nutrients: { kcal: 160 } }))
  expect((await entriesOn(server))[0].nutrients.kcal).toBe(160)
})

test('a resend after a lost answer is not stored twice (Idempotency-Key)', async () => {
  const { server, loseAnswers, goOnline, calls } = setup()
  loseAnswers()
  await api.send(writes.logFood({ date }, quick('Riegel', 200), optimisticQuick(date, quick('Riegel', 200))))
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
  const bad = await api.send(writes.logFood({ date }, { meal: 'brunch', quick: { name: 'X', nutrients: { kcal: 1 } } }, optimisticQuick(date, quick('X', 1))))
  await api.send(writes.changeEntry({ id: bad.id }, { nutrients: { kcal: 2 } }))
  await api.send(writes.weighIn({ date }, 80))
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
  await api.send(writes.weighIn({ date }, 81))
  await resetQueue({ keepSaved: true }) // the page is reloaded
  expect(pendingWrites()).toHaveLength(0)
  goOnline()
  await flush()
  expect((await server.get(`/api/weight/${date}`)).body.weighIn).toBe(81)
  expect(getStatus().pending).toBe(0)
})

describe('two tabs of the app, one database', () => {
  /** The app's modules anew, as another tab has them, with the saved queue read. */
  async function tab() {
    vi.resetModules()
    const queue = await import('./queue.ts')
    const { setDatabasePerson } = await import('./idb.ts')
    setDatabasePerson('tests')
    await queue.queueLoaded()
    return queue
  }

  test('both offline, a change in each: neither takes the place of the other on the phone', async () => {
    const { goOffline } = setup()
    goOffline()
    vi.useFakeTimers({ toFake: ['Date'] })
    onTestFinished(() => void vi.useRealTimers())
    const [a, b] = [await tab(), await tab()]
    const weighIn = writes.weighIn({ date }, 80)
    const note = writes.dayNote({ date }, 'from the other tab')
    await a.write(weighIn.method, weighIn.url, weighIn.body)
    vi.setSystemTime(Date.now() + 1)
    await b.write(note.method, note.url, note.body)
    const next = await tab() // both closed, the app opened again
    expect(next.pendingWrites().map((write) => write.url)).toEqual([weighIn.url, note.url]) // in the order they were made
  })

  test('changes the phone kept from a time its clock was ahead still go first, and two tabs still get numbers of their own', async () => {
    const { goOffline } = setup()
    goOffline()
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01') })
    onTestFinished(() => void vi.useRealTimers())
    const urls = [1, 2, 3].map((day) => writes.weighIn({ date: `2026-11-0${day}` }, 80))
    const first = await tab()
    await first.write(urls[0].method, urls[0].url, urls[0].body)
    vi.setSystemTime(new Date('2026-11-10')) // set right
    const [a, b] = [await tab(), await tab()]
    await a.write(urls[1].method, urls[1].url, urls[1].body)
    await b.write(urls[2].method, urls[2].url, urls[2].body)
    const saved = (await tab()).pendingWrites().map((write) => write.url)
    expect(saved).toHaveLength(3)
    expect(saved[0]).toBe(urls[0].url)
  })

  test('both have read the same saved queue and send it: the server stores each change once', async () => {
    const { server, goOffline, goOnline } = setup()
    goOffline()
    await api.send(writes.logFood({ date }, quick('Riegel', 200), optimisticQuick(date, quick('Riegel', 200))))
    const [a, b] = [await tab(), await tab()]
    goOnline()
    await Promise.all([a.flush(), b.flush()])
    await b.flush() // (the one that met the other's try still running, 409, goes again: every 30 s)
    await a.flush()
    expect(await entriesOn(server)).toHaveLength(1)
    expect([a.pendingWrites(), b.pendingWrites(), (await tab()).pendingWrites()]).toEqual([[], [], []])
  })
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
  await api.send(writes.sets({ date, exerciseId: 1 }, 1))
  goOnline()
  vi.stubGlobal('navigator', { ...navigator, onLine: true })
  await server.post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
  await api.send(writes.sets({ date, exerciseId: 1 }, 2))
  await flush()
  expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`PUT /api/days/${date}/exercises/1`, `PUT /api/days/${date}/exercises/1`])
  expect((await server.get(`/api/days/${date}`)).body.entries[0]).toMatchObject({ setsDone: 2 })
})

test('the server restarting behind the proxy (502 without JSON) counts as no connection: queued, not refused', async () => {
  const { server, goOnline } = setup()
  vi.stubGlobal('fetch', (async () => new Response('Bad Gateway', { status: 502, headers: { 'Content-Type': 'text/plain' } })) as typeof fetch)
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  expect(await api.send(writes.logFood({ date }, quick('Riegel', 200), optimistic))).toBe(optimistic)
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
    const writing = api.send(writes.logFood({ date }, quick('Riegel', 200), optimisticQuick(date, quick('Riegel', 200))))
    await vi.advanceTimersByTimeAsync(3000)
    expect(await writing).toMatchObject({ id: expect.any(Number), name: 'Riegel' })
    expect(await entriesOn(server)).toHaveLength(1)
  } finally {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    await deleteDatabase()
  }
})

test('the browser has closed the database (iOS does, in the background): a change made after is still kept on the phone', async () => {
  const { goOffline } = setup()
  goOffline()
  await api.send(writes.weighIn({ date }, 80)) // the database is open
  // From now on the connection open so far answers as one the browser has closed.
  const transaction = IDBDatabase.prototype.transaction
  const closed = new Set<IDBDatabase>()
  vi.spyOn(IDBDatabase.prototype, 'transaction').mockImplementation(function (this: IDBDatabase, ...args) {
    if (!closed.size) closed.add(this)
    if (closed.has(this)) throw new DOMException('The database connection is closing.', 'InvalidStateError')
    return transaction.apply(this, args)
  })
  onTestFinished(() => void vi.restoreAllMocks())
  await api.send(writes.dayNote({ date }, 'after the phone was locked'))
  await resetQueue({ keepSaved: true }) // the page is reloaded
  await queueLoaded()
  expect(pendingWrites().map((write) => write.url)).toEqual([`/api/weights/${date}`, `/api/days/${date}/note`])
})

test('right after a reload the first reads already show the saved waiting changes', async () => {
  const { goOffline, goOnline } = setup()
  goOffline()
  const optimistic = optimisticQuick(date, quick('Riegel', 200))
  await api.send(writes.logFood({ date }, quick('Riegel', 200), optimistic))
  await resetQueue({ keepSaved: true }) // the page is reloaded; nothing has read the saved queue yet
  vi.stubGlobal('fetch', (async (url: string, init?: RequestInit) =>
    (init?.method ?? 'GET') === 'GET' ? (goOnline(), globalThis.fetch(url, init)) : noNetwork(url, init)) as typeof fetch)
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
  const first = api.send(writes.dayComplete({ date }, true))
  await vi.waitFor(() => expect(calls).toHaveLength(1))
  const second = api.send(writes.dayComplete({ date }, false))
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(calls).toHaveLength(1) // the second waits
  fail()
  await first
  await second
  await flush()
  expect(getStatus().pending).toBe(0)
  expect((await server.get(`/api/days/${date}/status`)).body.complete).toBe(false)
})

test('over a transport that keeps the order itself, a write does not wait for the answer to the one before', async () => {
  onTestFinished(() => setTransport((url, init) => fetch(url, init)))
  const asked: string[] = []
  const answers: ((response: Response) => void)[] = []
  setTransport((url) => (asked.push(url), new Promise((answer) => answers.push(answer))), { inOrder: true })
  const both = [api.send(writes.sets({ date, exerciseId: 1 }, 1)), api.send(writes.dayNote({ date }, 'Heavy'))]
  await vi.waitFor(() => expect(asked).toHaveLength(2)) // neither is answered yet: a page closed now has sent both
  expect(asked[0]).toBe(`/api/days/${date}/exercises/1`)
  for (const answer of answers) answer(Response.json({}))
  await Promise.all(both)
})

test('a read that hangs (server down, VPN up) gives up and shows what was loaded before', async () => {
  const { server } = setup()
  await server.post('/api/your-foods').send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  const loaded = await api.get('/api/your-foods')
  const timeout = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
  vi.stubGlobal(
    'fetch',
    ((_url: string, init?: RequestInit) =>
      new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch,
  )
  const reading = api.get('/api/your-foods')
  timeout.abort(new DOMException('The operation timed out.', 'TimeoutError'))
  expect(await reading).toEqual(loaded)
  expect(getStatus()).toMatchObject({ online: false, stale: true })
  vi.restoreAllMocks()
})

describe("the server's rate limit (429)", () => {
  /** The test API with its own limit: `limit` requests per 2 s for a client (its 429 as the server sends it). */
  const limitedSetup = (limit: number) => startTestApi({}, { rateLimit: { rules: { general: { limit, windowMs: 2000 } } } })

  /**
   * The test API behind a fake limit, on a fake clock: `limit` requests per 2 s, then 429 with Retry-After: 2 until
   * the clock is moved on (vi.advanceTimersByTimeAsync); the status of every answer.
   */
  function fakeLimit(limit: number) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    const server = startTestApi()
    const online = globalThis.fetch
    const statuses: number[] = []
    let windowEnds = 0
    let used = 0
    const limited = (async (url: string, init?: RequestInit) => {
      if (Date.now() >= windowEnds) [windowEnds, used] = [Date.now() + 2000, 0]
      const response =
        ++used > limit
          ? new Response(JSON.stringify({ error: 'Too many requests.' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '2' } })
          : await online(url, init)
      statuses.push(response.status)
      return response
    }) as typeof fetch
    vi.stubGlobal('fetch', limited)
    return { server, statuses, goOffline: () => vi.stubGlobal('fetch', noNetwork), goOnline: () => vi.stubGlobal('fetch', limited) }
  }

  test('never refuses a queued change: the queue waits for Retry-After and sends the rest in order', async () => {
    const { server, statuses, goOffline, goOnline } = fakeLimit(3)
    goOffline()
    const names = ['A', 'B', 'C', 'D', 'E']
    for (const [i, name] of names.entries())
      await api.send(writes.logFood({ date }, quick(name, 10 * (i + 1)), optimisticQuick(date, quick(name, 10 * (i + 1)))))
    expect(getStatus().pending).toBe(5)

    goOnline()
    await flush()
    expect(statuses).toEqual([201, 201, 201, 429]) // the 4th within the window is over the limit
    expect(getStatus()).toMatchObject({ pending: 2, failed: null, online: true })
    expect(pendingWrites()[0]).not.toHaveProperty('error')
    await vi.advanceTimersByTimeAsync(1900)
    await flush() // asked again before Retry-After (e.g. the app comes to the front): nothing is sent
    expect(statuses).toHaveLength(4)

    // The queue's own timer sends the rest once Retry-After is over.
    await vi.advanceTimersByTimeAsync(100)
    await flush() // (the timer's, under way)
    expect(getStatus()).toMatchObject({ pending: 0, failed: null })
    expect(statuses).toEqual([201, 201, 201, 429, 201, 201])
    expect((await entriesOn(server)).map((entry) => entry.name)).toEqual(names)
  })

  test('a write sent straight away that gets a 429 is queued and shown, not thrown', async () => {
    const { server, statuses } = fakeLimit(1)
    await api.get(`/api/days/${date}/diary`) // uses up the window's one request
    const optimistic = optimisticQuick(date, quick('Riegel', 200))
    expect(await api.send(writes.logFood({ date }, quick('Riegel', 200), optimistic))).toBe(optimistic)
    expect(statuses).toEqual([200, 429])
    expect(getStatus()).toMatchObject({ pending: 1, failed: null })

    await vi.advanceTimersByTimeAsync(2000)
    await flush()
    expect(getStatus().pending).toBe(0)
    expect(statuses).toEqual([200, 429, 201])
    expect(await entriesOn(server)).toMatchObject([{ name: 'Riegel' }])
  })

  test('a read shows what was loaded before (else the message); a write that needs the server shows the message', async () => {
    limitedSetup(1)
    const loaded = await api.get<DiaryDay>(`/api/days/${date}/diary`)
    expect(await api.get(`/api/days/${date}/diary`)).toEqual(loaded) // 429: the answer seen before
    expect(getStatus()).toMatchObject({ stale: true, online: true })
    await expect(api.get('/api/days/2026-11-11/diary')).rejects.toThrow('Too many requests. Try again in a minute.')
    await expect(api.post('/api/your-foods', { name: 'X' })).rejects.toMatchObject({ status: 429, message: 'Too many requests. Try again in a minute.' })
  })
})
