// The foods of the app without a server as they come and go (packs.ts): the country's generic foods by themselves, its
// products when asked for, and that whatever goes wrong leaves the foods from before in use.
import { foodCountry } from '../../server/food-data/countries.ts'
import { countryOfMeta, readMeta, searchFoods } from '../../server/food-data/database.ts'
import type { FoodPacks as Manifest } from '../../server/food-data/pack.ts'
import { memoryCache, samplePacks, testTools } from '../testing/food-packs.ts'
import { FillError, type FillJob, type FillStep } from './fill.ts'
import { FoodPacks, type PackTools } from './packs.ts'
import { storeIn } from './store.ts'

const [germany, france, britain, austria] = ['DE', 'FR', 'GB', 'AT'].map((code) => foodCountry(code))

let samples: Awaited<ReturnType<typeof samplePacks>>
beforeAll(async () => {
  samples = await samplePacks()
})
afterAll(() => samples.remove())
beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}))

async function setUp(instead: Partial<PackTools> = {}, manifest: Manifest = samples.manifest) {
  const { tools, ...rest } = await testTools(samples.out, manifest, instead)
  const packs = new FoodPacks(tools)
  await packs.start()
  /** Waits until no work is under way. */
  const idle = (country = germany) => vi.waitFor(() => expect(packs.status(country).running).toBeNull(), { timeout: 5000 })
  /** The start of the app: the country's generic foods. */
  const begun = async (country = germany) => {
    await packs.follow(country)
    await idle(country)
  }
  return { tools, packs, idle, begun, ...rest }
}
const found = (packs: FoodPacks, word: string, source: 'bls' | 'usda' | 'off') => (packs.get() ? searchFoods(packs.get()!, [word], source, 5).length : 0)

/** A fill that is held where it is until told to go on. */
function heldFill(tools: () => PackTools) {
  const held = { go: () => {}, stopped: 0, started: [] as FillJob[] }
  const fill = (job: FillJob, progress: (step: FillStep) => void) => {
    held.started.push(job)
    progress({ step: 'fill', done: 2, total: 10 })
    const done = new Promise<void>((resolve) => (held.go = resolve)).then(() => tools().fill(job, progress).done)
    return { done, stop: () => void held.stopped++ }
  }
  return { held, fill }
}

test("a country's generic foods come by themselves, its products only when asked for, and go again without a download", async () => {
  const { packs, idle, begun, site, databases } = await setUp()
  expect(packs.status(germany)).toMatchObject({ list: 'reading', generic: null, products: null, offer: null })
  await begun()
  const products = { source: 'off', foods: 10, made: samples.manifest.made }
  expect(packs.status(germany)).toMatchObject({ list: 'read', generic: { source: 'bls', foods: 11 }, products: null, update: false, failed: null })
  expect(packs.status(germany).offer).toMatchObject({ ...products, bytes: expect.any(Number), room: 5200 })
  expect([found(packs, 'apfel', 'bls') > 0, found(packs, 'mozzarella', 'off')]).toEqual([true, 0])
  expect(site.asked).toHaveLength(1)

  packs.addProducts(germany)
  expect(packs.status(germany).running).toMatchObject({ what: 'products' })
  await idle()
  expect(packs.status(germany)).toMatchObject({ generic: { source: 'bls' }, products })
  expect([found(packs, 'apfel', 'bls') > 0, found(packs, 'mozzarella', 'off') > 0]).toEqual([true, true])
  expect(site.asked.map((file) => file.slice(0, 6))).toEqual(['bls-' + samples.manifest.packs[0].sha256.slice(0, 2), 'off-de']) // (the BLS was here)

  site.answer = () => Promise.reject(new TypeError('offline'))
  packs.removeProducts(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ generic: { source: 'bls' }, products: null, failed: null })
  expect(found(packs, 'mozzarella', 'off')).toBe(0)
  await vi.waitFor(() => expect(databases.files.size).toBe(1)) // the ones before are gone
})

test('a country picked anew: its own generic foods, or none, and no foods of the last one', async () => {
  const { packs, idle, begun, databases, store } = await setUp()
  await begun()
  packs.addProducts(germany)
  await idle()

  await begun(britain)
  expect(countryOfMeta(readMeta(packs.get()!))).toBe('GB')
  expect(packs.status(britain)).toMatchObject({ generic: { source: 'usda', foods: 27 }, products: null, offer: { foods: 1 } })

  await begun(france)
  expect(packs.get()).toBeNull()
  expect(packs.status(france)).toMatchObject({ generic: null, products: null, offer: { foods: 2 }, failed: null })
  await vi.waitFor(async () => expect([databases.files.size, await store.files()]).toEqual([0, []]))

  packs.addProducts(france)
  await idle(france)
  expect(packs.status(france)).toMatchObject({ generic: null, products: { foods: 2 } })
  await packs.follow(austria)
  await idle(austria)
  expect(packs.status(austria)).toMatchObject({ products: null, offer: null, list: 'read' })
})

test('products asked for while the generic foods are still coming are fetched after them', async () => {
  const { packs, idle } = await setUp()
  await packs.follow(germany)
  packs.addProducts(germany)
  await vi.waitFor(() => expect(packs.status(germany).products).not.toBeNull(), { timeout: 5000 })
  await idle()
})

test('a newer pack is offered, not fetched; asked for, it replaces the products', async () => {
  const manifest = structuredClone(samples.manifest)
  let time = Date.UTC(2026, 11, 28)
  const { packs, idle, begun, site } = await setUp({ now: () => time, manifest: async () => structuredClone(manifest) })
  await begun()
  packs.addProducts(germany)
  await idle()
  // (The same content under a new name: the sample has only one.)
  const german = manifest.packs.find(({ country }) => country === 'DE')!
  Object.assign(german, { file: 'off-de-newer.jsonl.gz', made: '2999-01-31' })
  const old = samples.manifest.packs.find(({ country }) => country === 'DE')!.file
  site.answer = (file) => (file === 'off-de-newer.jsonl.gz' ? site.fetch(`http://site/${old}`) : undefined)
  time += 2 * 60 * 60_000
  packs.status(germany)
  await vi.waitFor(() => expect(packs.status(germany).update).toBe(true))
  await packs.follow(germany)
  expect(packs.status(germany)).toMatchObject({ running: null, products: { made: samples.manifest.made } })

  packs.addProducts(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ update: false, products: { made: '2999-01-31' } })
})

test('a download that fails leaves the foods there were, says why, and is tried again when asked', async () => {
  const { packs, idle, begun, site } = await setUp()
  await begun()
  site.answer = () => new Response('gone', { status: 404 })
  packs.addProducts(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ products: null, generic: { foods: 11 }, failed: { what: 'products', problem: 'gone' } })
  expect(found(packs, 'apfel', 'bls')).toBeGreaterThan(0)
  await packs.follow(germany) // (nothing is tried by itself)
  expect(packs.status(germany).running).toBeNull()

  site.answer = undefined
  packs.addProducts(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ products: { foods: 10 }, failed: null })
})

test('without a connection: what the site offered last is still known, and nothing is lost', async () => {
  const store = storeIn(memoryCache())
  const first = await setUp({ store })
  await first.begun()
  await first.packs.close()
  const { packs, idle } = await setUp({ store, databases: first.databases, manifest: () => Promise.reject(new FillError('offline')) })
  expect(found(packs, 'apfel', 'bls')).toBeGreaterThan(0)
  expect(packs.status(germany)).toMatchObject({ list: 'read', offer: { foods: 10 }, generic: { foods: 11 } })
  packs.addProducts(germany)
  await idle()
  expect(packs.status(germany).failed).toEqual({ what: 'products', problem: 'offline' })

  const { packs: never } = await setUp({ manifest: () => Promise.reject(new FillError('offline')) })
  never.status(germany)
  await vi.waitFor(() => expect(never.status(germany)).toMatchObject({ list: 'offline', offer: null }))
})

test('too little room is said before anything is downloaded', async () => {
  let room = 1e9
  const { packs, idle, begun, site } = await setUp({ room: async () => room })
  await begun()
  room = 5000
  packs.addProducts(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ failed: { what: 'products', problem: 'noRoom' }, generic: { foods: 11 } })
  expect(site.asked).toHaveLength(1)
})

test('stopped: the work ends, what it downloaded goes, and the foods from before stay', async () => {
  const setting = await setUp()
  await setting.begun()
  const { held, fill } = heldFill(() => setting.tools)
  const packs = new FoodPacks({ ...setting.tools, fill })
  await setting.packs.close()
  await packs.start()
  packs.addProducts(germany)
  await vi.waitFor(() => expect(packs.status(germany).running).toEqual({ what: 'products', step: 'fill', done: 2, total: 10 }))
  await packs.cancel()
  expect(held.stopped).toBe(1)
  expect(packs.status(germany)).toMatchObject({ running: null, failed: null, products: null, generic: { foods: 11 } })
  held.go() // (its last word, too late)
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(packs.status(germany).products).toBeNull()
})

test('the app closed during a fill: the next start goes on without a download, a few times; during a download it says so', async () => {
  const store = storeIn(memoryCache())
  const first = await setUp({ store })
  await first.begun()
  await first.packs.close()
  const german = samples.manifest.packs.find(({ country }) => country === 'DE')!
  const bytes = new Uint8Array(await (await first.site.fetch(`http://site/${german.file}`)).arrayBuffer())
  first.site.asked.length = 0

  const { held, fill } = heldFill(() => first.tools)
  const again = () => new FoodPacks({ ...first.tools, fill })
  let packs = again()
  await packs.start()
  packs.addProducts(germany)
  /** The worker ends without a word, as in a crash: nothing is noted, its files are free. */
  const crash = () => first.databases.files.forEach((file) => (file.held = false))
  for (let started = 1; started <= 3; started++) {
    await vi.waitFor(() => expect(held.started).toHaveLength(started))
    expect(packs.status(germany).running).toMatchObject({ what: 'products' })
    await store.keep(german.file, bytes) // (downloaded)
    crash()
    packs = again()
    await packs.start()
  }
  expect(held.started).toHaveLength(3)
  expect(packs.status(germany)).toMatchObject({ running: null, failed: { what: 'products', problem: 'interrupted' }, generic: { foods: 11 } })
  packs.addProducts(germany)
  await vi.waitFor(() => expect(held.started).toHaveLength(4))
  held.go()
  await vi.waitFor(() => expect(packs.status(germany).products).toMatchObject({ foods: 10 }), { timeout: 5000 })
  expect(first.site.asked).toEqual([]) // it was there all along

  await packs.cancel()
  const { held: second, fill: fill2 } = heldFill(() => first.tools)
  await packs.close()
  packs = new FoodPacks({ ...first.tools, fill: fill2 })
  await packs.start()
  await packs.follow(britain)
  packs.addProducts(britain)
  await vi.waitFor(() => expect(second.started).toHaveLength(1))
  await packs.close()
  packs = new FoodPacks(first.tools)
  await packs.start()
  expect(packs.status(britain).running).toBeNull() // (the generic foods come again with follow)
})

test('a database that could not be opened at the start is tried again, and its products are still there', async () => {
  const first = await setUp()
  await first.begun()
  first.packs.addProducts(germany)
  await first.idle()
  await first.packs.close()
  let held = true
  const open = (id: string) => (held ? Promise.reject(new Error('held')) : first.databases.open(id))
  const { packs, idle } = await setUp({ store: first.store, databases: { ...first.databases, open } })
  expect(packs.get()).toBeNull()
  held = false
  await packs.follow(germany)
  await idle()
  expect(packs.status(germany)).toMatchObject({ generic: { foods: 11 }, products: { foods: 10 } })
})

test('the tab with the database closed during a fill: the next one goes on, however often that happens', async () => {
  const first = await setUp()
  await first.begun()
  const { held, fill } = heldFill(() => first.tools)
  await first.packs.close()
  let packs = new FoodPacks({ ...first.tools, fill })
  await packs.start()
  const german = samples.manifest.packs.find(({ country }) => country === 'DE')!
  await first.store.keep(german.file, new Uint8Array(await (await first.site.fetch(`http://site/${german.file}`)).arrayBuffer()))
  packs.addProducts(germany)
  for (let started = 1; started <= 5; started++) {
    await vi.waitFor(() => expect(held.started).toHaveLength(started))
    await packs.close()
    packs = new FoodPacks({ ...first.tools, fill })
    await packs.start()
  }
  await vi.waitFor(() => expect(held.started).toHaveLength(6))
  held.go()
  await vi.waitFor(() => expect(packs.status(germany).products).toMatchObject({ foods: 10 }), { timeout: 5000 })
})

test('asked for the same twice (two tabs, or a call sent again): done once', async () => {
  const setting = await setUp()
  await setting.begun()
  await setting.packs.close()
  const { held, fill } = heldFill(() => setting.tools)
  const packs = new FoodPacks({ ...setting.tools, fill })
  await packs.start()
  const idle = () => vi.waitFor(() => expect(packs.status(germany).running).toBeNull(), { timeout: 5000 })
  packs.addProducts(germany)
  packs.addProducts(germany)
  await vi.waitFor(() => expect(held.started).toHaveLength(1))
  held.go()
  await idle()
  packs.addProducts(germany) // (the newest are here)
  await idle()
  expect(held.started).toHaveLength(1)

  packs.removeProducts(germany)
  packs.removeProducts(germany)
  await vi.waitFor(() => expect(held.started).toHaveLength(2))
  held.go()
  await idle()
  packs.removeProducts(germany)
  await idle()
  expect(held.started).toHaveLength(2)
  expect(packs.status(germany)).toMatchObject({ generic: { foods: 11 }, products: null })
})

test('packs of a later format are not taken', async () => {
  const { packs, begun } = await setUp({ manifest: async () => ({ ...samples.manifest, format: 2 }) })
  await begun()
  expect(packs.status(germany)).toMatchObject({ list: 'newer', failed: { what: 'generic', problem: 'newer' } })
})
