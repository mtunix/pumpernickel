import { act, renderHook, waitFor } from '@testing-library/react'
import { api } from './api.ts'
import { useDayData } from './day-data.ts'
import { notifySynced } from '../offline/status.ts'
import { startTestApi } from '../testing/test-api.ts'
import type { Day } from '../training/types.ts'

const monday = '/api/days/2026-11-02'
const sunday = '/api/days/2026-11-08'

/** The answers to url wait until the returned function is called. */
function holdBack(url: string) {
  const toApi = globalThis.fetch
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  vi.stubGlobal('fetch', async (asked: string, init?: RequestInit) => {
    if (asked === url && (init?.method ?? 'GET') === 'GET') await released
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
  const { result, rerender } = renderHook(({ url }) => useDayData<Day>(url), { initialProps: { url: monday } })
  rerender({ url: sunday })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-08'))
  release()
  await settle()
  expect(result.current.data?.date).toBe('2026-11-08')
})

test("never another url's answer: nothing while the new url loads", async () => {
  startTestApi()
  const { result, rerender } = renderHook(({ url }) => useDayData<Day>(url), { initialProps: { url: monday } })
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-02'))
  const release = holdBack(sunday)
  rerender({ url: sunday })
  expect(result.current.data).toBeUndefined()
  release()
  await waitFor(() => expect(result.current.data?.date).toBe('2026-11-08'))
})

test('a url never loaded on this phone, offline: failed, and nothing to show', async () => {
  startTestApi()
  vi.stubGlobal('fetch', noNetwork)
  const { result } = renderHook(() => useDayData<Day>('/api/days/2026-11-03')) // read by no other test (api.ts keeps the session's answers)
  await waitFor(() => expect(result.current.failed).toBe(true))
  expect(result.current.data).toBeUndefined()
})

test('loads again after a change sent with save; a refused one becomes the error, and it loads again too', async () => {
  const server = startTestApi()
  const { result } = renderHook(() => useDayData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))

  await act(() => result.current.save(api.put(`${monday}/note`, { note: 'Tired' })))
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
  const { result } = renderHook(() => useDayData<Day>(monday))
  await waitFor(() => expect(result.current.data?.note).toBe(''))
  await server.put(`${monday}/note`).send({ note: 'Synced' })
  act(() => notifySynced())
  await waitFor(() => expect(result.current.data?.note).toBe('Synced'))
})

test('with after, each read waits for it first (changes still being sent)', async () => {
  const server = startTestApi()
  let sent = () => {}
  const sending = new Promise<void>((resolve) => (sent = resolve))
  const { result } = renderHook(() => useDayData<Day>(monday, { after: () => sending }))
  await server.put(`${monday}/note`).send({ note: 'Sent first' })
  await settle()
  expect(result.current.data).toBeUndefined()
  sent()
  await waitFor(() => expect(result.current.data?.note).toBe('Sent first'))
})
