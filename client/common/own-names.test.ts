// The app without a server on an address it shares with other sites (docs/reference/standalone.md, "Names"): what it
// keeps has its own names, and what others keep under the names it has on a server is neither read nor touched.
import type { Me } from './person.ts'
import { fakeCaches } from '../testing/test-caches.ts'

const theirs = {
  theme: 'rye-field',
  language: 'de-DE',
  units: 'imperial',
  storage: 'theirs',
  appVersion: '9.9.9',
  'check-in-dismissed': '2026-11-09',
  'legacy-settings': '{"units":"imperial"}',
  person: JSON.stringify({ id: 'theirs', username: 'someone' }),
  'person:me:units': 'imperial',
  'unanswered:1:000000000:x': '{"method":"PUT"}',
}
const me: Me = { id: 'me', username: 'me', displayName: 'Me', role: 'admin', first: true, auth: 'none', methods: [], hasPassword: false, hasPin: false }

/** The modules as this build has them at a start. */
async function start() {
  vi.stubGlobal('__OWN_NAMES__', 'pumpernickel-')
  vi.stubGlobal('__STANDALONE__', true)
  vi.resetModules()
  return {
    ...(await import('./person.ts')),
    ...(await import('./theme.ts')),
    ...(await import('./units.ts')),
    ...(await import('../i18n/index.ts')),
    ...(await import('../offline/person-data.ts')),
    ...(await import('../offline/idb.ts')),
  }
}
const left = () => Object.fromEntries(Object.keys(theirs).map((key) => [key, localStorage.getItem(key)]))

beforeEach(() => {
  localStorage.clear()
  for (const [key, value] of Object.entries(theirs)) localStorage.setItem(key, value)
})
afterEach(() => {
  localStorage.clear()
  vi.resetModules()
})

test("another site's keys in localStorage have no effect and stay as they are, and every key of ours has our name", async () => {
  const app = await start()
  expect(app.activePerson()).toBeNull()
  expect(app.getThemeId()).toBe('pumpernickel')
  expect(app.getLanguageSetting()).toBe('auto')
  expect(app.storage.keys().filter((key) => key in theirs && key !== 'storage')).toEqual([])

  app.setActivePerson(me)
  expect(app.getPersonal('units')).toBeNull()
  app.setThemeId('rye-field')
  app.setUnits('imperial')
  expect(app.storage.get('theme')).toBe('rye-field')
  const ours = Object.keys(localStorage).filter((key) => !(key in theirs))
  expect(ours.sort()).toEqual([
    'pumpernickel-person',
    'pumpernickel-person:me:theme',
    'pumpernickel-person:me:units',
    'pumpernickel-storage',
    'pumpernickel-theme',
  ])

  app.forgetPersonal('me')
  expect(app.storage.keys().sort()).toEqual(['person', 'storage', 'theme'])
  expect(left()).toEqual(theirs)
})

test("nothing of a time before there were people is looked for: another site's database and cache of those names stay", async () => {
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  await (await caches.open('api')).put(new Request('https://app.test/api/x'), new Response('theirs'))
  await new Promise((made) => (indexedDB.open('training-offline', 1).onsuccess = ({ target }) => made((target as IDBOpenDBRequest).result.close())))
  const app = await start()
  await app.showDataOf(me)
  await app.showDataOf(null)
  expect([...caches.stores.keys()]).toEqual(['api'])
  expect((await indexedDB.databases()).map(({ name }) => name)).toContain('training-offline')
  expect(app.apiCacheName('me')).toBe('pumpernickel-api-me')
  expect(app.databaseName('me')).toBe('pumpernickel-offline-me')
  expect(left()).toEqual(theirs)
})
