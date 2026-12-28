// Food packs (pack.ts): a foods.db filled from a country's packs answers as the one the import made.
import { createReadStream, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import request from 'supertest'
import { readBls } from './bls.ts'
import { foodCountry } from './countries.ts'
import { createFoods } from './database-writer.ts'
import { importFoods } from './import.ts'
import { emptyOffStats, readOffCsv, readOffProducts } from './off-export.ts'
import { packEnd, packFood, packStart, readPack, type PackAbout } from './pack.ts'
import type { RefFood } from '../../shared/food-data/item.ts'
import { testApp } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const offSample = join(fixtures, 'off-sample.csv.gz')

let dir: string
beforeAll(() => (dir = mkdtempSync(join(tmpdir(), 'pack-'))))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

async function collect<T>(items: AsyncIterable<T>) {
  const all: T[] = []
  for await (const item of items) all.push(item)
  return all
}

const about = (source: PackAbout['source'], country?: string): PackAbout => ({ source, country, made: '2026-12-28', version: `${source} of the test` })

/** The text of a pack, cut into pieces that end anywhere, as a download brings it. */
async function* pieces(text: string, size = 700) {
  for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size)
}

const oats: RefFood = {
  source: 'usda',
  refId: '173904',
  name: 'Oats, "rolled"\n',
  brand: null,
  unit: 'g',
  nutrients: { kcal: 379, protein: 13.15, carbs: 57.6, sugar: 0.99, fat: 6.52, saturatedFat: 0, fibre: 10.1, salt: null },
  alcohol: null,
  quantity: null,
  packageAmount: null,
  servingName: null,
  servingAmount: null,
  portions: [{ name: '1 cup', amount: 81 }],
  popularity: 3,
  countries: ['United States'],
  nutriscore: null,
}
const text = (foods: RefFood[], of: PackAbout) => packStart(of) + foods.map(packFood).join('') + packEnd(foods.length)

test('a food comes out of a pack as it went in, and the pack says what it is', async () => {
  const pack = await readPack(pieces(text([oats], about('usda')), 7))
  expect(pack.about).toEqual(about('usda'))
  expect(await collect(pack.foods)).toEqual([oats])
})

test('a pack cut off, or of another format, is refused', async () => {
  const whole = text([oats, { ...oats, refId: '2' }], about('usda'))
  const cut = await readPack(pieces(whole.slice(0, whole.lastIndexOf('\n', whole.length - 2) + 1)))
  await expect(collect(cut.foods)).rejects.toThrow('The food pack is incomplete.')
  await expect(readPack(pieces(whole.replace('"pack":1', '"pack":2')))).rejects.toThrow('The food pack has format 2, this app reads 1.')
  await expect(readPack(pieces('<!doctype html><p>Not found'))).rejects.toThrow('This is not a food pack.')
})

test('one pass over the export gives each country the products its own import keeps', async () => {
  const countries = [foodCountry('DE'), foodCountry('FR')]
  const stats = emptyOffStats()
  const together = await collect(readOffProducts(createReadStream(offSample), countries, stats))
  for (const country of countries) {
    const alone = await collect(readOffCsv(createReadStream(offSample), country))
    expect(together.filter((entry) => entry.country === country).map((entry) => entry.food)).toEqual(alone)
  }
  expect(stats).toMatchObject({ lines: 13, kept: 12 })
})

test("a foods.db filled from Germany's two packs answers as the imported one", async () => {
  const imported = join(dir, 'imported.db')
  await importFoods({ out: imported, bls: join(fixtures, 'bls-sample.zip'), off: offSample, minRows: { bls: 1, off: 1 }, log: () => {} })

  const packs = [
    text(await collect(readBls(join(fixtures, 'bls-sample.zip'), join(dir, 'sheet'))), about('bls')),
    text(await collect(readOffCsv(createReadStream(offSample), foodCountry('DE'))), about('off', 'DE')),
  ]
  const unpacked = join(dir, 'unpacked.db')
  const db = new DatabaseSync(unpacked)
  const foods = createFoods(db)
  for (const pack of packs) for await (const food of (await readPack(pieces(pack))).foods) foods.add(food)
  foods.finish({ country: 'DE' })
  db.close()

  const offline = (async () => Response.error()) as typeof fetch
  const { app: server } = await testApp({ dbPath: imported, fetch: offline })
  const { app: device } = await testApp({ dbPath: unpacked, fetch: offline })
  const searches = ['milch', 'Apfel', 'käse', 'müsli', 'haferflocken', 'ei', 'mozzarella', 'bio', 'brot roh', 'a', 'nutella 400']
  const paths = [...searches.map((q) => `/api/foods/search?q=${encodeURIComponent(q)}`), '/api/foods/barcode/0021200001741', '/api/foods/ref/bls:C133000']
  let found = 0
  for (const path of paths) {
    const expected = await request(server).get(path)
    const answered = await request(device).get(path)
    expect([path, answered.status, answered.body]).toEqual([path, expected.status, expected.body])
    found += (expected.body.generic?.length ?? 0) + (expected.body.products?.length ?? 0)
  }
  expect(found).toBeGreaterThan(5) // (the searches do find some of the samples' 21 foods)
})
