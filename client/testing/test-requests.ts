// The test API's requests still on their way (client/testing/test-api.ts). test-setup.ts waits for them after each
// test, so no answer reaches a page after the test file's DOM is gone. holdRequests: a slow connection.
import { act, waitFor } from '@testing-library/react'

const inFlight = new Set<Promise<unknown>>()

export function track<T>(answer: Promise<T>) {
  inFlight.add(answer)
  answer.finally(() => inFlight.delete(answer)).catch(() => {})
  return answer
}

/** Waits until the requests (and the ones the pages start when they are answered) are done. */
export async function settleRequests() {
  for (let round = 0; round < 10 && inFlight.size; round++) {
    await Promise.allSettled([...inFlight])
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

/**
 * Keeps the requests named `METHOD url` that match waiting on their way (call it after startTestApi). release lets
 * the next one through, waiting for it to be sent and answered, and gives the page the time to take the answer.
 */
export function holdRequests(matches: (request: string) => boolean) {
  const through = globalThis.fetch
  const held: { go: () => void; answered: Promise<unknown> }[] = []
  let released = 0
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (!matches(`${init.method ?? 'GET'} ${url}`)) return through(url, init)
    let go = () => {}
    const answer = new Promise<void>((resolve) => (go = resolve)).then(() => through(url, init))
    held.push({ go, answered: answer.catch(() => {}) })
    return answer
  })
  const sent = (count: number) => waitFor(() => expect(held.length).toBeGreaterThanOrEqual(count))
  return {
    /** Waits until this many have been sent. */
    sent,
    async release() {
      await sent(++released)
      await act(async () => {
        const { go, answered } = held[released - 1]
        go()
        await answered
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
    },
  }
}
