import { askToKeepData } from './keep-data.ts'

const chrome = 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36'
const firefox = 'Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'
const firefoxOnIphone =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/146.0 Mobile/15E148 Safari/605.1.15'

test.each([
  ['a browser that decides by itself is asked', chrome, false, 1],
  ['so is Firefox on an iPhone', firefoxOnIphone, false, 1],
  ['not one that keeps the data already', chrome, true, 0],
  ['not Firefox, which would ask the person out of the blue', firefox, false, 0],
])('%s', async (_name, userAgent, already, times) => {
  const persist = vi.fn(async () => true)
  await askToKeepData({ userAgent, storage: { persist, persisted: async () => already } })
  expect(persist).toHaveBeenCalledTimes(times)
})

test('a browser without any of it is left alone', async () => {
  await expect(askToKeepData({ userAgent: chrome })).resolves.toBeUndefined()
})
