// What server/testing/test-setup.ts sets for every test file (server and client).

// A page's save 800 ms after typing (TrainingPage) and the request that checks it don't fit in vi.waitFor's own 1 s on
// a busy machine (other test runs, a Raspberry Pi): it keeps trying for 5 s, as Testing Library's waits do
// (client/testing/test-setup.ts).
test('vi.waitFor keeps trying for 5 s, not 1 s', async () => {
  const start = Date.now()
  await vi.waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(1_500))
})

test('a vi.waitFor with a time of its own keeps it', async () => {
  const start = Date.now()
  await expect(vi.waitFor(() => expect(Date.now() - start).toBeGreaterThanOrEqual(1_500), { timeout: 200 })).rejects.toThrow()
  expect(Date.now() - start).toBeLessThan(1_000)
})
