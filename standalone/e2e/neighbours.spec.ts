// The address shared with other sites, as the projects of one GitHub account are (docs/reference/standalone.md,
// "Names"): everything the app keeps or holds in the browser has its name, and what is another site's stays as it was.
import { expect, food, skipSetup, test, typeFood } from './browsers.ts'

const ours = /^\.?pumpernickel(-|$)/ // (SQLite puts a dot before its folder)
const theirs = ['theme', 'person', 'shell-theirs', 'assets', 'theirs']

test("every name is the app's own, and another site's data is left alone", async ({ page, context }) => {
  await context.addInitScript(() => {
    const channels: string[] = []
    Object.assign(window, { channels })
    window.BroadcastChannel = class extends BroadcastChannel {
      constructor(name: string) {
        super(name)
        channels.push(name)
      }
    }
  })
  await page.goto('./icons/icon.svg') // (at the address, without the app)
  await page.evaluate(async () => {
    localStorage.setItem('theme', 'rye-field')
    localStorage.setItem('person', '{"id":"theirs","username":"theirs"}')
    for (const name of ['shell-theirs', 'assets']) await (await caches.open(name)).put('/theirs.js', new Response('theirs'))
    await (await navigator.storage.getDirectory()).getDirectoryHandle('theirs', { create: true })
    await new Promise((made) => (indexedDB.open('theirs').onsuccess = ({ target }) => made((target as IDBOpenDBRequest).result.close())))
  })

  await page.goto('./more/data')
  await skipSetup(page)
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => {}))
  await page.goto('./more/data')
  await page.getByRole('button', { name: /^Download \d/ }).click()
  await expect(page.getByText(/products? from Open Food Facts, as of/)).toBeVisible()
  await page.goto('./')
  await (await typeFood(page, 'Soup')).add()
  await expect(food(page, 'Soup')).toBeVisible()

  const names = await page.evaluate(async () => {
    const folders: string[] = []
    const root = (await navigator.storage.getDirectory()) as unknown as { keys: () => AsyncIterable<string> }
    for await (const name of root.keys()) folders.push(name)
    const { held = [], pending = [] } = await navigator.locks.query()
    return {
      keys: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
      databases: (await indexedDB.databases()).map(({ name }) => name!),
      caches: await caches.keys(),
      folders,
      locks: [...held, ...pending].map(({ name }) => name!),
      channels: (window as unknown as { channels: string[] }).channels,
    }
  })
  for (const [kind, found] of Object.entries(names))
    expect({ kind, names: found.filter((name) => !ours.test(name) && !theirs.includes(name)) }).toEqual({ kind, names: [] })
  // (The list is no empty one: each kind the app uses was seen.)
  for (const kind of ['keys', 'databases', 'caches', 'folders', 'locks', 'channels'] as const) expect(names[kind].some((name) => ours.test(name))).toBe(true)

  const left = await page.evaluate(async () => ({
    theme: localStorage.getItem('theme'),
    person: localStorage.getItem('person'),
    caches: await Promise.all(['shell-theirs', 'assets'].map(async (name) => (await (await caches.open(name)).keys()).length)),
  }))
  expect(left).toEqual({ theme: 'rye-field', person: '{"id":"theirs","username":"theirs"}', caches: [1, 1] })
  expect([names.folders, names.databases].every((found) => found.includes('theirs'))).toBe(true)
})
