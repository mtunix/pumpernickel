import { copyFileSync, createReadStream, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import request from 'supertest'
import { readBls } from './bls.ts'
import { createFoodsWriter } from './database-file.ts'
import { importFoods } from './import.ts'
import { kcalMismatch, type FoodItem, type RefFood } from '../../shared/food-data/item.ts'
import { createOffClient } from './live.ts'
import { queryWords, searchText } from '../../shared/food-data/normalize.ts'
import { foodCountry } from './countries.ts'
import { emptyOffStats, readOffCsv } from './off-export.ts'
import { unitOf } from './off.ts'
import type { FoodOptions } from './foods.routes.ts'
import { testApp } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const blsSample = join(fixtures, 'bls-sample.zip')
const offSample = join(fixtures, 'off-sample.csv.gz')
const quiet = () => {}

let dir: string
let foodsDb: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'foods-'))
  foodsDb = join(dir, 'foods.db')
  await importFoods({ out: foodsDb, bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

async function collect<T>(foods: AsyncIterable<T>) {
  const all: T[] = []
  for await (const food of foods) all.push(food)
  return all
}

async function newApp(options: FoodOptions = {}) {
  return (await testApp({ dbPath: foodsDb, fetch: offline, ...options })).app
}

// the food country in answers, and the country foods.db was built for
const germany = { code: 'DE', name: 'Germany', generic: 'bls' }
const builtForGermany = { code: 'DE', name: 'Germany' }

const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

/** A fake fetch answering with `body` (JSON) and recording the requests. */
function fakeFetch(answer: (url: string) => { status?: number; body: unknown }) {
  const calls: { url: string; headers: Record<string, string> }[] = []
  const fetch = (async (url: string, init: RequestInit = {}) => {
    calls.push({ url, headers: init.headers as Record<string, string> })
    const { status = 200, body } = answer(url)
    return new Response(JSON.stringify(body), { status })
  }) as typeof globalThis.fetch
  return { fetch, calls }
}

const liveProduct = {
  code: '8076809513753',
  product_name: 'Barilla Pesto alla Genovese',
  product_name_de: 'Pesto alla Genovese',
  brands: 'Barilla',
  quantity: '190 g',
  product_quantity: 190,
  product_quantity_unit: 'g',
  serving_size: '1 portion (50 g)',
  serving_quantity: 50,
  nutriscore_grade: 'e',
  countries_tags: ['en:germany', 'en:italy'],
  unique_scans_n: 120,
  nutriments: {
    'energy-kcal_100g': 516,
    proteins_100g: 5.1,
    carbohydrates_100g: 6.6,
    sugars_100g: 4.2,
    fat_100g: 51,
    'saturated-fat_100g': 5.6,
    fiber_100g: 2.4,
    salt_100g: 3.1,
  },
}

describe('search text', () => {
  test('spells umlauts out, strips them, and joins neighbouring words', () => {
    expect(searchText('Müsli')).toBe('muesli musli')
    expect(searchText('Hafer Flocken, gekocht')).toBe('hafer flocken gekocht haferflocken flockengekocht')
    expect(searchText('Straße 3,5 %')).toBe('strasse 3 5')
  })

  test('an umlaut written as a letter and its dots (as some systems store names) is the umlaut', () => {
    expect(searchText('Müsli'.normalize('NFD'))).toBe('muesli musli')
    expect(queryWords('Müsli'.normalize('NFD'))).toEqual(['muesli'])
  })

  test('queries are folded the spelled-out way', () => {
    expect(queryWords('Müsli')).toEqual(['muesli'])
    expect(queryWords('  Käse-Brötchen ')).toEqual(['kaese', 'broetchen'])
    expect(queryWords('ÉCLAIR')).toEqual(['eclair'])
  })
})

describe('kcal check', () => {
  const nutrients = { kcal: 135, protein: 13.2, carbs: 0.3, sugar: 0.3, fat: 9, saturatedFat: 2.4, fibre: 0, salt: 0.4 }

  test('flags kcal more than 15 % away from 4/4/9 × macros', () => {
    expect(kcalMismatch(nutrients, null)).toBe(false)
    expect(kcalMismatch({ ...nutrients, kcal: 170 }, null)).toBe(true)
    expect(kcalMismatch({ ...nutrients, kcal: 100 }, null)).toBe(true)
  })

  test('counts fibre and alcohol, ignores small foods and unknown macros', () => {
    // Pilsner Bier from the BLS: 38 kcal, mostly from alcohol
    expect(kcalMismatch({ ...nutrients, kcal: 38, protein: 0.42, carbs: 2.22, fat: 0, fibre: 0 }, 3.88)).toBe(false)
    expect(kcalMismatch({ ...nutrients, kcal: 15, protein: 1, carbs: 4, fat: 0.1, fibre: 0.5 }, null)).toBe(false)
    expect(kcalMismatch({ ...nutrients, kcal: 500, protein: null }, null)).toBe(false)
  })
})

describe('BLS import', () => {
  test('reads code, German name and nutrients per 100 g from the zip', async () => {
    const foods = await collect(readBls(blsSample, join(dir, 'sheet.xlsx')))
    expect(foods).toHaveLength(11)
    expect(foods.find((food) => food.refId === 'E111100')).toEqual({
      source: 'bls',
      refId: 'E111100',
      name: 'Hühnerei roh',
      brand: null,
      unit: 'g',
      nutrients: { kcal: 135, protein: 13.18, carbs: 0.34, sugar: 0.34, fat: 9, saturatedFat: 2.44, fibre: 0, salt: 0.39 },
      alcohol: 0,
      quantity: null,
      packageAmount: null,
      servingName: null,
      servingAmount: null,
      popularity: null,
      countries: [],
      nutriscore: null,
    })
  })

  test('derives salt from sodium when it is missing and counts traces as 0', async () => {
    const foods = await collect(readBls(blsSample, join(dir, 'sheet.xlsx')))
    // The fixture's Vollkornbrötchen has no NACL value: 584 mg sodium × 2.5
    expect(foods.find((food) => food.refId === 'B401000')!.nutrients.salt).toBe(1.46)
    expect(foods.find((food) => food.refId === 'F110600')!.nutrients.fat).toBe(0) // "TR"
  })
})

describe('Open Food Facts import', () => {
  async function readSample(stream: Readable, allowTruncated = false, country = foodCountry('DE')) {
    const stats = emptyOffStats()
    const foods = await collect(readOffCsv(stream, country, stats, allowTruncated))
    return { foods, stats }
  }

  test('keeps products sold in Germany that have kcal (or kJ)', async () => {
    const { foods, stats } = await readSample(createReadStream(offSample))
    expect(stats).toEqual({ bytes: 12796, lines: 13, inCountry: 12, kept: 10, malformed: 0, truncated: false })
    const codes = foods.map((food) => food.refId)
    expect(codes).not.toContain('20126964') // France only
    expect(codes).not.toContain('20223360') // no energy value
    const mozzarella = foods.find((food) => food.refId === '0021200001741')!
    expect(mozzarella.nutrients.kcal).toBe(240.2) // from 1005 kJ
  })

  test('takes name, brand, unit, package and serving from the row', async () => {
    const { foods } = await readSample(createReadStream(offSample))
    expect(foods.find((food) => food.refId === '20127862')).toMatchObject({
      name: 'Apfelsaft',
      brand: 'Trimm',
      unit: 'ml',
      quantity: '1l',
      packageAmount: 1000,
      servingName: '250ml',
      servingAmount: 250,
      nutriscore: 'c',
      countries: ['Germany'],
    })
    expect(foods.find((food) => food.refId === '20283360')).toMatchObject({ brand: 'Crownfield', popularity: 215 })
  })

  test('the unit: a volume in letters of its own, not the start of a word ("1 Löffel"); litres also written out', () => {
    for (const grams of ['500 g', '1 Löffel (15 g)', '2 Löffel (30 g)', '1 lžíce (10 g)', '3 légumes (80 g)', '1,5 kg']) expect(unitOf(grams), grams).toBe('g')
    for (const millilitres of ['330 ml', '1l', '1,5 l', '6 x 0.33 L', '75 cl', '1 Liter', '0,5 Liter', '6 x 1 Litre', '2 litres', '1 Glas (0,2 l)'])
      expect(unitOf(millilitres), millilitres).toBe('ml')
    for (const none of ['', '1 Löffel', '6 Stück', '1 Lasagne', '2 literweise']) expect(unitOf(none), none).toBeNull()
  })

  test('a cut-off file fails, unless truncation is allowed (development)', async () => {
    const bytes = readFileSync(offSample)
    const cut = () => Readable.from([bytes.subarray(0, bytes.length - 3000)])
    await expect(readSample(cut())).rejects.toThrow(/unexpected end/)
    const { foods, stats } = await readSample(cut(), true)
    expect(stats.truncated).toBe(true)
    expect(foods.length).toBeGreaterThan(0)
    expect(foods.length).toBeLessThan(10)
  })
})

describe('import job', () => {
  test('refuses to replace foods.db with too few rows', async () => {
    const out = join(dir, 'refused.db')
    copyFileSync(foodsDb, out)
    const before = readFileSync(out)
    await expect(importFoods({ out, bls: blsSample, off: offSample, minRows: { bls: 1, off: 100 }, log: quiet })).rejects.toThrow(
      'Only 10 off rows (expected at least 100)',
    )
    expect(readFileSync(out).equals(before)).toBe(true)
  })

  test('by default a sanity floor of 100 OFF rows, not a big-country minimum', async () => {
    const out = join(dir, 'floor.db')
    await expect(importFoods({ out, country: foodCountry('FR'), off: offSample, log: quiet })).rejects.toThrow('Only 2 off rows (expected at least 100)')
  })

  test('refuses a big drop since the last import', async () => {
    const out = join(dir, 'drop.db')
    const writer = createFoodsWriter(out)
    writer.finish({ bls_rows: '11', off_rows: '1000' })
    await expect(importFoods({ out, bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })).rejects.toThrow(
      'Only 10 off rows, the current foods.db has 1000',
    )
  })

  test('can keep one source from the current foods.db', async () => {
    const out = join(dir, 'keep.db')
    copyFileSync(foodsDb, out)
    const counts = await importFoods({ out, bls: 'keep', off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })
    expect(counts).toEqual({ bls: 11, usda: 0, off: 10 })
  })
})

describe('food search', () => {
  test('answers three groups, generic and Germany ranked by match, then popularity', async () => {
    const { body } = await request(await newApp())
      .get('/api/foods/search?q=haferflocken')
      .expect(200)
    expect(body.databaseMissing).toBe(false)
    expect(body.yours).toEqual([])
    // Whole words first ("Hafer Flocken" by its joined words, then by the shorter name), parts of words last
    expect(body.generic.map((item: FoodItem) => item.name)).toEqual([
      'Hafer Flocken',
      'Haferflocken ungesüßt, mit Milch 3,5 % Fett und Fruchtmischung',
      'Haferflockenplätzchen',
    ])
    // Names starting with the word before the more popular "Kernige Haferflocken"; among them by scans
    expect(body.products.map((item: FoodItem) => `${item.name} (${item.popularity})`)).toEqual([
      'Haferflocken zart (7)',
      'Haferflocken (1)',
      'Kernige Haferflocken (215)',
    ])
  })

  test('items have a stable id, nutrients per 100, portions and the kcal check', async () => {
    const { body } = await request(await newApp())
      .get('/api/foods/search?q=kernige')
      .expect(200)
    expect(body.products).toEqual([
      {
        id: 'off:20283360',
        source: 'off',
        name: 'Kernige Haferflocken',
        brand: 'Crownfield',
        barcodes: ['20283360'],
        unit: 'g',
        nutrients: { kcal: 372, protein: 13.5, carbs: 58.7, sugar: 0.7, fat: 7, saturatedFat: 1.3, fibre: 10, salt: 0.02 },
        portions: [
          { name: '1 portion (40 g)', amount: 40 },
          { name: 'Package', amount: 500 },
        ],
        quantity: '500 g',
        nutriscore: 'a',
        countries: ['Belgium', 'France', 'Germany', 'Portugal', 'Spain', 'Switzerland'],
        popularity: 215,
        alcohol: null,
        kcalMismatch: false,
      },
    ])
  })

  test('umlauts can be typed, spelled out or left out', async () => {
    for (const q of ['müsli', 'muesli', 'musli', 'MÜSLI']) {
      const { body } = await request(await newApp())
        .get('/api/foods/search')
        .query({ q })
        .expect(200)
      expect(body.generic.map((item: FoodItem) => item.id)).toContain('bls:C512600')
      expect(body.products.map((item: FoodItem) => item.id)).toEqual(['off:20774998'])
    }
  })

  test('finds parts of words, brands, and short words at the start of a word', async () => {
    const app = await newApp()
    const brot = await request(app).get('/api/foods/search?q=brot').expect(200)
    expect(brot.body.generic.map((item: FoodItem) => item.name)).toEqual(['Vollkornbrötchen'])
    expect(brot.body.products.map((item: FoodItem) => item.name)).toEqual(['Roggenvollkornbrot'])
    const brand = await request(app).get('/api/foods/search?q=penny hafer').expect(200)
    expect(brand.body.products).toHaveLength(2)
    const short = await request(app).get('/api/foods/search?q=ap').expect(200)
    expect(short.body.generic.map((item: FoodItem) => item.name)).toEqual(['Apfel roh', 'Apfelsaft', 'Apfelkuchen (Sandmasse)'])
    expect(short.body.products.map((item: FoodItem) => item.name)).toEqual(['Apfelsaft'])
  })

  test('limits the groups and ignores queries under 2 letters', async () => {
    const app = await newApp()
    const { body } = await request(app).get('/api/foods/search?q=ap&limit=1').expect(200)
    expect(body.generic).toHaveLength(1)
    await request(app)
      .get('/api/foods/search?q=a')
      .expect(200, { yours: [], generic: [], products: [], databaseMissing: false, country: germany, databaseCountry: builtForGermany })
  })

  test('puts your foods first and leaves out reference foods you copied', async () => {
    const mine: FoodItem = {
      id: 'food:1',
      source: 'own',
      refId: 'bls:C133000',
      name: 'Hafer Flocken',
      brand: null,
      barcodes: [],
      unit: 'g',
      nutrients: { kcal: 350, protein: 13, carbs: 55, sugar: 1, fat: 7, saturatedFat: 1.2, fibre: 10, salt: 0 },
      portions: [],
      quantity: null,
      nutriscore: null,
      countries: [],
      popularity: null,
      alcohol: null,
      kcalMismatch: false,
    }
    const app = await newApp({ yours: { search: (query) => (query === 'hafer flocken' ? [mine] : []) } })
    const { body } = await request(app).get('/api/foods/search?q=hafer flocken').expect(200)
    expect(body.yours).toEqual([mine])
    expect(body.generic.map((item: FoodItem) => item.id)).not.toContain('bls:C133000')
  })

  test('works without foods.db', async () => {
    const app = (await testApp({ dbPath: join(dir, 'missing.db'), fetch: offline })).app
    await request(app)
      .get('/api/foods/search?q=haferflocken')
      .expect(200, { yours: [], generic: [], products: [], databaseMissing: true, country: germany, databaseCountry: null })
    await request(app).get('/api/foods/status').expect(200, { databaseMissing: true, country: germany, databaseCountry: null })
    await request(app).get('/api/foods/ref/bls:C133000').expect(404)
  })

  test('picks up a replaced foods.db without a restart', async () => {
    const path = join(dir, 'swap.db')
    copyFileSync(foodsDb, path)
    const app = await newApp({ dbPath: path })
    await request(app)
      .get('/api/foods/search?q=skyr')
      .expect(200, { yours: [], generic: [], products: [], databaseMissing: false, country: germany, databaseCountry: builtForGermany })

    const writer = createFoodsWriter(`${path}.new`)
    const skyr: RefFood = {
      source: 'bls',
      refId: 'M000001',
      name: 'Skyr',
      brand: null,
      unit: 'g',
      nutrients: { kcal: 63, protein: 11, carbs: 4, sugar: 4, fat: 0.2, saturatedFat: 0.1, fibre: 0, salt: 0.1 },
      alcohol: null,
      quantity: null,
      packageAmount: null,
      servingName: null,
      servingAmount: null,
      popularity: null,
      countries: [],
      nutriscore: null,
    }
    writer.add(skyr)
    writer.finish({ imported_at: '2026-12-01T03:00:00.000Z', bls_rows: '1', off_rows: '0' })
    renameSync(`${path}.new`, path)
    const { body } = await request(app).get('/api/foods/search?q=skyr').expect(200)
    expect(body.generic.map((item: FoodItem) => item.id)).toEqual(['bls:M000001'])

    rmSync(path)
    const gone = await request(app).get('/api/foods/search?q=skyr').expect(200)
    expect(gone.body.databaseMissing).toBe(true)
  })

  test('a name with the word only in parentheses, or starting with it as part of a word, comes later', async () => {
    const path = join(dir, 'rank.db')
    const writer = createFoodsWriter(path)
    const names = [
      'Kräuterquark (aus Magerquark)',
      'Schnittlauchquark (aus Magerquark)',
      'Speisequark Magerstufe, Magerquark < 10 % Fett i. Tr.',
      'Milchreis gesüßt, mit Milch 3,5 % Fett',
      'Milch fettarm, frisch, 1,5 % Fett, pasteurisiert',
      'Joghurt-Dip',
      'Joghurt mild, mind. 3,5 % Fett',
    ]
    names.forEach((name, i) =>
      writer.add({
        source: 'bls',
        refId: `R${i}`,
        name,
        brand: null,
        unit: 'g',
        nutrients: { kcal: 100, protein: null, carbs: null, sugar: null, fat: null, saturatedFat: null, fibre: null, salt: null },
        alcohol: null,
        quantity: null,
        packageAmount: null,
        servingName: null,
        servingAmount: null,
        popularity: null,
        countries: [],
        nutriscore: null,
      }),
    )
    writer.finish({ bls_rows: String(names.length), off_rows: '0' })
    const app = await newApp({ dbPath: path })
    const search = async (q: string) => (await request(app).get('/api/foods/search').query({ q }).expect(200)).body.generic.map((item: FoodItem) => item.name)
    expect(await search('magerquark')).toEqual([
      'Speisequark Magerstufe, Magerquark < 10 % Fett i. Tr.',
      'Kräuterquark (aus Magerquark)',
      'Schnittlauchquark (aus Magerquark)',
    ])
    expect(await search('milch')).toEqual(['Milch fettarm, frisch, 1,5 % Fett, pasteurisiert', 'Milchreis gesüßt, mit Milch 3,5 % Fett'])
    expect(await search('joghurt')).toEqual(['Joghurt mild, mind. 3,5 % Fett', 'Joghurt-Dip'])
  })

  test('status tells when and from what foods.db was built', async () => {
    const { body } = await request(await newApp())
      .get('/api/foods/status')
      .expect(200)
    expect(body).toMatchObject({
      databaseMissing: false,
      bls: { version: expect.stringContaining('bls-sample.zip'), rows: 11 },
      off: { version: expect.stringContaining('off-sample.csv.gz'), rows: 10 },
    })
    expect(body.importedAt).toMatch(/^\d{4}-\d\d-\d\dT/)
  })

  test('a broken foods.db counts as missing', async () => {
    const path = join(dir, 'broken.db')
    writeFileSync(path, 'not a database')
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { body } = await request(await newApp({ dbPath: path }))
      .get('/api/foods/search?q=apfel')
      .expect(200)
    expect(body.databaseMissing).toBe(true)
    expect(error).toHaveBeenCalledOnce()
  })
})

describe('one food', () => {
  test('by id', async () => {
    const { body } = await request(await newApp())
      .get('/api/foods/ref/bls:F110100')
      .expect(200)
    expect(body).toMatchObject({ id: 'bls:F110100', name: 'Apfel roh', unit: 'g', portions: [], barcodes: [] })
    await request(await newApp())
      .get('/api/foods/ref/bls:X999999')
      .expect(404)
  })

  test('an OFF product that is not in foods.db is looked up live', async () => {
    const { fetch } = fakeFetch(() => ({ body: { status: 1, product: liveProduct } }))
    const { body } = await request(await newApp({ fetch }))
      .get('/api/foods/ref/off:8076809513753')
      .expect(200)
    expect(body).toMatchObject({ id: 'off:8076809513753', source: 'off-live', name: 'Pesto alla Genovese' })
  })
})

describe('barcode lookup', () => {
  test('finds products in foods.db, also with leading zeros', async () => {
    const app = await newApp()
    const { body } = await request(app).get('/api/foods/barcode/20283360').expect(200)
    expect(body).toMatchObject({ id: 'off:20283360', source: 'off' })
    await request(app).get('/api/foods/barcode/0000020283360').expect(200)
  })

  test('asks your foods first', async () => {
    const mine = { id: 'food:7', source: 'own', name: 'Mein Müsli' } as FoodItem
    const app = await newApp({ yours: { search: () => [], byBarcode: (code) => (code === '20283360' ? mine : null) } })
    await request(app).get('/api/foods/barcode/20283360').expect(200, mine)
  })

  test('falls back to the live OFF API with a proper User-Agent', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: { status: 1, product: liveProduct } }))
    const { body } = await request(await newApp({ fetch }))
      .get('/api/foods/barcode/8076809513753')
      .expect(200)
    expect(body).toEqual({
      id: 'off:8076809513753',
      source: 'off-live',
      name: 'Pesto alla Genovese',
      brand: 'Barilla',
      barcodes: ['8076809513753'],
      unit: 'g',
      nutrients: { kcal: 516, protein: 5.1, carbs: 6.6, sugar: 4.2, fat: 51, saturatedFat: 5.6, fibre: 2.4, salt: 3.1 },
      portions: [
        { name: '1 portion (50 g)', amount: 50 },
        { name: 'Package', amount: 190 },
      ],
      quantity: '190 g',
      nutriscore: 'e',
      countries: ['Germany', 'Italy'],
      popularity: 120,
      alcohol: null,
      kcalMismatch: false,
    })
    expect(calls[0].url).toMatch(/^https:\/\/world\.openfoodfacts\.org\/api\/v2\/product\/8076809513753\?fields=/)
    expect(calls[0].headers['User-Agent']).toBe('Pumpernickel (+https://github.com/mtunix/pumpernickel)')
  })

  test('404 when nobody knows the barcode, with the reason when OFF could not be asked', async () => {
    const notFound = fakeFetch(() => ({ status: 404, body: { status: 0, status_verbose: 'product not found' } }))
    await request(await newApp({ fetch: notFound.fetch }))
      .get('/api/foods/barcode/4000000000001')
      .expect(404, { error: 'No product with this barcode.', databaseMissing: false, liveError: null })

    const { body } = await request(await newApp())
      .get('/api/foods/barcode/4000000000001')
      .expect(404)
    expect(body.liveError).toBe('unavailable')
    await request(await newApp())
      .get('/api/foods/barcode/12ab')
      .expect(400)
  })

  test('gives up after the timeout', async () => {
    const hanging = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(init.signal!.reason)))) as typeof fetch
    const off = createOffClient({ fetch: hanging, timeoutMs: 20 })
    const { body } = await request(await newApp({ off }))
      .get('/api/foods/barcode/4000000000001')
      .expect(404)
    expect(body.liveError).toBe('timeout')
  })
})

describe('live OFF client', () => {
  test('keeps answers 10 minutes, then forgets them; asks only for real barcodes', async () => {
    let time = 0
    const { fetch, calls } = fakeFetch(() => ({ body: { status: 1, product: liveProduct } }))
    const off = createOffClient({ fetch, now: () => time })
    await off.product('8076809513753')
    await off.product('8076809513753')
    expect(calls).toHaveLength(1)
    for (let i = 0; i < 20; i++) await off.product(String(4000000000000 + i))
    expect(off.cacheSize()).toBe(21)
    time += 11 * 60_000
    await off.product('8076809513753')
    expect(calls).toHaveLength(22)
    expect(off.cacheSize()).toBe(1) // the expired answers were dropped
    expect(await off.product('../../search?q=x')).toEqual({ item: null })
    expect(calls).toHaveLength(22)
  })
})

describe('other countries', () => {
  // As the search API answers (December 2026): the countries as `countries`, the brands with a language before each.
  const hit = { ...liveProduct, countries_tags: undefined, brands: ['xx:Barilla', 'xx:Barilla Group'] }
  const hits = [
    { ...hit, code: '1', product_name_de: undefined, product_name: 'Pesto (DE)', countries: ['en:germany'] },
    { ...hit, code: '8001', product_name_de: undefined, product_name: 'Pesto Genovese', countries: ['en:italy', 'en:san-marino'] },
    { ...hit, code: '8002', product_name: 'Pesto rosso', nutriments: {}, countries: ['en:italy'] },
  ]

  test('live OFF search without the products sold in Germany, each with its countries', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: { hits } }))
    const { body } = await request(await newApp({ fetch }))
      .get('/api/foods/search-other?q=pesto')
      .expect(200)
    expect(body.error).toBeNull()
    // the German product and the one without kcal are left out
    expect(body.items.map((item: FoodItem) => [item.id, item.name, item.brand, item.source, item.countries])).toEqual([
      ['off:8001', 'Pesto Genovese', 'Barilla', 'off-live', ['Italy', 'San Marino']],
    ])
    const url = new URL(calls[0].url)
    expect(url.origin + url.pathname).toBe('https://search.openfoodfacts.org/search')
    expect(url.searchParams.get('q')).toBe('pesto -countries:"en:germany"')
    expect(url.searchParams.get('fields')!.split(',')).toContain('countries')
  })

  test('a product found there is logged without asking OFF again, also when OFF is down by then', async () => {
    let down = false
    const { fetch, calls } = fakeFetch(() => (down ? { status: 503, body: {} } : { body: { hits } }))
    const app = await newApp({ fetch })
    const found = await request(app).get('/api/foods/search-other?q=pesto').expect(200)
    down = true
    const { body } = await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'dinner', refId: found.body.items[0].id, amount: 50 }).expect(201)
    expect(body).toMatchObject({ name: 'Pesto Genovese', amount: 50, nutrients: { kcal: 258 } })
    expect(calls).toHaveLength(1)
  })

  test('the products found are kept as the other answers are: at most 100, for 10 minutes', async () => {
    let time = 0
    const many = Array.from({ length: 50 }, (_, i) => ({ ...hits[1], code: String(8000 + i) }))
    const { fetch, calls } = fakeFetch((url) => ({ body: url.includes('/search?') ? { hits: many } : { status: 1, product: hits[1] } }))
    const off = createOffClient({ fetch, now: () => time })
    for (const query of ['pesto', 'pesto rosso', 'pesto verde']) await off.searchOther(query)
    expect(off.cacheSize()).toBe(53)
    for (let i = 0; i < 55; i++) await off.product(String(4000000000000 + i))
    expect(off.cacheSize()).toBe(100)
    await off.product('8049') // the last one found
    expect(calls).toHaveLength(3 + 55)
    time += 11 * 60_000
    await off.product('8049')
    expect(calls).toHaveLength(3 + 55 + 1)
  })

  test('logging a product OFF could not be asked for says so; one it does not know is not found', async () => {
    const reason = { error: "Open Food Facts can't be asked right now. Try again later." }
    const app = await newApp() // no network
    const item = { refId: 'off:4000000000001', amount: 50 }
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'dinner', ...item })
      .expect(404, reason)
    await request(app)
      .post('/api/recipes')
      .send({ name: 'X', ingredients: [item] })
      .expect(400, reason)
    await request(app)
      .post('/api/combos')
      .send({ name: 'X', items: [item] })
      .expect(400, reason)
    await request(app)
      .get('/api/foods/ref/off:4000000000001')
      .expect(404, { ...reason, databaseMissing: false })
    const unknown = await newApp({ fetch: fakeFetch(() => ({ status: 404, body: { status: 0 } })).fetch })
    await request(unknown)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'dinner', ...item })
      .expect(404, { error: 'This food could not be found.' })
  })

  test('keeps answers for a while and stays under the rate limit', async () => {
    const { fetch, calls } = fakeFetch(() => ({ body: { hits } }))
    const app = await newApp({ fetch })
    await request(app).get('/api/foods/search-other?q=pesto').expect(200)
    await request(app).get('/api/foods/search-other?q=pesto').expect(200)
    expect(calls).toHaveLength(1)
    for (let i = 0; i < 7; i++) await request(app).get(`/api/foods/search-other?q=pesto${i}`).expect(200)
    const { body } = await request(app).get('/api/foods/search-other?q=basilikum').expect(200)
    expect(body).toEqual({ items: [], error: 'rateLimited' })
    expect(calls).toHaveLength(8)
  })

  test('reports an error instead of failing when OFF is down', async () => {
    const down = fakeFetch(() => ({ status: 503, body: {} }))
    await request(await newApp({ fetch: down.fetch }))
      .get('/api/foods/search-other?q=pesto')
      .expect(200, { items: [], error: 'unavailable' })
    await request(await newApp())
      .get('/api/foods/search-other?q=pesto')
      .expect(200, { items: [], error: 'unavailable' })
  })
})
