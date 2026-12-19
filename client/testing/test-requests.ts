// The test API's requests still on their way (client/testing/test-api.ts). test-setup.ts waits for them after each
// test, so no answer reaches a page after the test file's DOM is gone.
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
