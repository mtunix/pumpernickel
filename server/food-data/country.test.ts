import { copyFileSync, createReadStream, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import request from 'supertest'
import { openDatabase } from '../db.ts'
import { setInstanceSetting } from '../settings/settings.ts'
import { foodCountries, foodCountry } from './countries.ts'
import { importFoodCountry } from './import-country.ts'
import { createFoodsWriter } from './database-writer.ts'
import { readMeta } from './database.ts'
import { importFoods, type ImportProgress } from './import.ts'
import type { FoodItem } from '../../shared/food-data/item.ts'
import { emptyOffStats, readOffCsv } from './off-export.ts'
import { offToRef } from './off.ts'
import type { FoodOptions } from './foods.routes.ts'
import { appWithoutLogin, testDatabase } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const blsSample = join(fixtures, 'bls-sample.zip')
const offSample = join(fixtures, 'off-sample.csv.gz')
const quiet = () => {}

let dir: string
let germanDb: string // foods.db for DE from both fixtures
let frenchDb: string // foods.db for FR: OFF only

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'food-country-'))
  germanDb = join(dir, 'de.db')
  frenchDb = join(dir, 'fr.db')
  await importFoods({ out: germanDb, bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })
  await importFoods({ out: frenchDb, country: foodCountry('fr'), off: offSample, minRows: { off: 1 }, log: quiet })
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

async function newApp(options: FoodOptions = {}) {
  const { orm } = await testDatabase()
  return appWithoutLogin(orm, { dbPath: germanDb, fetch: offline, ...options })
}

/** A fake fetch answering with `body` (JSON) and recording the URLs. */
function fakeFetch(body: unknown) {
  const urls: string[] = []
  const fetch = (async (url: string) => {
    urls.push(url)
    return new Response(JSON.stringify(body), { status: 200 })
  }) as typeof globalThis.fetch
  return { fetch, urls }
}

function metaOf(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  const meta = readMeta(db)
  db.close()
  return meta
}

const names = (items: FoodItem[]) => items.map((item) => item.name)

describe('country table', () => {
  test('codes in any case; unset or empty means Germany', () => {
    expect(foodCountry('gb')).toMatchObject({ code: 'GB', tag: 'en:united-kingdom', name: 'the United Kingdom', languages: ['en'] })
    expect(foodCountry(' Fr ').code).toBe('FR')
    expect(foodCountry().code).toBe('DE')
    expect(foodCountry('').code).toBe('DE')
  })

  test('an unknown code throws, listing the supported ones', () => {
    expect(() => foodCountry('XX')).toThrow(/^Unknown food country "XX"\. Supported: AT, AU, BE, .*DE.*, US$/)
  })

  test('every entry has an OFF tag, a name and a language; Germany has BLS, the English-speaking countries USDA', () => {
    expect(foodCountries.length).toBeGreaterThanOrEqual(30)
    for (const country of foodCountries) {
      expect(country.code).toMatch(/^[A-Z]{2}$/)
      expect(country.tag).toMatch(/^en:[a-z]+(-[a-z]+)*$/)
      expect(country.name).not.toBe('')
      expect(country.languages.length).toBeGreaterThanOrEqual(1)
    }
    expect(new Set(foodCountries.map((country) => country.code)).size).toBe(foodCountries.length)
    const generic = (source: string) => foodCountries.filter((country) => country.generic === source).map((country) => country.code)
    expect(generic('bls')).toEqual(['DE'])
    expect(generic('usda')).toEqual(['AU', 'CA', 'GB', 'IE', 'NZ', 'US'])
  })
})

describe('import for another country', () => {
  test('OFF rows by the country tag, no BLS, the country in the meta data', async () => {
    const stats = emptyOffStats()
    const foods = []
    for await (const food of readOffCsv(createReadStream(offSample), foodCountry('FR'), stats)) foods.push(food)
    // three products sold in France, one without kcal
    expect(stats).toMatchObject({ lines: 13, inCountry: 3, kept: 2 })
    expect(foods.map((food) => food.refId).sort()).toEqual(['20126964', '20283360'])

    const meta = metaOf(frenchDb)
    expect(meta).toMatchObject({ country: 'FR', off_rows: '2' })
    expect(meta.bls_rows).toBeUndefined()
    expect(metaOf(germanDb).country).toBe('DE')
  })

  test('BLS is not wanted for a country without it', async () => {
    await expect(importFoods({ out: join(dir, 'x.db'), country: foodCountry('FR'), bls: blsSample, off: offSample, log: quiet })).rejects.toThrow(
      'BLS is only used when the food country is Germany, not France (leave out --bls)',
    )
    expect(existsSync(join(dir, 'x.db'))).toBe(false)
  })

  test('keep refuses a foods.db built for another country', async () => {
    const out = join(dir, 'keep-fr.db')
    copyFileSync(germanDb, out)
    await expect(importFoods({ out, country: foodCountry('FR'), off: 'keep', minRows: { off: 1 }, log: quiet })).rejects.toThrow(
      `${out} is for DE, not FR; import off again`,
    )
    copyFileSync(frenchDb, out)
    await expect(importFoods({ out, bls: 'keep', off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })).rejects.toThrow(
      `${out} is for FR, not DE; import bls again`,
    )
  })

  test('a foods.db from before the setting counts as German, also for keep', async () => {
    const out = join(dir, 'old.db')
    copyFileSync(germanDb, out)
    const db = new DatabaseSync(out)
    db.exec("DELETE FROM meta WHERE key = 'country'")
    db.close()
    const status = await request(await newApp({ dbPath: out }))
      .get('/api/foods/status')
      .expect(200)
    expect(status.body).toMatchObject({ databaseMissing: false, databaseCountry: { code: 'DE', name: 'Germany' } })
    const search = await request(await newApp({ dbPath: out }))
      .get('/api/foods/search?q=apfel roh')
      .expect(200)
    expect(names(search.body.generic)).toContain('Apfel roh')
    await expect(importFoods({ out, bls: 'keep', off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })).resolves.toEqual({
      bls: 11,
      usda: 0,
      off: 10,
    })
  })

  test('a big drop counts only against an import for the same country', async () => {
    const out = join(dir, 'drop-other.db')
    const writer = createFoodsWriter(out)
    writer.finish({ country: 'DE', bls_rows: '7000', off_rows: '1000' })
    await importFoods({ out, country: foodCountry('FR'), off: offSample, minRows: { off: 1 }, log: quiet })
    expect(metaOf(out).country).toBe('FR')
  })

  test('reports its progress by stage', async () => {
    const stages: ImportProgress['stage'][] = []
    await importFoods({
      out: join(dir, 'progress.db'),
      bls: blsSample,
      off: offSample,
      minRows: { bls: 1, off: 1 },
      log: quiet,
      progress: (progress) => stages.push(progress.stage),
    })
    expect(stages).toEqual(['bls', 'off', 'index', 'done'])
  })
})

describe('names in the country languages', () => {
  const product = { code: '3017620422003', product_name: 'Nutella', product_name_fr: 'Nutella pâte à tartiner', 'energy-kcal_100g': 539 }

  test('prefers product_name_<lang> in the order of the languages, then product_name', () => {
    expect(offToRef(product, [], ['fr'])!.name).toBe('Nutella pâte à tartiner')
    expect(offToRef(product, [], ['nl', 'fr'])!.name).toBe('Nutella pâte à tartiner')
    expect(offToRef(product, [], ['de'])!.name).toBe('Nutella')
    expect(offToRef({ ...product, product_name_fr: '' }, [], ['fr'])!.name).toBe('Nutella')
    // without any product name: the generic name, in the country language first
    const unnamed = { code: '1234', generic_name: 'Spread', generic_name_fr: 'Pâte à tartiner' }
    expect(offToRef(unnamed, [], ['fr'])!.name).toBe('Pâte à tartiner')
    expect(offToRef(unnamed, [], ['en'])!.name).toBe('Spread')
  })
})

describe('food country setting', () => {
  test('FOOD_COUNTRY while nothing is stored, else the default; an unknown one stops the app', async () => {
    const answer = (
      await request(await newApp())
        .get('/api/foods/country')
        .expect(200)
    ).body
    expect(answer).toMatchObject({ code: 'DE', name: 'Germany', generic: 'bls', from: 'default' })
    expect(answer.countries).toContainEqual({ code: 'GB', name: 'the United Kingdom' })
    await request(await newApp({ envCountry: 'fr' }))
      .get('/api/foods/country')
      .expect(200)
      .expect((res) => expect(res.body).toMatchObject({ code: 'FR', name: 'France', generic: null, from: 'env' }))
    await expect(newApp({ envCountry: 'XX' })).rejects.toThrow(/^Unknown food country "XX"/)
  })

  test('a stored country wins over FOOD_COUNTRY; unknown codes are refused', async () => {
    const app = await newApp({ envCountry: 'FR' })
    const { body } = await request(app).put('/api/foods/country').send({ code: 'gb' }).expect(200)
    expect(body).toMatchObject({ code: 'GB', name: 'the United Kingdom', from: 'stored' })
    await request(app)
      .get('/api/foods/country')
      .expect(200)
      .expect((res) => expect(res.body.code).toBe('GB'))

    const refused = await request(app).put('/api/foods/country').send({ code: 'XX' }).expect(400)
    expect(refused.body.error).toMatch(/^Unknown food country "XX"\. Supported: /)
    await request(app).put('/api/foods/country').send({ code: '' }).expect(400)
    await request(app).put('/api/foods/country').send({}).expect(400)
    await request(app)
      .get('/api/foods/country')
      .expect(200)
      .expect((res) => expect(res.body.code).toBe('GB'))
  })

  test('the import takes --country, else the stored one, else FOOD_COUNTRY, else Germany', async () => {
    const trainingDbPath = join(dir, 'training.db')
    expect(importFoodCountry({ trainingDbPath })).toMatchObject({ country: { code: 'DE' }, from: 'default' })
    expect(importFoodCountry({ trainingDbPath, env: 'at' })).toMatchObject({ country: { code: 'AT' }, from: 'env' })
    const orm = await openDatabase(trainingDbPath)
    expect(importFoodCountry({ trainingDbPath, env: 'AT' })).toMatchObject({ from: 'env' }) // no setting yet
    await setInstanceSetting(orm.em.fork(), 'food_country', 'NL')
    await orm.close()
    expect(importFoodCountry({ trainingDbPath, env: 'AT' })).toMatchObject({ country: { code: 'NL' }, from: 'stored' })
    expect(importFoodCountry({ flag: 'be', trainingDbPath, env: 'AT' })).toMatchObject({ country: { code: 'BE' }, from: 'flag' })
    expect(() => importFoodCountry({ flag: 'XX', trainingDbPath })).toThrow(/Unknown food country "XX"/)
    expect(() => importFoodCountry({ trainingDbPath, env: 'XX' })).toThrow(/Unknown food country "XX"/)

    // a training.db from before the settings table
    const older = join(dir, 'older-training.db')
    const olderDb = new DatabaseSync(older)
    olderDb.exec('CREATE TABLE weights (date TEXT)')
    olderDb.close()
    expect(importFoodCountry({ trainingDbPath: older, env: 'AT' })).toMatchObject({ country: { code: 'AT' }, from: 'env' })

    // a training.db from before the settings were split, not yet brought up to date by the app
    const unsplit = join(dir, 'unsplit-training.db')
    const unsplitDb = new DatabaseSync(unsplit)
    unsplitDb.exec(`CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT); INSERT INTO app_settings VALUES ('food_country', '"FR"')`)
    unsplitDb.close()
    expect(importFoodCountry({ trainingDbPath: unsplit, env: 'AT' })).toMatchObject({ country: { code: 'FR' }, from: 'stored' })
  })
})

describe('foods.db for another country', () => {
  test('the search uses foods.db for the food country, and says so', async () => {
    const { body } = await request(await newApp({ dbPath: frenchDb, envCountry: 'FR' }))
      .get('/api/foods/search?q=hafer')
      .expect(200)
    expect(body.country).toEqual({ code: 'FR', name: 'France', generic: null })
    expect(body.databaseCountry).toEqual({ code: 'FR', name: 'France' })
    expect(body.generic).toEqual([])
    expect(names(body.products)).toEqual(['Kernige Haferflocken', 'Bio-hafergebäck'])
  })

  test('a foods.db built for Germany is not used when the country is France: only yours, and the mismatch', async () => {
    const mine = { id: 'food:1', source: 'own', name: 'Haferflocken (meine)' } as FoodItem
    const app = await newApp({ envCountry: 'FR', yours: { search: () => [mine], byBarcode: () => null } })
    const { body } = await request(app).get('/api/foods/search?q=haferflocken').expect(200)
    expect(body).toEqual({
      yours: [mine],
      generic: [],
      products: [],
      databaseMissing: false,
      country: { code: 'FR', name: 'France', generic: null },
      databaseCountry: { code: 'DE', name: 'Germany' },
    })
    const status = await request(app).get('/api/foods/status').expect(200)
    expect(status.body).toMatchObject({ country: { code: 'FR' }, databaseCountry: { code: 'DE' }, off: { rows: 10 } })
    await request(app).get('/api/foods/ref/bls:F110100').expect(404)
  })

  test('the barcode lookup then asks live OFF, with the country languages', async () => {
    const product = { code: '20283360', product_name: 'Kernige Haferflocken', product_name_fr: 'Flocons d’avoine', nutriments: { 'energy-kcal_100g': 372 } }
    const { fetch, urls } = fakeFetch({ status: 1, product })
    const app = await newApp({ envCountry: 'FR', fetch })
    const { body } = await request(app).get('/api/foods/barcode/20283360').expect(200)
    expect(body).toMatchObject({ source: 'off-live', name: 'Flocons d’avoine' })
    expect(new URL(urls[0]).searchParams.get('fields')).toContain('product_name_fr')
    // in Germany the same barcode comes from foods.db
    await request(await newApp({ fetch }))
      .get('/api/foods/barcode/20283360')
      .expect(200)
      .expect((res) => expect(res.body.source).toBe('off'))
  })

  test('changing the setting takes effect at once, for search and the live search of other countries', async () => {
    const { fetch, urls } = fakeFetch({ hits: [] })
    const app = await newApp({ fetch })
    const before = await request(app).get('/api/foods/search?q=haferflocken').expect(200)
    expect(before.body.products.length).toBeGreaterThan(0)

    await request(app).put('/api/foods/country').send({ code: 'CH' }).expect(200)
    const after = await request(app).get('/api/foods/search?q=haferflocken').expect(200)
    expect(after.body).toMatchObject({ products: [], country: { code: 'CH', name: 'Switzerland' }, databaseCountry: { code: 'DE' } })

    await request(app).get('/api/foods/search-other?q=pesto').expect(200)
    const url = new URL(urls[0])
    expect(url.searchParams.get('q')).toBe('pesto -countries_tags:"en:switzerland"')
    expect(url.searchParams.get('langs')).toBe('de,fr,it,en')
  })

  test('the live search of other countries leaves out the products sold in the food country', async () => {
    const nutriments = { 'energy-kcal_100g': 100 }
    const hits = [
      { code: '10000001', product_name: 'Tea', countries_tags: ['en:united-kingdom'], nutriments },
      { code: '10000002', product_name: 'Pickles', product_name_en: 'Pickles (en)', countries_tags: ['en:germany'], nutriments },
    ]
    const { fetch, urls } = fakeFetch({ hits })
    const { body } = await request(await newApp({ envCountry: 'GB', fetch }))
      .get('/api/foods/search-other?q=tea')
      .expect(200)
    expect(names(body.items)).toEqual(['Pickles (en)'])
    expect(new URL(urls[0]).searchParams.get('langs')).toBe('en')
  })
})
