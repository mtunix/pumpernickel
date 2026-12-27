import { act, renderHook, waitFor } from '@testing-library/react'
import type { DiaryDay } from '../diary/diary-types.ts'
import type { Energy } from '../energy/nutrition-types.ts'
import { optimisticQuick } from '../offline/optimistic.ts'
import { flush, resetQueue } from '../offline/queue.ts'
import { setStatus } from '../offline/status.ts'
import { writes } from '../offline/writes.ts'
import { showTestPerson, startTestApi } from '../testing/test-api.ts'
import { fakeCaches } from '../testing/test-caches.ts'
import { api, seenAnswers } from './api.ts'
import { usePageData } from './page-data.ts'
import { forgetKept, type Me, setActivePerson } from './person.ts'
import { copyBehind } from './saved-copies.ts'

const date = '2026-11-02'
const day = `/api/days/${date}`
const diary = `/api/days/${date}/diary`
const energy = `/api/energy/${date}`

const lunch = () => {
  const body = { meal: 'lunch' as const, quick: { name: 'Lentil soup', nutrients: { kcal: 640 } } }
  return writes.logFood({ date }, body, optimisticQuick(date, body))
}

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

/** The test API on a fake clock. reads: the urls read since forgetReads; later: a while after the last change, all answered. */
async function setup() {
  await resetQueue()
  setStatus({ online: true, stale: false })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  onTestFinished(() => void vi.useRealTimers())
  const server = startTestApi()
  const toApi = globalThis.fetch
  let reads: string[] = []
  const noting = (async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET') reads.push(url)
    return toApi(url, init)
  }) as typeof fetch
  vi.stubGlobal('fetch', noting)
  return {
    server,
    reads: () => reads,
    forgetReads: () => void (reads = []),
    goOffline: () => vi.stubGlobal('fetch', noNetwork),
    goOnline: () => vi.stubGlobal('fetch', noting),
    later: async (ms = 3000) => {
      await act(() => vi.advanceTimersByTimeAsync(ms))
      await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
    },
  }
}

test('food logged offline on Today and sent once another page is open: the copies of the day are read again, once each', async () => {
  const { server, reads, forgetReads, goOffline, goOnline, later } = await setup()
  await server.put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await server.put(`/api/weights/${date}`).send({ kg: 80 })
  const today = renderHook(() => [usePageData<DiaryDay>(diary), usePageData<Energy>(energy)] as const)
  await waitFor(() => expect(today.result.current[1].data).toBeDefined())
  await waitFor(() => expect(today.result.current[0].data).toBeDefined())
  goOffline()
  await act(async () => void (await today.result.current[0].save(lunch())))
  today.unmount()
  await later()
  forgetReads()
  goOnline()
  await flush()
  await later()
  expect(reads().toSorted()).toEqual([diary, energy])
  goOffline()
  expect((await api.get<DiaryDay>(diary)).totals.kcal).toBe(640) // (the last answer read, as without the service worker)
})

test('a page that reads its url again after a change: no copy lacks it, nothing is read twice', async () => {
  const { server, reads, forgetReads, later } = await setup()
  await server.put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await server.put(`/api/weights/${date}`).send({ kg: 80 })
  const list = `/api/weights?from=2026-10-01&to=${date}`
  const today = renderHook(() => [usePageData<DiaryDay>(diary), usePageData<Energy>(energy), usePageData(list)] as const)
  await waitFor(() => expect(today.result.current.map((page) => page.data !== undefined)).toEqual([true, true, true]))
  const saveAndRead = async (change: () => Promise<unknown>) => {
    forgetReads()
    await act(async () => void (await today.result.current[0].save(change())))
    await act(() => today.result.current[1].reload())
    await act(() => today.result.current[2].reload())
    await later()
    expect(reads().toSorted()).toEqual([diary, energy, list].toSorted())
  }
  await saveAndRead(() => api.send(lunch()))
  const { id } = today.result.current[0].data!.meals.flatMap((meal) => meal.entries)[0]
  await saveAndRead(() => api.send(writes.changeEntry({ id }, { meal: 'dinner', name: 'Soup', nutrients: { kcal: 333.3, protein: 7.77 } })))
  await saveAndRead(() => api.send(writes.weighIn({ date }, 80.4)))
  await saveAndRead(() => api.send(writes.dayComplete({ date }, true)))
  await saveAndRead(() => api.send(writes.deleteEntry({ id })))
})

test('a tap while the day is being read again, then the next day opened: the copy of the first has the tap', async () => {
  const { server, reads, forgetReads, later } = await setup()
  const page = renderHook(({ url }) => usePageData<{ note: string }>(url), { initialProps: { url: day } })
  await waitFor(() => expect(page.result.current.data?.note).toBe(''))
  forgetReads()
  act(() => page.result.current.reload())
  let saved: Promise<boolean>
  act(() => void (saved = page.result.current.save(writes.dayNote({ date }, 'set'), { reload: false })))
  page.rerender({ url: '/api/days/2026-11-03' })
  await act(async () => void (await saved))
  await later()
  expect(reads()).toEqual([day, '/api/days/2026-11-03', '/api/days/2026-11-03', day])
  expect((await server.get(day)).body.note).toBe('set')
})

test('a queue sent when the app starts: the day its food was logged on is read again, though no page opens it', async () => {
  const { server, reads, forgetReads, goOffline, goOnline, later } = await setup()
  const me = await showTestPerson(server)
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  const copies = await caches.open(`api-${me.id}`)
  const list = `/api/weights?from=2026-10-01&to=${date}`
  for (const url of [diary, energy, day, '/api/days/2026-11-01/diary', list])
    await copies.put(new Request(`https://app.test${url}`), Response.json((await server.get(url)).body))
  goOffline()
  await api.send(lunch())
  await resetQueue({ keepSaved: true }) // the app starts again
  await later()
  forgetReads()
  goOnline()
  await flush()
  await later()
  expect(reads()).toEqual([diary])
})

test('a copy that could not be read again is tried again, and once the connection is back', async () => {
  const { reads, forgetReads, goOffline, goOnline, later } = await setup()
  await api.get(day)
  await api.send(writes.dayNote({ date }, 'a'))
  goOffline()
  await later()
  goOnline()
  forgetReads()
  await later()
  expect(reads()).toEqual([])
  await later(30_000)
  expect(reads()).toEqual([day])

  await api.send(writes.dayNote({ date }, 'b'))
  goOffline()
  await later()
  goOnline()
  forgetReads()
  window.dispatchEvent(new Event('online'))
  await later()
  expect(reads()).toEqual([day])
})

/** Reads (GET) of failing are lost on the way until restored. */
function loseReads(failing: string) {
  const through = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'GET' && url === failing) throw new TypeError('Failed to fetch')
    return through(url, init)
  })
  return () => vi.stubGlobal('fetch', through)
}

test('the energy could not be read after food was logged, though the diary was: its copy is read again', async () => {
  const { server, reads, forgetReads, later } = await setup()
  await server.put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
  await server.put(`/api/weights/${date}`).send({ kg: 80 })
  await api.get(diary)
  await api.get(energy)
  const restore = loseReads(energy)
  await api.send(lunch())
  await api.get(diary) // (now nothing laid over the two changes the energy: the diary has the food)
  await api.get(energy)
  restore()
  forgetReads()
  await later()
  expect(reads()).toEqual([energy])
  expect(seenAnswers().get(energy)).toMatchObject({ eaten: { kcal: 640 } })
  await later(60_000)
  expect(reads()).toEqual([energy])
})

test('a change that needs the connection, its page then answered with the copy from before: read again', async () => {
  const { server, reads, forgetReads, later } = await setup()
  const page = renderHook(() => usePageData<{ note: string }>(day))
  await waitFor(() => expect(page.result.current.data?.note).toBe(''))
  const restore = loseReads(day)
  await act(
    async () =>
      void (await page.result.current.save(
        server
          .put(`${day}/note`)
          .send({ note: 'x' })
          .then(() => undefined),
      )),
  )
  await later(0)
  page.unmount()
  restore()
  forgetReads()
  await later(33_000)
  expect(reads()).toEqual([day])
})

/** Reads (GET) of a url wait until release; their answer is what the server had when asked. */
function holdReads(held: string) {
  const through = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  let waiting = 0
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const answer = await through(url, init)
    if ((init?.method ?? 'GET') === 'GET' && url === held) {
      waiting++
      await released
    }
    return answer
  })
  return { waiting: () => waiting, letOthersThrough: () => vi.stubGlobal('fetch', through), release: () => release() }
}

test('a slow read for the copy, answered after a page has read a newer day: the newer one is kept', async () => {
  const { later, goOffline } = await setup()
  await api.get(day)
  await api.send(writes.dayNote({ date }, 'a'))
  const slow = holdReads(day)
  await later()
  expect(slow.waiting()).toBe(1) // on its way, with 'a'
  slow.letOthersThrough()
  await api.send(writes.dayNote({ date }, 'b'))
  await api.get(day)
  await later()
  slow.release()
  await later(60_000)
  goOffline()
  expect(await api.get(day)).toMatchObject({ note: 'b' })
})

test("the next person's change while the copies still wait for the one before: it counts", async () => {
  const { reads, forgetReads, later } = await setup()
  await api.get(day)
  await api.send(writes.dayNote({ date }, 'a'))
  const slow = holdReads(diary)
  const read = api.get(diary)
  await later() // the copies are to be looked at, once this read is answered
  slow.letOthersThrough()
  forgetKept() // (person-data.ts, when another person's data is shown)
  setActivePerson({ id: 'bea-id' } as Me)
  const toServer = globalThis.fetch // (it knows no Bea: her requests go without her name)
  vi.stubGlobal('fetch', (url: string, init: RequestInit = {}) => {
    const { 'X-Pumpernickel-Person': _, ...headers } = (init.headers ?? {}) as Record<string, string>
    return toServer(url, { ...init, headers })
  })
  await api.get(day)
  await api.send(writes.dayNote({ date }, 'b'))
  forgetReads()
  slow.release()
  await read.catch(() => {})
  await later()
  expect(reads()).toEqual([day])
})

test("what one person's changes left behind is not read for whoever uses the app next", async () => {
  const { reads, forgetReads, later } = await setup()
  copyBehind(day)
  await later()
  expect(reads()).toEqual([day])
  forgetReads()
  copyBehind(day)
  forgetKept() // (person-data.ts, when another person's data is shown)
  await later()
  copyBehind(diary)
  await later()
  expect(reads()).toEqual([diary])
})

test('a setting taken back offline, sent once another page is open: the Training day is read again', async () => {
  const { server, reads, forgetReads, goOffline, goOnline, later } = await setup()
  await server.post('/api/exercises').send({ name: 'Bench', groupIds: [] })
  await server.post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '8', notes: '', optional: false })
  await api.send(writes.setting({ date, exerciseId: 1 }, 5))
  await api.get(day)
  await later()
  goOffline()
  await api.send(writes.setting({ date, exerciseId: 1 }, null))
  goOnline()
  forgetReads()
  await flush()
  await later()
  expect(reads()).toEqual([day])
  expect(seenAnswers().get(day)).toMatchObject({ entries: [{ setting: null }] })
})
