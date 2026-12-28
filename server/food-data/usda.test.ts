import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import request from 'supertest'
import { foodCountry } from './countries.ts'
import { readMeta } from './database.ts'
import { importFoods, type ImportProgress } from './import.ts'
import type { FoodItem, RefFood } from '../../shared/food-data/item.ts'
import { englishForms } from '../../shared/food-data/normalize.ts'
import type { FoodOptions } from './foods.routes.ts'
import { csvFields, emptyUsdaStats, readUsda, usdaPortionName } from './usda.ts'
import { testApp } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, 'fixtures')
const usdaSample = join(fixtures, 'usda-sample.zip') // real rows of SR Legacy and Foundation Foods, 30 foods
const blsSample = join(fixtures, 'bls-sample.zip')
const offSample = join(fixtures, 'off-sample.csv.gz') // no product sold in the US
const quiet = () => {}
const us = foodCountry('US')
const minRows = { usda: 1, off: 0 }

let dir: string
let usDb: string // foods.db for the US: the USDA sample only
let germanDb: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'usda-'))
  usDb = join(dir, 'us.db')
  germanDb = join(dir, 'de.db')
  await importFoods({ out: usDb, country: us, usda: usdaSample, off: offSample, minRows, log: quiet })
  await importFoods({ out: germanDb, bls: blsSample, off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

async function newApp(options: FoodOptions = {}) {
  return (await testApp({ dbPath: usDb, envCountry: 'US', fetch: offline, ...options })).app
}

async function readSample() {
  const stats = emptyUsdaStats()
  const foods: RefFood[] = []
  for await (const food of readUsda([usdaSample], stats)) foods.push(food)
  return { foods, stats, byId: (id: string) => foods.find((food) => food.refId === id) }
}

function metaOf(path: string) {
  const db = new DatabaseSync(path, { readOnly: true })
  const meta = readMeta(db)
  db.close()
  return meta
}

const names = (items: FoodItem[]) => items.map((item) => item.name)

describe('USDA FoodData Central import', () => {
  test('reads fdc id, English name, nutrients per 100 g and the household portions', async () => {
    const { byId } = await readSample()
    expect(byId('171688')).toEqual({
      source: 'usda',
      refId: '171688',
      name: 'Apples, raw, with skin', // without "(Includes foods for USDA's Food Distribution Program)"
      brand: null,
      unit: 'g',
      // carbohydrate by difference 13.81 minus 2.4 fibre; salt from 1 mg sodium
      nutrients: { kcal: 52, protein: 0.26, carbs: 11.41, sugar: 10.39, fat: 0.17, saturatedFat: 0.03, fibre: 2.4, salt: 0 },
      alcohol: 0,
      quantity: null,
      packageAmount: null,
      servingName: null,
      servingAmount: null,
      portions: [
        { name: '1 cup, quartered or chopped', amount: 125 },
        { name: '1 cup slices', amount: 109 },
        { name: '1 large (3-1/4" dia)', amount: 223 },
        { name: '1 medium (3" dia)', amount: 182 },
        { name: '1 small (2-3/4" dia)', amount: 149 },
        { name: '1 extra small (2-1/2" dia)', amount: 101 },
        { name: '1 NLEA serving', amount: 242 },
      ],
      popularity: 8, // 7 household portions + 1
      countries: [],
      nutriscore: null,
    })
  })

  test('energy: Atwater specific factors, else general factors, else Energy; foods without any are left out', async () => {
    const { foods, stats, byId } = await readSample()
    expect(byId('747447')!.nutrients.kcal).toBe(32) // Broccoli: 2048 = 32, 2047 = 39, 1008 = 31
    expect(byId('2257046')!.nutrients.kcal).toBe(48.33) // Oat milk: only 2047
    expect(byId('746781')!.nutrients.kcal).toBe(346) // Chorizo: only 1008
    expect(byId('2758977')).toBeUndefined() // Grapefruit (Foundation): no energy value
    expect(byId('321900')).toBeUndefined() // an older version of the broccoli: in food.csv, not in foundation_food.csv
    expect(stats).toEqual({ read: 30, withoutEnergy: 1, sameName: 2 })
    expect(foods).toHaveLength(27)
  })

  test('salt from sodium, alcohol for the kcal check, gaps stay null', async () => {
    const { byId } = await readSample()
    expect(byId('173468')!.nutrients.salt).toBe(96.9) // Salt, table: 38,758 mg sodium × 2.5
    expect(byId('168746')).toMatchObject({ name: 'Alcoholic beverage, beer, regular, all', alcohol: 3.9 })
    expect(byId('323505')!.nutrients).toMatchObject({ saturatedFat: null, sugar: 0.8 }) // Kale: NLEA sugars (1063)
    expect(byId('746781')!.nutrients).toMatchObject({ sugar: null, fibre: null })
  })

  test('portions: Foundation units in words, plain weights last, yields left out', async () => {
    const { byId } = await readSample()
    expect(byId('746773')!.portions).toEqual([
      { name: '1 cup, slices', amount: 140 },
      { name: '1 small', amount: 148 },
      { name: '1 medium', amount: 178 },
      { name: '1 large', amount: 230 },
    ])
    // "4 oz" is the first portion in the file
    expect(byId('171077')!.portions!.map((portion) => portion.name)).toEqual(['1 piece', '1 package', '4 oz'])
    expect(byId('746785')!.portions).toEqual([]) // Turkey crumbles: only a "paired cooked w" yield
  })

  test('a name in both datasets is kept once: more nutrients known wins, then Foundation Foods', async () => {
    const { foods } = await readSample()
    const ids = (name: string) => foods.filter((food) => food.name === name).map((food) => food.refId)
    expect(ids('Broccoli, raw')).toEqual(['747447']) // both complete: the Foundation food
    expect(ids('Milk, whole, 3.25% milkfat, with added vitamin D')).toEqual(['171265']) // SR Legacy knows more
  })

  test('special categories rank last: no popularity', async () => {
    const { byId } = await readSample()
    expect(byId('170744')!.popularity).toBe(0) // KFC (Fast Foods)
    expect(byId('170959')!.popularity).toBe(0) // Babyfood
  })

  test('portion names', () => {
    expect(usdaPortionName({ amount: '1', unit: 'undetermined', description: '', modifier: 'cup, chopped' })).toBe('1 cup, chopped')
    expect(usdaPortionName({ amount: '0.50', unit: 'undetermined', description: '', modifier: 'fillet' })).toBe('0.5 fillet')
    expect(usdaPortionName({ amount: '1.0', unit: 'cup', description: '', modifier: ' slices' })).toBe('1 cup, slices')
    expect(usdaPortionName({ amount: '1.0', unit: 'each', description: '', modifier: 'medium' })).toBe('1 medium')
    expect(usdaPortionName({ amount: '1.0', unit: 'each', description: '', modifier: '2-3/4" dia' })).toBe('1 each, 2-3/4" dia')
    expect(usdaPortionName({ amount: '2.0', unit: 'tablespoon', description: '', modifier: '' })).toBe('2 tablespoon')
    expect(usdaPortionName({ amount: '1.0', unit: 'paired cooked w', description: '', modifier: 'crumbles' })).toBeNull()
    expect(usdaPortionName({ amount: '', unit: 'undetermined', description: '1 slice', modifier: '' })).toBe('1 slice')
  })

  test('CSV fields: quotes, commas and quotes inside, a field going on in the next line', () => {
    expect(csvFields('"1","Apples, raw","",""')).toEqual(['1', 'Apples, raw', '', ''])
    expect(csvFields('"1","1 slice (3-1/2"" dia)",2,')).toEqual(['1', '1 slice (3-1/2" dia)', '2', ''])
    expect(csvFields('"1","starts here')).toBeNull()
    expect(csvFields('"1","starts here\nends here"')).toEqual(['1', 'starts here\nends here'])
  })

  test('a zip without SR Legacy or Foundation Foods is refused', async () => {
    await expect(readSample().then(() => readUsda([blsSample]).next())).rejects.toThrow(
      `${blsSample} holds no FoodData Central SR Legacy or Foundation Foods CSV files`,
    )
  })
})

describe('import for an English-speaking country', () => {
  test('USDA rows and OFF, no BLS; versions and rows in the meta data', async () => {
    const meta = metaOf(usDb)
    expect(meta).toMatchObject({ country: 'US', usda_rows: '27', off_rows: '0' })
    expect(meta.usda_version).toContain('usda-sample.zip')
    expect(meta.bls_rows).toBeUndefined()
  })

  test("a download without the tables read here (the USDA's server hands out an older file at times) is asked for again", async () => {
    const answers = [blsSample, blsSample, usdaSample] // (the BLS's is a zip without them)
    const asked = vi.fn(async () => {
      const file = answers[Math.min(asked.mock.calls.length, answers.length) - 1]
      return new Response(readFileSync(file), { headers: { 'last-modified': `answer ${asked.mock.calls.length}` } })
    })
    vi.stubGlobal('fetch', asked)
    onTestFinished(() => void vi.unstubAllGlobals())
    const out = join(dir, 'again.db')
    const url = 'https://fdc.nal.usda.gov/fdc-datasets/some.zip'
    expect(await importFoods({ out, country: us, usda: url, off: offSample, minRows, log: quiet })).toMatchObject({ usda: 27 })
    expect(metaOf(out).usda_version).toBe(`${url} (answer 3)`)
    expect(asked).toHaveBeenCalledTimes(3)
  })

  test('reports the USDA stage', async () => {
    const stages: ImportProgress['stage'][] = []
    const counts = await importFoods({
      out: join(dir, 'progress.db'),
      country: foodCountry('GB'),
      usda: [usdaSample],
      off: offSample,
      minRows: { usda: 1, off: 1 },
      log: quiet,
      progress: (progress) => stages.push(progress.stage),
    })
    expect(stages).toEqual(['usda', 'off', 'index', 'done'])
    expect(counts).toEqual({ bls: 0, usda: 27, off: 1 })
  })

  test('USDA only for its countries, BLS only for Germany; too few rows are refused', async () => {
    const out = join(dir, 'refused.db')
    await expect(importFoods({ out, usda: usdaSample, off: offSample, log: quiet })).rejects.toThrow(
      'USDA is only used for English-speaking food countries, not Germany (leave out --usda)',
    )
    await expect(importFoods({ out, country: us, bls: blsSample, off: offSample, log: quiet })).rejects.toThrow(
      'BLS is only used when the food country is Germany, not the United States (leave out --bls)',
    )
    await expect(importFoods({ out, country: us, usda: usdaSample, off: offSample, minRows: { off: 0 }, log: quiet })).rejects.toThrow(
      'Only 27 usda rows (expected at least 5000)',
    )
  })

  test('keep copies the USDA foods and their meta data from the current foods.db, only for the same country', async () => {
    const out = join(dir, 'keep.db')
    copyFileSync(usDb, out)
    const counts = await importFoods({ out, country: us, usda: ['keep'], off: offSample, minRows, log: quiet })
    expect(counts).toMatchObject({ usda: 27 })
    expect(metaOf(out).usda_version).toBe(metaOf(usDb).usda_version)
    const { body } = await request(await newApp({ dbPath: out }))
      .get('/api/foods/ref/usda:171688')
      .expect(200)
    expect(body.portions).toHaveLength(7)

    copyFileSync(germanDb, out)
    await expect(importFoods({ out, country: us, usda: 'keep', off: offSample, minRows, log: quiet })).rejects.toThrow(
      `${out} is for DE, not US; import usda again`,
    )
  })

  test('a foods.db from before the portions column is still read and kept', async () => {
    const out = join(dir, 'before-portions.db')
    copyFileSync(germanDb, out)
    const db = new DatabaseSync(out)
    db.exec('ALTER TABLE ref_foods DROP COLUMN portions')
    db.close()
    const app = (await testApp({ dbPath: out, fetch: offline })).app
    const search = await request(app).get('/api/foods/search?q=apfel roh').expect(200)
    expect(search.body.generic[0]).toMatchObject({ name: 'Apfel roh', portions: [] })
    await request(app).get('/api/foods/ref/bls:F110100').expect(200)
    await expect(importFoods({ out, bls: 'keep', off: offSample, minRows: { bls: 1, off: 1 }, log: quiet })).resolves.toMatchObject({
      bls: 11,
    })
  })
})

describe('search with USDA foods', () => {
  async function search(query: string) {
    const { body } = await request(await newApp())
      .get(`/api/foods/search?q=${encodeURIComponent(query)}`)
      .expect(200)
    return body
  }

  test('the generic group has the USDA foods, and the answer says so', async () => {
    const body = await search('apple raw')
    expect(body.country).toEqual({ code: 'US', name: 'the United States', generic: 'usda' })
    expect(body.databaseCountry).toEqual({ code: 'US', name: 'the United States' })
    // "apple" is the whole word of "Apples"; "Mammy-apple" doesn't start with it, "Pineapple" has it inside a word
    expect(names(body.generic)).toEqual([
      'Apples, raw, with skin',
      'Apples, raw, without skin',
      'Apples, fuji, with skin, raw',
      'Mammy-apple, (mamey), raw',
      'Pineapple, raw, all varieties',
    ])
    expect(body.generic[0]).toMatchObject({ id: 'usda:171688', source: 'usda', unit: 'g', kcalMismatch: false })
  })

  test('singular and plural find each other', async () => {
    expect(names((await search('eggs')).generic)).toEqual(['Egg, whole, raw, fresh', 'Egg, yolk, dried', 'Egg, whole, dried'])
    expect(names((await search('banana')).generic)).toEqual(['Bananas, raw', 'Pepper, banana, raw'])
    expect(names((await search('strawberries')).generic)).toEqual(['Strawberries, raw'])
    expect(names((await search('apples')).generic)).toContain('Apple juice, canned or bottled, unsweetened, without added ascorbic acid')
  })

  test('ties: foods with more household portions first, fast food and baby food last', async () => {
    // all have "chicken" and "breast" as whole words; the raw breast has 2 household portions, the roasted 3
    expect(names((await search('chicken breast')).generic)).toEqual([
      'Chicken, broilers or fryers, breast, meat only, cooked, roasted',
      'Chicken breast tenders, breaded, uncooked',
      'Chicken, broiler or fryers, breast, skinless, boneless, meat only, raw',
      'KFC, Fried Chicken, ORIGINAL RECIPE, Breast, meat and skin with breading',
    ])
    expect(names((await search('juice apple')).generic)).toEqual([
      'Apple juice, canned or bottled, unsweetened, without added ascorbic acid',
      'Babyfood, juice, apple', // shorter, but baby food
    ])
  })

  test('one food by id; status has the USDA rows', async () => {
    const { body } = await request(await newApp())
      .get('/api/foods/ref/usda:747447')
      .expect(200)
    expect(body).toMatchObject({ id: 'usda:747447', name: 'Broccoli, raw', portions: [{ name: '1 cup, chopped', amount: 76 }] })
    await request(await newApp())
      .get('/api/foods/ref/usda:1')
      .expect(404)
    const status = await request(await newApp())
      .get('/api/foods/status')
      .expect(200)
    expect(status.body).toMatchObject({
      country: { code: 'US', generic: 'usda' },
      bls: { version: null, rows: 0 },
      usda: { version: expect.stringContaining('usda-sample.zip'), rows: 27 },
      off: { rows: 0 },
    })
  })

  test('logging a USDA food copies it with its portions', async () => {
    const app = await newApp()
    await request(app).post('/api/days/2026-12-16/diary').send({ meal: 'breakfast', refId: 'usda:171287', portionName: '1 large', portionCount: 2 }).expect(201)
    const [egg] = (await request(app).get('/api/your-foods').expect(200)).body
    expect(egg).toMatchObject({ kind: 'copy', refId: 'usda:171287', name: 'Egg, whole, raw, fresh' })
    expect(egg.portions[0]).toEqual({ name: '1 large', amount: 50 })
    const day = (await request(app).get('/api/days/2026-12-16/diary').expect(200)).body
    expect(JSON.stringify(day)).toContain('"amount":100')
  })
})

describe('English word forms', () => {
  test('the part singular and plural share, and the whole-word forms', () => {
    expect(englishForms('apples')).toEqual({ stem: 'appl', forms: ['appl', 'apple', 'apples'] })
    expect(englishForms('apple')).toEqual({ stem: 'apple', forms: ['apple', 'apples', 'applees'] })
    expect(englishForms('eggs')).toEqual({ stem: 'egg', forms: ['egg', 'eggs'] })
    expect(englishForms('berries')).toEqual({ stem: 'berr', forms: ['berry', 'berrie', 'berries'] })
    expect(englishForms('cookies')).toEqual({ stem: 'cook', forms: ['cooky', 'cookie', 'cookies'] })
    expect(englishForms('pies')).toEqual({ stem: 'pie', forms: ['pie', 'pies'] }) // "p" alone would be in almost every name
    expect(englishForms('berry')).toEqual({ stem: 'berr', forms: ['berry', 'berries'] })
    expect(englishForms('tomatoes').forms).toContain('tomato')
    expect(englishForms('glass').stem).toBe('glass')
    expect(englishForms('hummus').stem).toBe('hummus')
    expect(englishForms('egg')).toEqual({ stem: 'egg', forms: ['egg', 'eggs', 'egges'] })
    expect(englishForms('7up')).toEqual({ stem: '7up', forms: ['7up'] }) // not just letters: as typed
  })
})
