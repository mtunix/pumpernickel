import { act, renderHook, waitFor } from '@testing-library/react'
import { api } from './api.ts'
import { usePageData } from './page-data.ts'
import { forgetKept, type Me, setActivePerson } from './person.ts'
import { flush, resetQueue } from '../offline/queue.ts'
import { notifySynced, setStatus } from '../offline/status.ts'
import { writes } from '../offline/writes.ts'
import { startTestApi } from '../testing/test-api.ts'
import type { Day } from '../training/types.ts'

const monday = '/api/days/2026-11-02'
const sunday = '/api/days/2026-11-08'

beforeEach(async () => {
  await resetQueue()
  setStatus({ online: true, stale: false })
})

/** The answers to url (to a GET, or to method) wait until the returned function is called. */
function holdBack(url: string, method = 'GET') {
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (asked: string, init?: RequestInit) => {
    if (asked === url && (init?.method ?? 'GET') === method) await released
    return toApi(asked, init)
  })
  return release
}

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 100)))

test('only the answer to the latest request shows: a slower one for a url already left never replaces it', async () => {
  startTestApi()
  const release = holdBack(monday)
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url), { initialProps: { url: monday } })
  rerender({ url: sunday })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-08'))
  release()
  await settle()
  expect(result.current.data?.date).toBe('2026-11-08')
})

test("never another url's answer: nothing while the new url loads", async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url), { initialProps: { url: monday } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  const release = holdBack(sunday)
  rerender({ url: sunday })
  expect(result.current.data).toBeUndefined()
  release()
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-08'))
})

test('a url never loaded on this phone, offline: failed, nothing to show, and nothing rejected', async () => {
  startTestApi()
  vi.stubGlobal('fetch', noNetwork)
  const rejected: unknown[] = []
  const note = (reason: unknown) => rejected.push(reason)
  process.on('unhandledRejection', note)
  try {
    const { result } = renderHook(() => usePageData<Day>('/api/days/2026-11-03')) // read by no other test (api.ts keeps the session's answers)
    await waitFor(() => expect(result.current.failed).toBe(true))
    expect(result.current).toMatchObject({ data: undefined, loading: false })
    await settle()
  } finally {
    process.off('unhandledRejection', note)
  }
  expect(rejected).toEqual([])
})

test('loads again after a change sent with save; a refused one becomes the error, and it loads again too', async () => {
  const server = startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))

  await act(() => result.current.save(api.send(writes.dayNote({ date: '2026-11-02' }, 'Tired'))))
  await waitFor(() => expect(result.current.data?.note).toBe('Tired'))
  expect(result.current.error).toBe('')

  await server.put(`${monday}/note`).send({ note: 'Changed elsewhere' })
  let saved = true
  await act(async () => void (saved = await result.current.save(Promise.reject(new Error('Not today')))))
  expect(saved).toBe(false)
  expect(result.current.error).toBe('Not today')
  await waitFor(() => expect(result.current.data?.note).toBe('Changed elsewhere'))
})

test('loads again once changes made offline have reached the server', async () => {
  const server = startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  await server.put(`${monday}/note`).send({ note: 'Synced' })
  act(() => notifySynced())
  await waitFor(() => expect(result.current.data?.note).toBe('Synced'))
})

test('a queueable change shows at once, as the overlay shows it, and reads wait until it is sent', async () => {
  startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  const release = holdBack(`${monday}/note`, 'PUT')
  let saved: Promise<boolean> = Promise.resolve(false)
  act(() => void (saved = result.current.save(writes.dayNote({ date: '2026-11-02' }, 'Tired'), { reload: false })))
  expect(result.current.data?.note).toBe('Tired') // before the server has it

  act(() => result.current.reload()) // e.g. the queue was sent: the read waits for the change on its way
  await settle()
  expect(result.current.data?.note).toBe('Tired')
  release()
  expect(await act(() => saved)).toBe(true)
  await settle()
  expect(result.current.data?.note).toBe('Tired')
})

test('a save drops a read already on its way (answered before the change, maybe) and reads again once it is sent', async () => {
  startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let held = false
  vi.stubGlobal('fetch', async (asked: string, init?: RequestInit) => {
    const answer = await toApi(asked, init)
    if (asked === monday && !held) {
      held = true // the server has answered (no note yet); the answer arrives late
      await released
    }
    return answer
  })
  act(() => result.current.reload()) // e.g. after a sync
  await settle()

  await act(() => result.current.save(writes.dayNote({ date: '2026-11-02' }, 'Tired'), { reload: false }))
  release()
  await settle()
  expect(result.current.data?.note).toBe('Tired')
})

test('a change only shown yet (reps being typed) stays over the answer to a read already on its way', async () => {
  const server = startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  await server.put(`${monday}/note`).send({ note: 'Tired' }).expect(204)
  const release = holdBack(monday)
  act(() => result.current.reload()) // e.g. back on the page

  act(() => result.current.show(writes.dayNote({ date: '2026-11-02' }, 'Slept')))
  release()
  await settle()
  expect(result.current.data?.note).toBe('Slept')

  act(() => result.current.reload()) // not sent, and read from the start: what the server has
  await waitFor(() => expect(result.current.data?.note).toBe('Tired'))
})

test('offline: a change to an extra added offline shows on it once, also over the waiting changes read again', async () => {
  startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.entries).toEqual([]))
  vi.stubGlobal('fetch', noNetwork)
  const at = { date: '2026-11-02', exerciseId: 1 }
  await act(() => result.current.save(writes.addExtra(at, 'Push-ups'), { reload: false }))
  await act(() => result.current.save(writes.sets(at, 2), { reload: false }))
  const shown = () => result.current.data?.entries.map((entry) => [entry.name, entry.setsDone])
  expect(shown()).toEqual([['Push-ups', 2]])
  act(() => result.current.reload())
  await settle()
  expect(shown()).toEqual([['Push-ups', 2]])
})

test('beforeRead comes before each read, and the read waits for what it sends', async () => {
  startTestApi()
  let typed: string | undefined
  const { result } = renderHook(() => {
    const day = usePageData<Day>(monday, {
      beforeRead() {
        if (typed === undefined) return
        void day.save(api.send(writes.dayNote({ date: '2026-11-02' }, typed)), { reload: false })
        typed = undefined
      },
    })
    return day
  })
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  const release = holdBack(`${monday}/note`, 'PUT')
  typed = 'Typed'
  act(() => result.current.reload())
  await settle()
  release()
  await waitFor(() => expect(result.current.data?.note).toBe('Typed'))
})

test('url null loads nothing until there is one', async () => {
  startTestApi()
  const toApi = globalThis.fetch
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (asked.push(url), toApi(url, init)))
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url), { initialProps: { url: null as string | null } })
  await settle()
  expect(asked).toEqual([])
  expect(result.current).toMatchObject({ data: undefined, loading: false, failed: false })
  rerender({ url: monday })
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  expect(result.current.loading).toBe(false)
})

test("with keep, a url that cannot be read shows failed, not the last url's answer as if it were its own", async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url, { keep: true }), { initialProps: { url: monday } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  vi.stubGlobal('fetch', noNetwork)
  rerender({ url: '/api/days/2026-11-04' }) // never read: offline, nothing to show for it
  await waitFor(() => expect(result.current.failed).toBe(true))
  expect(result.current).toMatchObject({ data: undefined, loading: false })
})

test('url null forgets the answer: back to the same url, it is read afresh before anything shows (a sheet opened again)', async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url), { initialProps: { url: monday as string | null } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  rerender({ url: null })
  await settle()
  const release = holdBack(monday)
  rerender({ url: monday })
  expect(result.current).toMatchObject({ data: undefined, loading: true })
  release()
  await waitFor(() => expect(result.current).toMatchObject({ data: { date: '2026-11-02' }, loading: false }))
})

test('with keep, the last answer stays while the next url loads, then only the latest shows', async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url, { keep: true }), { initialProps: { url: monday } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  const release = holdBack(sunday)
  rerender({ url: sunday })
  expect(result.current).toMatchObject({ data: { date: '2026-11-02' }, loading: true })
  rerender({ url: '/api/days/2026-11-09' }) // and on, before Sunday answers
  await waitFor(() => expect(result.current).toMatchObject({ data: { date: '2026-11-09' }, loading: false }))
  release()
  await settle()
  expect(result.current.data?.date).toBe('2026-11-09')
})

test("a read the server refuses says why, in the server's words, over what is shown; gone once one goes through", async () => {
  startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  expect(result.current.readError).toBe('')
  const toApi = globalThis.fetch
  vi.stubGlobal('fetch', async () => Response.json({ error: 'Only an admin sees this.' }, { status: 403 }))
  act(() => result.current.reload())
  await waitFor(() => expect(result.current.readError).toBe('Only an admin sees this.'))
  expect(result.current).toMatchObject({ data: { date: '2026-11-02' }, failed: false, error: '' })
  vi.stubGlobal('fetch', toApi)
  act(() => result.current.reload())
  await waitFor(() => expect(result.current.readError).toBe(''))
})

test("answer: a change's answer is shown as the url's, without reading it again", async () => {
  startTestApi()
  const { result } = renderHook(() => usePageData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  const toApi = globalThis.fetch
  const asked: string[] = []
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (asked.push(url), toApi(url, init)))
  await act(() => result.current.save(Promise.resolve({ ...result.current.data, note: 'Answered' }), { answer: true }))
  expect(result.current.data?.note).toBe('Answered')
  await settle()
  expect(asked).toEqual([])
})

test("answer: one that arrives once the url is left is dropped: never the next url's, nor there on coming back from none", async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => usePageData<Day>(url), { initialProps: { url: monday as string | null } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  const { data } = result.current
  async function answeredAfterLeavingFor(next: string | null) {
    let answer = (_: unknown) => {}
    let saved: Promise<boolean> = Promise.resolve(false)
    act(() => void (saved = result.current.save(new Promise((resolve) => (answer = resolve)), { answer: true })))
    rerender({ url: next })
    answer(data)
    await act(() => saved)
  }

  const releaseSunday = holdBack(sunday)
  await answeredAfterLeavingFor(sunday)
  expect(result.current.data).toBeUndefined()
  releaseSunday()
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-08'))

  rerender({ url: monday })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  await answeredAfterLeavingFor(null)
  const releaseMonday = holdBack(monday)
  rerender({ url: monday })
  expect(result.current.data).toBeUndefined()
  releaseMonday()
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
})

test('pollMs: read again that long after each answer while it says so, also after a read that failed; never once the page is gone', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  onTestFinished(() => void vi.useRealTimers())
  // 1: running, 2: no answer, 3: running, 4: done
  const answers = [{ running: true }, undefined, { running: true }, { running: false }]
  let asked = 0
  vi.stubGlobal('fetch', async () => {
    const answer = answers[asked++]
    if (!answer) return Response.json({ error: 'Not now.' }, { status: 500 })
    return Response.json(answer)
  })
  const usePoll = () => usePageData<{ running: boolean }>('/api/foods/import', { pollMs: ({ running }) => (running ? 60_000 : undefined) })
  const { result, unmount } = renderHook(usePoll)
  await waitFor(() => expect(result.current.data).toEqual({ running: true }))
  const next = () => act(() => vi.advanceTimersByTimeAsync(60_000))
  await next()
  await waitFor(() => expect(result.current.readError).toBe('Not now.'))
  expect(result.current.data).toEqual({ running: true })
  await next()
  expect(asked).toBe(3)
  await next()
  await waitFor(() => expect(result.current.data).toEqual({ running: false }))
  await next()
  expect(asked).toBe(4)
  unmount()

  answers.push({ running: true })
  const again = renderHook(usePoll)
  await waitFor(() => expect(again.result.current.data).toEqual({ running: true }))
  again.unmount()
  await next()
  expect(asked).toBe(5)
})

describe("the phone's saved copy (the service worker keeps each answer read) after changes that are not read again", () => {
  /** The page of monday, loaded, on a fake clock; `asked`: how often it was read. */
  async function openDay() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    onTestFinished(() => void vi.useRealTimers())
    startTestApi()
    const toApi = globalThis.fetch
    let reads: string[] = []
    const noting = (async (url: string, init?: RequestInit) => {
      const answer = await toApi(url, init)
      if ((init?.method ?? 'GET') === 'GET') reads.push(((await answer.clone().json()) as Day).note)
      return answer
    }) as typeof fetch
    vi.stubGlobal('fetch', noting)
    const page = renderHook(() => usePageData<Day>(monday))
    await waitFor(() => expect(page.result.current.data?.note).toBe(''))
    reads = []
    return {
      ...page,
      reads: () => reads,
      goOnline: () => vi.stubGlobal('fetch', noting),
      later: () => act(() => vi.advanceTimersByTimeAsync(5000)),
      note: (text: string) => page.result.current.save(writes.dayNote({ date: '2026-11-02' }, text), { reload: false }),
    }
  }

  test('is read once after a burst of them, not after each', async () => {
    const { note, reads, later } = await openDay()
    for (const text of ['a', 'ab', 'abc']) await act(() => note(text))
    expect(reads()).toEqual([])
    await later()
    await later()
    expect(reads()).toEqual(['abc'])
  })

  test('is read once too when the page is left, and at once when the app goes to the background', async () => {
    const left = await openDay()
    act(() => void left.note('a')) // still on its way
    left.unmount()
    await left.later()
    await waitFor(() => expect(left.reads()).toEqual(['a']))
    await left.later()
    expect(left.reads()).toEqual(['a'])

    const hidden = await openDay()
    await act(() => hidden.note('b'))
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    onTestFinished(() => void vi.restoreAllMocks())
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    await waitFor(() => expect(hidden.reads()).toEqual(['b']), { timeout: 1500 }) // (not 2 s later)
  })

  test('with the changes waiting for a connection, is read once they are sent, the page left or not', async () => {
    const { note, reads, later, unmount, goOnline } = await openDay()
    vi.stubGlobal('fetch', noNetwork)
    await act(() => note('a'))
    unmount()
    await later()
    goOnline()
    await flush()
    await later()
    await waitFor(() => expect(reads()).toEqual(['a']))
  })

  test("what the read answers never takes the place of what is shown (a change made meanwhile isn't in it)", async () => {
    const { note, later, result } = await openDay()
    await act(() => note('a'))
    const release = holdBack(monday)
    await later()
    await act(() => note('ab'))
    release()
    await settle()
    expect(result.current.data?.note).toBe('ab')
  })

  test('is not read for whoever uses the app next', async () => {
    const { note, reads, later, unmount } = await openDay()
    await act(() => note('a'))
    forgetKept()
    setActivePerson({ id: 'bea-id' } as Me)
    onTestFinished(() => setActivePerson(null))
    unmount()
    await later()
    await settle()
    expect(reads()).toEqual([])
  })
})
