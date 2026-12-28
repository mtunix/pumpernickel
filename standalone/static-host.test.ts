// What the built files say for a web server (static-host.ts). (That the app runs under it: e2e/.)
import { createOffClient } from '../server/food-data/live.ts'
import { policy } from './static-host.ts'

test('the page may reach every address the look-ups ask, and no other', async () => {
  const asked = new Set<string>()
  const off = createOffClient({
    fetch: (async (url: string) => (asked.add(new URL(url).origin), Response.json({}))) as unknown as typeof fetch,
  })
  await off.product('4000000000010')
  await off.searchOther('skyr')
  expect(policy['connect-src']).toEqual(["'self'", ...asked])
})
