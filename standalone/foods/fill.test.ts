// Filling a database from packs (fill.ts): what goes wrong with a download, and that one done is not done again.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { searchFoods } from '../../server/food-data/database.ts'
import type { FoodPack } from '../../server/food-data/pack.ts'
import { memoryCache, memoryDatabases, samplePacks, sampleSite } from '../testing/food-packs.ts'
import { fillFoods, problemOf, type FillStep } from './fill.ts'
import { storeIn } from './store.ts'

let packs: Awaited<ReturnType<typeof samplePacks>>
let german: FoodPack[]
beforeAll(async () => {
  packs = await samplePacks()
  german = packs.manifest.packs.filter(({ source, country }) => source === 'bls' || country === 'DE')
})
afterAll(() => packs.remove())

async function setUp() {
  const databases = await memoryDatabases()
  const site = sampleSite(packs.out)
  const store = storeIn(memoryCache())
  const steps: FillStep[] = []
  const fill = (stalledMs?: number) =>
    fillFoods(
      { id: 'new', country: 'DE', packs: german },
      { store, addressOf: (file) => `http://site/foods/${file}`, fetch: site.fetch, open: databases.open, progress: (step) => steps.push(step), stalledMs },
    )
  return { databases, site, store, steps, fill }
}

test('downloads each pack, fills the database and says how far it is', async () => {
  const { databases, site, steps, fill } = await setUp()
  await fill()
  const { db, held } = databases.files.get('new')!
  expect(held).toBe(false)
  expect(searchFoods(db, ['mozzarella'], 'off', 5).map(({ name }) => name)).toContain('Mozzarella 45% Fett i.Tr.')
  expect(site.asked).toEqual(german.map(({ file }) => file))
  expect(steps.at(0)).toEqual({ step: 'download', done: german[0].bytes, total: german[0].bytes })
  expect(steps.at(-1)!.step).toBe('index')
})

test.each([
  ['no connection', 'offline', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['a file that is not there', 'gone', () => new Response('Not found', { status: 404 })],
  ['a download that ends early', 'cutOff', (bytes: Uint8Array<ArrayBuffer>) => new Response(bytes.slice(0, 200))],
  [
    'a connection lost on the way',
    'cutOff',
    (bytes: Uint8Array<ArrayBuffer>) => {
      let sent = false
      const pull = (stream: ReadableStreamDefaultController) => (
        sent ? stream.error(new TypeError('network error')) : stream.enqueue(bytes.slice(0, 200)),
        (sent = true)
      )
      return new Response(new ReadableStream({ pull: (stream) => void pull(stream) }))
    },
  ],
  ['a download nothing comes from any more', 'cutOff', () => new Response(new ReadableStream({ pull: () => new Promise(() => {}) }))],
  ['another file than named', 'damaged', (bytes: Uint8Array<ArrayBuffer>) => new Response(bytes.map((byte, i) => (i === 300 ? byte ^ 1 : byte)))],
  ['a longer file than named', 'damaged', (bytes: Uint8Array<ArrayBuffer>) => new Response(new Blob([bytes, 'more']))],
] as const)('%s: says so, keeps nothing of it and makes no database', async (_, problem, answer) => {
  const { databases, site, store, fill } = await setUp()
  const [first, second] = german
  const bytes = new Uint8Array(await readFile(join(packs.out, second.file)))
  site.answer = (file) => (file === second.file ? answer(bytes) : undefined)
  const error = await fill(50).catch((error) => error)
  expect(problemOf(error)).toBe(problem)
  expect(await store.files()).toEqual([first.file])
  expect(databases.files.size).toBe(0)

  // Tried again: only what is missing is downloaded.
  site.answer = undefined
  site.asked.length = 0
  await fill()
  expect(site.asked).toEqual([second.file])
})

test('no room left, in the words of the browser or of SQLite', () => {
  expect(problemOf(new DOMException('full', 'QuotaExceededError'))).toBe('noRoom')
  expect(problemOf(Object.assign(new Error('disk I/O error'), { resultCode: 778 }))).toBe('noRoom')
  expect(problemOf(Object.assign(new Error('database or disk is full'), { resultCode: 13 }))).toBe('noRoom')
  expect(problemOf(new Error('anything'))).toBe('other')
})
