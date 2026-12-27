// Each person's data on the device apart (offline/person-data.ts, common/person.ts): the offline database, the settings
// kept in localStorage, the saved API answers; the move of what a device kept before there were people to its first
// admin; signing out deleting a person's.
import { loadSettings } from '../app/app-settings.ts'
import { api } from '../common/api.ts'
import { getLanguageSetting } from '../i18n/index.ts'
import { activePerson, keptOfPerson, personalKey, putLegacyAside, type Me } from '../common/person.ts'
import { fakeCaches } from '../testing/test-caches.ts'
import { getThemeId } from '../common/theme.ts'
import { getUnits, setUnits } from '../common/units.ts'
import { databaseName, get as idbGet, legacyDatabaseName, put as idbPut } from './idb.ts'
import { offlineAnswer } from './local-data.ts'
import { deleteDataOf, forgetSavedOf, showDataOf } from './person-data.ts'
import { flush, pendingWrites, queueLoaded } from './queue.ts'
import { writes } from './writes.ts'
import { setupNeeded } from '../setup/setup-check.ts'

const person = (id: string, role: Me['role'] = 'member', first = false): Me => ({
  id,
  username: id,
  displayName: id,
  role,
  first,
  auth: 'accounts',
  methods: ['password'],
  hasPassword: true,
  hasPin: false,
})
const ann = person('ann-id', 'admin', true)
const bea = person('bea-id')

const noNetwork = (async () => {
  throw new TypeError('Failed to fetch')
}) as typeof fetch

/** A server that takes every change, noting each request's method, url and whose data it said it is for. */
function recordingServer() {
  const sent: string[] = []
  vi.stubGlobal('fetch', (async (url: string, init: RequestInit = {}) => {
    sent.push(`${init.method ?? 'GET'} ${url} ${(init.headers as Record<string, string>)['X-Pumpernickel-Person'] ?? 'nobody'}`)
    return Response.json({})
  }) as typeof fetch)
  return sent
}

/** The databases on the device (but the one of the tests that show nobody, testing/test-setup.ts). */
const databases = async () =>
  (await indexedDB.databases())
    .map((db) => db.name!)
    .filter((name) => name !== databaseName('tests'))
    .sort()

const weighIn = (kg: number) => api.send(writes.weighIn({ date: '2026-11-10' }, kg))

/** The app's one database from before there were people, with a change waiting (write: more of it) and the saved foods in it. */
async function legacyDatabase(write: { error?: string } = {}) {
  const request = indexedDB.open(legacyDatabaseName, 1)
  request.onupgradeneeded = () => {
    request.result.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
    request.result.createObjectStore('ids', { keyPath: 'temp' })
    request.result.createObjectStore('data', { keyPath: 'key' })
  }
  const db = await new Promise<IDBDatabase>((resolve) => (request.onsuccess = () => resolve(request.result)))
  const transaction = db.transaction(['queue', 'data'], 'readwrite')
  transaction.objectStore('queue').put({
    seq: 1,
    method: 'PUT',
    url: '/api/weights/2026-11-09',
    body: { kg: 79 },
    key: 'k1',
    label: 'Weigh-in',
    createdAt: '2026-11-09T07:00:00Z',
    tempIds: [],
    ...write,
  })
  transaction.objectStore('data').put({ key: 'foods', value: [{ foodId: 1, name: 'Skyr' }] })
  await new Promise((resolve) => (transaction.oncomplete = resolve))
  db.close()
}

beforeEach(async () => {
  localStorage.clear()
  for (const name of await databases()) await new Promise((resolve) => (indexedDB.deleteDatabase(name).onsuccess = resolve))
})

test('what a device kept before there were people goes to the oldest account (Me.first) only: settings, waiting changes, saved foods and answers', async () => {
  // The device as the app left it before: unprefixed settings, the database training-offline, the cache "api".
  localStorage.setItem('units', 'imperial')
  localStorage.setItem('language', 'de-DE')
  localStorage.setItem('theme', 'rye-field')
  localStorage.setItem('check-in-dismissed', '2026-11-09')
  await legacyDatabase()
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  await (await caches.open('api')).put(new Request('https://app.test/api/energy/2026-11-09'), new Response('saved'))
  vi.stubGlobal('fetch', noNetwork)

  putLegacyAside() // (at the first start of this version, when common/person.ts loads)
  expect(localStorage.getItem('units')).toBeNull()
  expect(localStorage.getItem('language')).toBe('de-DE') // the sign-in page's

  // Someone else signing in first, an admin too, gets none of it, and doesn't change what is put aside.
  await showDataOf(person('dan-id', 'admin'))
  expect(getUnits()).toBe('metric')
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  await showDataOf(bea)
  expect(getUnits()).toBe('metric')
  expect(getLanguageSetting()).toBe('de-DE') // (the device's last language until the server's arrives)
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  setUnits('metric')
  expect(await databases()).toEqual(['pumpernickel-offline-bea-id', 'pumpernickel-offline-dan-id', legacyDatabaseName])

  await showDataOf(ann)
  expect(getUnits()).toBe('imperial')
  expect(getLanguageSetting()).toBe('de-DE')
  expect(getThemeId()).toBe('rye-field')
  expect(localStorage.getItem(personalKey(ann.id, 'check-in-dismissed'))).toBe('2026-11-09')
  expect(localStorage.getItem('check-in-dismissed')).toBeNull()
  await queueLoaded()
  expect(pendingWrites().map((write) => write.url)).toEqual(['/api/weights/2026-11-09'])
  expect(await offlineAnswer('/api/your-foods')).toEqual([{ foodId: 1, name: 'Skyr' }])
  expect(await databases()).toEqual(['pumpernickel-offline-ann-id', 'pumpernickel-offline-bea-id', 'pumpernickel-offline-dan-id'])
  expect([...caches.stores.keys()]).toEqual(['api-ann-id'])
  expect(await (await caches.match('https://app.test/api/energy/2026-11-09', { cacheName: 'api-ann-id' }))!.text()).toBe('saved')

  // Once only: nothing is left, even for one said to be first again.
  await showDataOf(person('cem-id', 'admin', true))
  expect(getUnits()).toBe('metric')
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
})

test("a change the app of before kept as refused (the updated server asked for a sign-in) is sent as the first account's once they sign in", async () => {
  // The app of before, still running after the server's update, sent its waiting weigh-in and got 401 "Please sign
  // in.", which it knew only as a refusal.
  await legacyDatabase({ error: 'Please sign in.' })
  putLegacyAside()
  const sent = recordingServer()
  await showDataOf(bea) // someone else first: nothing of it is sent, nor shown as theirs
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  await showDataOf(ann)
  await queueLoaded()
  await vi.waitFor(() => expect(sent).toEqual(['PUT /api/weights/2026-11-09 ann-id']))
  await vi.waitFor(() => expect(pendingWrites()).toEqual([]))
})

test("people on one device: one's waiting changes and settings are never another's, and are there again for them", async () => {
  vi.stubGlobal('fetch', noNetwork)
  await showDataOf(ann)
  setUnits('imperial')
  await weighIn(80)
  expect(pendingWrites()).toHaveLength(1)

  await showDataOf(bea)
  expect(getUnits()).toBe('metric')
  await queueLoaded()
  expect(pendingWrites()).toEqual([])
  await weighIn(61)
  expect(pendingWrites().map((write) => write.body)).toEqual([{ kg: 61 }])

  // Online again, Bea's are sent, as hers; Ann's wait.
  const sent = recordingServer()
  await flush()
  expect(sent).toEqual(['PUT /api/weights/2026-11-10 bea-id'])

  await showDataOf(ann)
  expect(getUnits()).toBe('imperial')
  await flush()
  expect(sent).toEqual(['PUT /api/weights/2026-11-10 bea-id', 'PUT /api/weights/2026-11-10 ann-id'])
  expect(pendingWrites()).toEqual([])
})

test("what was asked for one person and is answered once another uses the app is not taken for the other's", async () => {
  await showDataOf(ann)
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  const asked: string[] = []
  vi.stubGlobal('fetch', (async (url: string, init: RequestInit = {}) => {
    asked.push(`${init.method} ${url}`)
    await released
    return Response.json(url === '/api/setup' ? { needed: true } : { units: 'imperial', language: 'de-DE' })
  }) as typeof fetch)
  const settings = loadSettings()
  const setup = setupNeeded()
  const read = api.get('/api/your-foods').catch((e: Error) => e.message)
  const change = api.put('/api/settings', { units: 'imperial' }).catch((e: Error) => e.message) // (More → Settings shows the answer)
  await vi.waitFor(() => expect(asked).toHaveLength(4))

  await showDataOf(bea)
  release()
  await settings
  expect([getUnits(), localStorage.getItem(personalKey(bea.id, 'units')), getLanguageSetting()]).toEqual(['metric', 'metric', 'auto'])
  expect(await setup).toBe(false) // the setup isn't opened for Bea
  expect([await read, await change]).toEqual(['Someone else is using the app now.', 'Someone else is using the app now.'])
})

test('switching while the queue is sent: only the change on its way still goes, the rest waits for its person', async () => {
  vi.stubGlobal('fetch', noNetwork)
  await showDataOf(ann)
  for (const kg of [80, 81, 82]) await weighIn(kg)
  let release = () => {}
  const released = new Promise<void>((resolve) => (release = resolve))
  const sent: unknown[] = []
  vi.stubGlobal('fetch', (async (_url: string, init: RequestInit = {}) => {
    sent.push(JSON.parse(init.body as string))
    await released
    return Response.json({})
  }) as typeof fetch)
  void flush()
  await vi.waitFor(() => expect(sent).toEqual([{ kg: 80 }]))
  const switched = showDataOf(bea)
  release()
  await switched
  expect(sent).toEqual([{ kg: 80 }])

  await showDataOf(ann)
  await vi.waitFor(() => expect(sent).toEqual([{ kg: 80 }, { kg: 81 }, { kg: 82 }]))
})

test('a 401 keeps the change waiting and stops sending; the same person shown again sends it', async () => {
  await showDataOf(ann)
  let answer = () => Response.json({ error: 'Please sign in.' }, { status: 401 })
  const sent: string[] = []
  vi.stubGlobal('fetch', (async (url: string, init: RequestInit = {}) => {
    sent.push(`${init.method} ${url}`)
    return answer()
  }) as typeof fetch)
  await weighIn(80) // sent, refused with 401: kept, not shown as refused
  await weighIn(81)
  expect(pendingWrites().map((write) => [write.body, write.error])).toEqual([
    [{ kg: 80 }, undefined],
    [{ kg: 81 }, undefined],
  ])
  await flush()
  expect(sent).toEqual(['PUT /api/weights/2026-11-10']) // nothing more until they are signed in again

  answer = () => Response.json({})
  await showDataOf(ann) // signed in again
  await vi.waitFor(() => expect(pendingWrites()).toEqual([]))
  expect(sent).toHaveLength(3)
})

test("a session ended elsewhere: the person's saved answers and foods go from the device, their waiting changes stay; nobody else's goes", async () => {
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  vi.stubGlobal('fetch', noNetwork)
  const foods = { key: 'foods', value: [{ foodId: 1, name: 'Skyr' }] }
  for (const someone of [bea, ann]) {
    await showDataOf(someone)
    await weighIn(70)
    await idbPut('data', foods)
    await (await caches.open(`api-${someone.id}`)).put(new Request('https://app.test/api/settings'), new Response('{}'))
  }
  await showDataOf(null) // (the 401: nobody's data shown)

  await forgetSavedOf(ann.id)
  expect([...caches.stores.keys()]).toEqual(['api-bea-id'])
  await showDataOf(ann)
  await queueLoaded()
  expect(pendingWrites().map((write) => write.body)).toEqual([{ kg: 70 }])
  expect(await idbGet('data', 'foods')).toBeUndefined()
  await showDataOf(bea)
  expect(await idbGet('data', 'foods')).toEqual(foods)
  await forgetSavedOf('nobody-id') // (a person with nothing on the device: nothing happens)
  expect(await databases()).toEqual([databaseName(ann.id), databaseName(bea.id)])
})

test("signing out deletes the person's data on the device, nobody else's", async () => {
  const caches = fakeCaches()
  vi.stubGlobal('caches', caches)
  vi.stubGlobal('fetch', noNetwork)
  for (const someone of [bea, ann]) {
    await showDataOf(someone)
    setUnits('imperial')
    await weighIn(70)
    await (await caches.open(`api-${someone.id}`)).put(new Request('https://app.test/api/settings'), new Response('{}'))
  }
  localStorage.setItem('appVersion', '0.2.0')

  await deleteDataOf(ann.id)
  expect(await databases()).toEqual([databaseName(bea.id)])
  expect([...caches.stores.keys()]).toEqual(['api-bea-id'])
  expect(Object.keys(localStorage).filter((key) => key.includes('ann-id'))).toEqual([])
  expect(localStorage.getItem(personalKey(bea.id, 'units'))).toBe('imperial')
  expect(localStorage.getItem('person')).toBeNull() // nobody is active now
  expect(localStorage.getItem('appVersion')).toBe('0.2.0') // the device's

  await showDataOf(bea)
  await queueLoaded()
  expect(pendingWrites()).toHaveLength(1)
})

test('what a module keeps of the person shown is forgotten before someone else is active, or nobody; not when the same person is shown again', async () => {
  const forgottenOf: (string | undefined)[] = []
  onTestFinished(keptOfPerson(() => void forgottenOf.push(activePerson()?.id)))
  await showDataOf(ann)
  await showDataOf({ ...ann, displayName: 'Ann A.' })
  expect(forgottenOf).toEqual([undefined])
  await showDataOf(bea)
  await showDataOf(null)
  expect(forgottenOf).toEqual([undefined, ann.id, bea.id])
})
