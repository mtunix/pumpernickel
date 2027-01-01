import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { completePastDays, diaryTotals, setDayComplete } from './diary.ts'
import { DiaryEntry, Food } from './entities.ts'
import { importFoods } from '../food-data/import.ts'
import type { FoodOptions } from '../food-data/foods.routes.ts'
import { comboById } from './combos.ts'
import { foodById } from './your-foods.ts'
import { sqliteConnection } from '../platform/orm.ts'
import { appWithoutLogin, captureQueries, firstUserEm, testApp, testDatabases } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, '..', 'food-data', 'fixtures')
let dir: string
let foodsDb: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'diary-'))
  foodsDb = join(dir, 'foods.db')
  await importFoods({
    out: foodsDb,
    bls: join(fixtures, 'bls-sample.zip'),
    off: join(fixtures, 'off-sample.csv.gz'),
    minRows: { bls: 1, off: 1 },
    log: () => {},
  })
})

afterAll(() => rmSync(dir, { recursive: true, force: true }))

const offline = (async () => {
  throw new Error('no network in tests')
}) as typeof fetch

async function newApp(options: FoodOptions = {}) {
  const { app, orm } = await testApp({ dbPath: foodsDb, fetch: offline, ...options })
  return { app, em: await firstUserEm(orm) }
}

const skyr = {
  name: 'Skyr natur',
  brand: 'Milbona',
  unit: 'g',
  nutrients: { kcal: 63, protein: 11, carbs: 4, sugar: 4, fat: 0.2, saturatedFat: 0.1, fibre: null, salt: 0.1 },
  portions: [{ name: '1 Becher', amount: 450 }],
  barcodes: ['4056489000000'],
}

describe('your foods', () => {
  test('are created with portions and barcodes, found with folded umlauts and changed in parts', async () => {
    const { app } = await newApp()
    const created = await request(app).post('/api/your-foods').send(skyr).expect(201)
    expect(created.body).toMatchObject({
      id: 'food:1',
      foodId: 1,
      source: 'own',
      kind: 'own',
      name: 'Skyr natur',
      brand: 'Milbona',
      unit: 'g',
      nutrients: skyr.nutrients,
      portions: [{ name: '1 Becher', amount: 450 }],
      barcodes: ['4056489000000'],
      favourite: false,
      archived: false,
      uses: 0,
      last: null,
      kcalMismatch: false,
    })
    await request(app)
      .post('/api/your-foods')
      .send({ name: 'Müsli Mix', unit: 'g', nutrients: { kcal: 380 } })
      .expect(201)

    for (const q of ['muesli', 'müsli', 'musli', 'mix']) {
      const { body } = await request(app).get('/api/your-foods').query({ q }).expect(200)
      expect(body.map((food: { name: string }) => food.name)).toEqual(['Müsli Mix'])
    }
    expect((await request(app).get('/api/your-foods?q=milbona').expect(200)).body).toHaveLength(1) // brand

    const changed = await request(app).put('/api/your-foods/1').send({ favourite: true }).expect(200)
    expect(changed.body).toMatchObject({ favourite: true, name: 'Skyr natur', portions: skyr.portions })
    await request(app).get('/api/your-foods/1').expect(200)
    await request(app).get('/api/your-foods/9').expect(404)
  })

  test('refuses bad input and a barcode of another food', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr).expect(201)
    const refuse = async (food: object, error: string) => expect((await request(app).post('/api/your-foods').send(food).expect(400)).body.error).toBe(error)
    await refuse({ ...skyr, name: ' ' }, 'Enter a name.')
    await refuse({ ...skyr, nutrients: { protein: 3 } }, 'Enter the kcal per 100.')
    await refuse({ ...skyr, unit: 'kg' }, 'The unit is g or ml.')
    await refuse({ ...skyr, nutrients: { kcal: -1 } }, 'kcal must be a number of 0 or more.')
    await refuse({ ...skyr, portions: [{ name: 'Löffel', amount: 0 }] }, 'Enter the amount of "Löffel".')
    await refuse({ ...skyr, barcodes: ['12ab'] }, '"12ab" is not a barcode (4 to 14 digits).')
    // the same code with a leading zero is the same barcode
    await refuse({ ...skyr, name: 'Other', barcodes: ['04056489000000'] }, 'Barcode 04056489000000 already belongs to Skyr natur.')
    expect((await request(app).get('/api/your-foods').expect(200)).body).toHaveLength(1)
  })

  test('a barcode typed with and without its leading zeros is one barcode of the food, as typed first', async () => {
    const { app } = await newApp()
    const barcodes = ['012345678905', '0012345678905', '4000', '12345678905']
    const { body } = await request(app)
      .post('/api/your-foods')
      .send({ ...skyr, barcodes })
      .expect(201)
    expect(body.barcodes).toEqual(['012345678905', '4000'])
  })

  test('a barcode an archived food has is refused saying that the food is archived (no search shows it)', async () => {
    const { app } = await newApp()
    await request(app)
      .post('/api/your-foods')
      .send({ ...skyr, archived: true })
      .expect(201)
    const other = { ...skyr, name: 'Other' }
    await request(app)
      .post('/api/your-foods')
      .send(other)
      .expect(400, { error: 'Barcode 4056489000000 already belongs to Skyr natur, which is archived (More → Foods → Archived).' })
    await request(app)
      .post('/api/your-foods')
      .set('Accept-Language', 'de')
      .send(other)
      .expect(400, { error: 'Der Barcode 4056489000000 gehört schon zu Skyr natur; das Lebensmittel ist archiviert (Mehr → Lebensmittel → Archiviert).' })
  })

  test('are deleted when never logged, else archived; archived ones can be restored', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    await request(app)
      .post('/api/your-foods')
      .send({ ...skyr, name: 'Quark', barcodes: [] })
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 150 }).expect(201)

    await request(app).delete('/api/your-foods/2').set('X-Pumpernickel', '1').expect(204)
    await request(app).delete('/api/your-foods/1').set('X-Pumpernickel', '1').expect(200, { archived: true })
    expect((await request(app).get('/api/your-foods').expect(200)).body).toEqual([])
    expect((await request(app).get('/api/your-foods?archived=1').expect(200)).body.map((f: { name: string }) => f.name)).toEqual(['Skyr natur'])
    // archived foods are left out of the search and the barcode lookup; the entry stays
    expect((await request(app).get('/api/foods/search?q=skyr').expect(200)).body.yours).toEqual([])
    expect((await request(app).get('/api/days/2026-11-10/diary').expect(200)).body.totals.kcal).toBe(94.5)

    await request(app).put('/api/your-foods/1').send({ archived: false }).expect(200)
    expect((await request(app).get('/api/foods/search?q=skyr').expect(200)).body.yours).toHaveLength(1)
  })

  test('make the "yours" search group, most used first, and answer barcode lookups first', async () => {
    const { app } = await newApp()
    await request(app)
      .post('/api/your-foods')
      .send({ ...skyr, name: 'Haferdrink', barcodes: [] })
    await request(app)
      .post('/api/your-foods')
      .send({ ...skyr, name: 'Hafer Porridge', barcodes: [] })
    await request(app).post('/api/days/2026-11-09/diary').send({ meal: 'breakfast', foodId: 2, amount: 50 })
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 2, amount: 60 })

    const { body } = await request(app).get('/api/foods/search?q=hafer').expect(200)
    expect(body.yours.map((food: { name: string }) => food.name)).toEqual(['Hafer Porridge', 'Haferdrink'])
    expect(body.yours[0]).toMatchObject({ uses: 2, lastUsed: '2026-11-10', last: { amount: 60, portionName: null } })
    expect(body.generic.length).toBeGreaterThan(0)

    await request(app)
      .put('/api/your-foods/1')
      .send({ barcodes: ['20283360'] })
      .expect(200)
    const scanned = await request(app).get('/api/foods/barcode/20283360').expect(200)
    expect(scanned.body).toMatchObject({ id: 'food:1', name: 'Haferdrink' }) // before the OFF product of that barcode
  })
})

describe('diary entries', () => {
  test('log a reference food by copying it once; the copy hides it from the other groups', async () => {
    const { app } = await newApp()
    const first = await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'breakfast', refId: 'off:20283360', portionName: '1 portion (40 g)', portionCount: 2 })
      .expect(201)
    expect(first.body).toMatchObject({
      date: '2026-11-10',
      meal: 'breakfast',
      foodId: 1,
      quick: false,
      name: 'Kernige Haferflocken',
      brand: 'Crownfield',
      amount: 80,
      unit: 'g',
      portionName: '1 portion (40 g)',
      portionCount: 2,
      nutrients: { kcal: 297.6, protein: 10.8, carbs: 46.96, sugar: 0.56, fat: 5.6, saturatedFat: 1.04, fibre: 8, salt: 0.02 },
    })
    const copy = (await request(app).get('/api/your-foods/1').expect(200)).body
    expect(copy).toMatchObject({ kind: 'copy', refId: 'off:20283360', barcodes: ['20283360'], uses: 1 })
    expect(copy.portions).toEqual([
      { name: '1 portion (40 g)', amount: 40 },
      { name: 'Package', amount: 500 },
    ])

    await request(app).post('/api/days/2026-11-11/diary').send({ meal: 'lunch', refId: 'off:20283360', amount: 50 }).expect(201)
    expect((await request(app).get('/api/your-foods').expect(200)).body).toHaveLength(1)

    const search = (await request(app).get('/api/foods/search?q=kernige').expect(200)).body
    expect(search.yours.map((food: { id: string }) => food.id)).toEqual(['food:1'])
    expect(search.products).toEqual([])
  })

  test('a copy the search does not find under Yours stands where its reference food would: what is listed is what is logged', async () => {
    const { app } = await newApp()
    const log = (date: string, amount: number) =>
      request(app).post(`/api/days/${date}/diary`).send({ meal: 'snacks', refId: 'bls:F110100', amount }).expect(201)
    await log('2026-11-09', 150)
    await log('2026-11-10', 160)
    await request(app)
      .put('/api/your-foods/1')
      .send({ name: 'Boskoop', nutrients: { kcal: 55 } })
      .expect(200)
    type Found = Record<'yours' | 'generic', { id: string; name: string }[]>
    const search = async (query: string): Promise<Found> => (await request(app).get(`/api/foods/search?q=apfel&${query}`).expect(200)).body
    const found = await search('meal=snacks&date=2026-11-11')
    expect(found.yours).toEqual([])
    expect(found.generic[0]).toMatchObject({ id: 'food:1', foodId: 1, name: 'Boskoop', nutrients: { kcal: 55 }, last: { amount: 160 } })
    expect(found.generic.slice(1).map((food) => food.name)).toEqual(['Apfelsaft', 'Apfelkuchen (Sandmasse)'])

    // Archived, it is left out of the search as every archived food is: the reference food is listed again.
    await request(app).put('/api/your-foods/1').send({ archived: true }).expect(200)
    expect((await search('')).generic[0]).toMatchObject({ id: 'bls:F110100', name: 'Apfel roh' })
  })

  test('a reference food logged by several devices at once for the first time is copied once, for all of them', async () => {
    const { app, em } = await newApp() // (only a Postgres server runs their transactions side by side)
    const log = () => request(app).post('/api/days/2026-11-10/diary').send({ meal: 'snacks', refId: 'bls:F110100', amount: 150 })
    const answers = await Promise.all([log(), log(), log(), log()])
    expect(answers.map(({ status, body }) => [status, body.foodId])).toEqual(Array(4).fill([201, answers[0].body.foodId]))
    expect(await em.count(Food)).toBe(1)
  })

  test('correcting a food changes later logs, never logged ones', async () => {
    const { app } = await newApp()
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', refId: 'bls:C133000', amount: 100 })
    await request(app)
      .put('/api/your-foods/1')
      .send({ nutrients: { kcal: 370, protein: 13.5 } })
      .expect(200)
    await request(app).post('/api/days/2026-11-11/diary').send({ meal: 'breakfast', refId: 'bls:C133000', amount: 100 })

    expect((await request(app).get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(348)
    expect((await request(app).get('/api/days/2026-11-11/diary')).body.totals).toMatchObject({ kcal: 370, protein: 13.5, fat: 0 })
  })

  test('unknown foods, meals and amounts are refused (what each rule says: rules.test.ts)', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    const post = (body: object) => request(app).post('/api/days/2026-11-10/diary').send(body)
    expect((await post({ meal: 'brunch', foodId: 1, amount: 100 }).expect(400)).body.error).toBe('Choose a meal.')
    expect((await post({ meal: 'lunch', foodId: 1 }).expect(400)).body.error).toBe('Enter the amount.')
    await post({ meal: 'lunch', foodId: 7, amount: 100 }).expect(404)
    await post({ meal: 'lunch', refId: 'bls:NOPE', amount: 100 }).expect(404)
    await request(app).post('/api/days/10.11.2026/diary').send({ meal: 'lunch', foodId: 1, amount: 1 }).expect(400)
  })

  test('a food id is a number or its digits: true, a list or an object is no food', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr).expect(201)
    const items = [{ foodId: 1, amount: 100 }]
    await request(app).post('/api/combos').send({ name: 'Morgens', items }).expect(201)
    const post = (path: string, body: object) => request(app).post(path).send(body)
    for (const id of [true, [1], { id: 1 }, null]) {
      await post('/api/days/2026-11-10/diary', { meal: 'lunch', foodId: id, amount: 100 }).expect(404, { error: 'No such food.' })
      await post('/api/combos', { name: 'X', items: [{ foodId: id, amount: 100 }] }).expect(400, { error: 'A food could not be found.' })
      await post('/api/days/2026-11-10/diary/combo', { comboId: id, meal: 'lunch' }).expect(404, { error: 'No such combo.' })
      await post('/api/days/2026-11-10/diary/combo', { comboId: 1, meal: 'lunch', items: [{ foodId: id, amount: 100 }] }).expect(400)
    }
    await post('/api/days/2026-11-10/diary', { meal: 'lunch', foodId: '1', amount: 100 }).expect(201)
  })

  test('a refused log leaves your foods as they were: no copy made, an archived one not restored', async () => {
    const { app } = await newApp()
    const refused = () => request(app).post('/api/days/2026-11-10/diary').send({ meal: 'lunch', refId: 'off:20283360', amount: -1 }).expect(400)
    const names = async (query = '') => (await request(app).get(`/api/your-foods${query}`).expect(200)).body.map((food: { name: string }) => food.name)
    await refused()
    expect(await names()).toEqual([])

    const logged = await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'lunch', refId: 'off:20283360', amount: 50 }).expect(201)
    // (its id as answered: on Postgres the refused one, undone, has used one up)
    await request(app).put(`/api/your-foods/${logged.body.foodId}`).send({ archived: true }).expect(200)
    await refused()
    expect(await names()).toEqual([])
    expect(await names('?archived=1')).toEqual(['Kernige Haferflocken'])
  })

  // A row written stays locked until its transaction ends: on Postgres two saves naming the same two foods in opposite
  // order would wait for each other.
  test('a reference food copied before is only read when it is logged again, unless its copy is archived', async () => {
    const { app, orm } = await testApp({ dbPath: foodsDb, fetch: offline })
    const log = () => request(app).post('/api/days/2026-11-10/diary').send({ meal: 'lunch', refId: 'off:20283360', amount: 50 }).expect(201)
    await log()
    const queries = captureQueries(orm)
    // (on a Postgres server the table is named with its schema: "pumpernickel_test_…"."foods")
    const updates = () => queries.filter((query) => /update (?:[`"]\w+[`"]\.)?[`"]foods[`"]/.test(query)).length
    await log()
    expect(updates()).toBe(0)
    await request(app).put('/api/your-foods/1').send({ archived: true }).expect(200)
    const before = updates()
    await log()
    expect(updates()).toBe(before + 1)
    expect((await request(app).get('/api/your-foods').expect(200)).body).toMatchObject([{ foodId: 1, archived: false }])
  })

  test('a live OFF product is copied too', async () => {
    const product = {
      code: '8001',
      product_name: 'Pesto Genovese',
      brands: 'Barilla',
      serving_size: '1 portion (50 g)',
      serving_quantity: 50,
      countries_tags: ['en:italy'],
      nutriments: { 'energy-kcal_100g': 516, proteins_100g: 5, carbohydrates_100g: 6, fat_100g: 51 },
    }
    const fetch = (async () => new Response(JSON.stringify({ status: 1, product }))) as typeof globalThis.fetch
    const { app } = await newApp({ fetch })
    const { body } = await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'dinner', refId: 'off:8001', portionName: '1 portion (50 g)' })
      .expect(201)
    expect(body).toMatchObject({ name: 'Pesto Genovese', amount: 50, portionCount: 1, nutrients: { kcal: 258, fibre: null } })
  })

  test('a quick add is stored as one, and changed in its own nutrients (the rules: rules.test.ts)', async () => {
    const { app } = await newApp()
    const { body } = await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'snacks', quick: { name: 'Kuchen bei Oma', nutrients: { kcal: 350, protein: 5 } } })
      .expect(201)
    expect(body).toMatchObject({ quick: true, foodId: null, amount: null, unit: null, name: 'Kuchen bei Oma', nutrients: { kcal: 350, protein: 5 } })
    const changed = await request(app)
      .put(`/api/diary/${body.id}`)
      .send({ nutrients: { kcal: 400 } })
      .expect(200)
    expect(changed.body).toMatchObject({ name: 'Kuchen bei Oma', nutrients: { kcal: 400, protein: 5 } })
  })

  test("a changed entry: from its own snapshot, moved to the end of its new meal; 400, 404; the day's totals after a delete", async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    const { body: entry } = await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 150 })
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'lunch', foodId: 1, amount: 100 })
    // the food changes after logging: the entry keeps its values per gram
    await request(app)
      .put('/api/your-foods/1')
      .send({ nutrients: { kcal: 100 } })
    const doubled = await request(app).put(`/api/diary/${entry.id}`).send({ amount: 300 }).expect(200)
    expect(doubled.body.nutrients).toMatchObject({ kcal: 189, protein: 33, fibre: null })

    const moved = await request(app).put(`/api/diary/${entry.id}`).send({ meal: 'lunch' }).expect(200)
    expect(moved.body).toMatchObject({ meal: 'lunch', amount: 300 })
    const day = (await request(app).get('/api/days/2026-11-10/diary')).body
    expect(day.meals[1].entries.map((e: { amount: number }) => e.amount)).toEqual([100, 300]) // moved to the end
    expect(day.meals[0].entries).toEqual([])

    await request(app).put(`/api/diary/${entry.id}`).send({ amount: 0 }).expect(400)
    await request(app).put('/api/diary/99').send({ amount: 1 }).expect(404)
    await request(app).delete(`/api/diary/${entry.id}`).set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(63)
  })

  test('the day lists the meals with their names, entries and totals', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 200 })
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'snacks', quick: { name: 'Riegel', nutrients: { kcal: 100, protein: 2.5 } } })
    await request(app)
      .put('/api/meals')
      .send([{ key: 'breakfast', name: 'Frühstück' }])
      .expect(200)

    const { body } = await request(app).get('/api/days/2026-11-10/diary').expect(200)
    expect(body.complete).toBe(false)
    expect(body.meals.map((meal: { key: string; name: string }) => `${meal.key}:${meal.name}`)).toEqual([
      'breakfast:Frühstück',
      'lunch:Lunch',
      'dinner:Dinner',
      'snacks:Snacks',
    ])
    expect(body.meals[0].entries[0]).toMatchObject({ name: 'Skyr natur', portions: skyr.portions })
    expect(body.meals[0].totals).toEqual({ kcal: 126, protein: 22, carbs: 8, sugar: 8, fat: 0.4, saturatedFat: 0.2, fibre: 0, salt: 0.2 })
    expect(body.totals).toMatchObject({ kcal: 226, protein: 24.5 })

    expect((await diaryTotals((await newApp()).em, '2026-11-09', '2026-11-10')).map((d) => d.kcal)).toEqual([0, 0])
  })

  test('feed what was eaten into the energy numbers', async () => {
    const { app, em } = await newApp()
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'snacks', quick: { name: 'Pizza', nutrients: { kcal: 800, fat: 30 } } })
    await request(app)
      .post('/api/days/2026-11-12/diary')
      .send({ meal: 'snacks', quick: { name: 'Eis', nutrients: { kcal: 200 } } })
    expect(await diaryTotals(em, '2026-11-09', '2026-11-12')).toEqual([
      { date: '2026-11-09', kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 },
      { date: '2026-11-10', kcal: 800, protein: 0, carbs: 0, fat: 30, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 },
      { date: '2026-11-11', kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 },
      { date: '2026-11-12', kcal: 200, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 },
    ])
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 })
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
    const energy = (await request(app).get('/api/energy/2026-11-10')).body
    expect(energy.eaten).toMatchObject({ kcal: 800, fat: 30 })
    expect(energy.week.eaten).toBe(1000)
  })
})

test('an entry stored above the limit of an amount before there was one: shown, moved and deleted, but no part of a combo', async () => {
  const { app, em } = await newApp()
  await request(app).post('/api/your-foods').send(skyr).expect(201)
  const { id } = (await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, amount: 100 }).expect(201)).body
  await em.nativeUpdate(DiaryEntry, { id }, { amount: 1e9, kcal: 630_000_000 })
  await request(app)
    .post('/api/combos')
    .send({ name: 'Zu viel', from: { date: '2026-11-10', meal: 'breakfast' } })
    .expect(400, { error: 'An amount is at most 100,000 g or ml.' })
  expect((await request(app).put(`/api/diary/${id}`).send({ meal: 'lunch' }).expect(200)).body).toMatchObject({ meal: 'lunch', amount: 1e9 })
  expect((await request(app).get('/api/days/2026-11-10/diary').expect(200)).body.meals[1].entries).toMatchObject([{ id, amount: 1e9 }])
  await request(app).delete(`/api/diary/${id}`).set('X-Pumpernickel', '1').expect(204)
})

describe('copying, day complete, suggestions', () => {
  test('copies a meal (also into another meal) or a whole day', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    await request(app).post('/api/days/2026-11-09/diary').send({ meal: 'breakfast', foodId: 1, portionName: '1 Becher' })
    await request(app)
      .post('/api/days/2026-11-09/diary')
      .send({ meal: 'dinner', quick: { name: 'Brot', nutrients: { kcal: 250 } } })

    const meal = await request(app).post('/api/days/2026-11-10/diary/copy').send({ from: '2026-11-09', meal: 'breakfast' }).expect(200)
    expect(meal.body.copied).toBe(1)
    expect(meal.body.day.meals[0].entries[0]).toMatchObject({ name: 'Skyr natur', amount: 450, portionName: '1 Becher', portionCount: 1, foodId: 1 })

    await request(app).post('/api/days/2026-11-10/diary/copy').send({ from: '2026-11-09', meal: 'breakfast', toMeal: 'snacks' }).expect(200)
    const day = await request(app).post('/api/days/2026-11-11/diary/copy').send({ from: '2026-11-09' }).expect(200)
    expect(day.body.copied).toBe(2)
    expect(day.body.day.totals.kcal).toBe(533.5)
    expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[3].entries).toHaveLength(1)

    const none = await request(app).post('/api/days/2026-11-10/diary/copy').send({ from: '2026-11-01', meal: 'lunch' }).expect(200)
    expect(none.body.copied).toBe(0)
    await request(app).post('/api/days/2026-11-10/diary/copy').send({ from: 'yesterday' }).expect(400)
  })

  test('a day can be marked complete and unmarked', async () => {
    const { app } = await newApp()
    await request(app).get('/api/days/2026-11-10/status').expect(200, { date: '2026-11-10', complete: false })
    await request(app).put('/api/days/2026-11-10/status').send({ complete: true }).expect(200, { date: '2026-11-10', complete: true })
    expect((await request(app).get('/api/days/2026-11-10/diary')).body.complete).toBe(true)
    await request(app).put('/api/days/2026-11-10/status').send({ complete: false }).expect(200)
    await request(app).get('/api/days/2026-11-10/status').expect(200, { date: '2026-11-10', complete: false })
    await request(app).put('/api/days/2026-11-10/status').send({ complete: 'yes' }).expect(400)
  })

  test('a day with entries is complete once it is over, unless it was unmarked after it', async () => {
    const { app, em } = await newApp()
    const log = (date: string) =>
      request(app)
        .post(`/api/days/${date}/diary`)
        .send({ meal: 'lunch', quick: { name: 'Brot', nutrients: { kcal: 200 } } })
        .expect(201)
    const complete = async (date: string) => (await request(app).get(`/api/days/${date}/status`)).body.complete
    for (const date of ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']) await log(date)
    await request(app).put('/api/days/2026-11-09/status').send({ complete: false }).expect(200) // over: stays incomplete
    await request(app).put('/api/days/2026-11-11/status').send({ complete: true }).expect(200)

    expect(await completePastDays(em, '2026-11-12')).toEqual(['2026-11-08', '2026-11-10'])
    expect(await complete('2026-11-09')).toBe(false)
    expect(await complete('2026-11-12')).toBe(false) // today
    expect(await complete('2026-11-07')).toBe(false) // nothing logged
    expect(await completePastDays(em, '2026-11-12')).toEqual([])

    // Unmarking today only takes the mark back: the day is still completed once it is over.
    await setDayComplete(em, '2026-11-12', true, '2026-11-12')
    await setDayComplete(em, '2026-11-12', false, '2026-11-12')
    expect(await complete('2026-11-12')).toBe(false)
    expect(await completePastDays(em, '2026-11-13')).toEqual(['2026-11-12'])
  })

  test('suggests the foods logged in that meal lately first, then other recent ones; favourites apart', async () => {
    const { app } = await newApp()
    for (const name of ['Skyr', 'Brot', 'Apfel', 'Alt'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...skyr, name, barcodes: [] })
    const log = (date: string, meal: string, foodId: number) => request(app).post(`/api/days/${date}/diary`).send({ meal, foodId, amount: 100 })
    await log('2026-11-08', 'breakfast', 1)
    await log('2026-11-09', 'breakfast', 1)
    await log('2026-11-09', 'dinner', 2)
    await log('2026-11-10', 'breakfast', 3) // already in breakfast that day
    await log('2026-09-01', 'breakfast', 4) // too long ago
    await request(app).put('/api/your-foods/4').send({ favourite: true })

    const { body } = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-10').expect(200)
    expect(body.recent.map((food: { name: string }) => food.name)).toEqual(['Skyr', 'Brot'])
    expect(body.favourites.map((food: { name: string }) => food.name)).toEqual(['Alt'])
    expect(body.usual).toEqual([])
    const nextDay = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-11').expect(200)
    expect(nextDay.body.recent.map((food: { name: string }) => food.name)).toEqual(['Skyr', 'Apfel', 'Brot'])
    await request(app).get('/api/diary/suggestions?meal=elevenses&date=2026-11-10').expect(400)
  })

  test("the meal's usual foods with their usual amounts, the amount last taken in that meal, steady ones", async () => {
    const { app } = await newApp()
    for (const name of ['Kaffee', 'Hafer', 'Brot'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...skyr, name, barcodes: [] })
    const log = (date: string, meal: string, foodId: number, more: object) =>
      request(app)
        .post(`/api/days/${date}/diary`)
        .send({ meal, foodId, ...more })
    for (let day = 1; day <= 6; day++) {
      const date = `2026-11-0${day}`
      await log(date, 'breakfast', 1, { amount: 200 })
      if (day % 3) await log(date, 'breakfast', 2, { amount: day === 4 ? 300 : 450 }) // 4 of 6 days: 450, 450, 300, 450
    }
    await log('2026-11-06', 'snacks', 3, { amount: 80 })
    await log('2026-11-07', 'snacks', 1, { amount: 30 })

    const { body } = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-07').expect(200)
    expect(body.usual.map((item: { food: { name: string }; amount: object }) => [item.food.name, item.amount])).toEqual([
      ['Kaffee', { amount: 200, portionName: null, portionCount: null }],
      ['Hafer', { amount: 450, portionName: null, portionCount: null }],
    ])
    // last: as in breakfast, not the 30 g snack; Hafer's last three were 450, 300, 450
    expect(body.recent.map((food: { name: string; last: { amount: number }; steady: boolean }) => [food.name, food.last.amount, food.steady])).toEqual([
      ['Kaffee', 200, true],
      ['Hafer', 450, false],
      ['Brot', 80, false],
    ])

    // with Kaffee logged, only Hafer is left: no usual foods
    await log('2026-11-07', 'breakfast', 1, { amount: 200 })
    const later = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-07').expect(200)
    expect(later.body.usual).toEqual([])
    expect(later.body.recent.map((food: { name: string }) => food.name)).toEqual(['Hafer', 'Brot'])
  })

  test('an amount logged in a portion the food no longer has is offered as an amount in its unit', async () => {
    const { app } = await newApp()
    for (const name of ['Brot', 'Käse'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...skyr, name, barcodes: [], favourite: true, portions: [{ name: 'Scheibe', amount: 40 }] })
        .expect(201)
    const log = (date: string, more: object) =>
      request(app)
        .post(`/api/days/${date}/diary`)
        .send({ meal: 'breakfast', ...more })
    for (let day = 1; day <= 4; day++)
      for (const foodId of [1, 2]) await log(`2026-11-0${day}`, { foodId, portionName: 'Scheibe', portionCount: 2 }).expect(201)
    await request(app)
      .put('/api/your-foods/1')
      .send({ portions: [{ name: 'Slice', amount: 40 }] })
      .expect(200)

    const { body } = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-05').expect(200)
    const [grams, slices] = [
      { amount: 80, portionName: null, portionCount: null },
      { amount: 80, portionName: 'Scheibe', portionCount: 2 },
    ]
    type Offered = { foodId: number; last: object }
    const lasts = (foods: Offered[]) => Object.fromEntries(foods.map((food) => [food.foodId, food.last]))
    expect(lasts(body.recent)).toEqual({ 1: grams, 2: slices })
    expect(lasts(body.favourites)).toEqual({ 1: grams, 2: slices })
    expect(body.usual.map((item: { food: Offered; amount: object }) => [item.food.foodId, item.amount])).toEqual([
      [1, grams],
      [2, slices],
    ])
    const search = await request(app).get('/api/foods/search?q=brot&meal=breakfast&date=2026-11-05').expect(200)
    expect(lasts(search.body.yours)).toEqual({ 1: grams })
  })

  test('an amount in a portion that weighs something else now is offered with the weight it is logged with', async () => {
    const { app } = await newApp()
    const slices = (amount: number) => ({ portions: [{ name: 'Scheibe', amount }] })
    for (const name of ['Brot', 'Käse'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...skyr, name, barcodes: [], favourite: true, ...slices(40) })
        .expect(201)
    const log = (date: string, foodId: number) =>
      request(app).post(`/api/days/${date}/diary`).send({ meal: 'breakfast', foodId, portionName: 'Scheibe', portionCount: 2 }).expect(201)
    for (let day = 1; day <= 4; day++) for (const foodId of [1, 2]) await log(`2026-11-0${day}`, foodId)
    await request(app).put('/api/your-foods/1').send(slices(50)).expect(200)

    const { body } = await request(app).get('/api/diary/suggestions?meal=breakfast&date=2026-11-05').expect(200)
    const offered = { amount: 100, portionName: 'Scheibe', portionCount: 2 } // 2 × 50 g
    const brot = (foods: { foodId: number }[]) => foods.find((food) => food.foodId === 1)
    expect(brot(body.recent)).toMatchObject({ last: offered, steady: true })
    expect(brot(body.favourites)).toMatchObject({ last: offered })
    expect(body.usual[0]).toMatchObject({ food: { foodId: 1 }, amount: offered })
    const search = await request(app).get('/api/foods/search?q=brot&meal=breakfast&date=2026-11-05').expect(200)
    expect(search.body.yours[0].last).toEqual(offered)

    expect((await log('2026-11-05', 1)).body).toMatchObject(offered)
    const before = await request(app).get('/api/days/2026-11-04/diary').expect(200)
    expect(before.body.meals[0].entries[0]).toMatchObject({ amount: 80, portionCount: 2 }) // as it was logged
  })

  test('with ?meal=&date= the search ranks your foods for that meal, with the amount last taken there', async () => {
    const { app } = await newApp()
    for (const name of ['Sojamilch', 'Sojajoghurt', 'Sojawurst'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...skyr, name, barcodes: [] })
    const log = (date: string, meal: string, foodId: number, amount: number) => request(app).post(`/api/days/${date}/diary`).send({ meal, foodId, amount })
    for (let day = 1; day <= 5; day++) await log(`2026-11-0${day}`, 'breakfast', 1, 200) // most used
    await log('2026-11-04', 'dinner', 2, 150)
    await log('2026-08-01', 'dinner', 3, 100) // before the 60 days: ranked by use only

    const names = (body: { yours: { name: string }[] }) => body.yours.map((food) => food.name)
    const plain = await request(app).get('/api/foods/search?q=soja').expect(200)
    expect(names(plain.body)).toEqual(['Sojamilch', 'Sojajoghurt', 'Sojawurst'])
    const dinner = await request(app).get('/api/foods/search?q=soja&meal=dinner&date=2026-11-06').expect(200)
    expect(names(dinner.body)).toEqual(['Sojajoghurt', 'Sojamilch', 'Sojawurst'])
    expect(dinner.body.yours[0].last.amount).toBe(150)
    const bad = await request(app).get('/api/foods/search?q=soja&meal=dinner&date=yesterday').expect(200)
    expect(names(bad.body)).toEqual(names(plain.body))
  })

  test('meal names can be changed and reset', async () => {
    const { app } = await newApp()
    await request(app)
      .put('/api/meals')
      .send([{ key: 'snacks', name: ' Zwischendurch ' }])
      .expect(200)
    expect((await request(app).get('/api/meals')).body[3]).toEqual({ key: 'snacks', name: 'Zwischendurch' })
    await request(app)
      .put('/api/meals')
      .send([{ key: 'snacks', name: '' }])
      .expect(200)
    expect((await request(app).get('/api/meals')).body[3]).toEqual({ key: 'snacks', name: 'Snacks' })
    await request(app)
      .put('/api/meals')
      .send([{ key: 'tea', name: 'Tea' }])
      .expect(400)
    await request(app)
      .put('/api/meals')
      .send({ key: 'lunch', name: 'Mittag' }) // no list
      .expect(400, { error: 'Send [{ key, name }] with key breakfast, lunch, dinner or snacks.' })
  })

  test('the diary downloads as CSV, one row per entry, and is in the JSON export', async () => {
    const { app } = await newApp()
    await request(app).post('/api/your-foods').send(skyr)
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'snacks', quick: { name: 'Kuchen, Oma', nutrients: { kcal: 350 } } })
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 1, portionName: '1 Becher', portionCount: 0.5 })

    const csv = await request(app).get('/api/export-diary.csv').expect(200)
    expect(csv.headers['content-type']).toMatch(/text\/csv/)
    expect(csv.headers['content-disposition']).toMatch(/training-diary-\d{4}-\d{2}-\d{2}\.csv/)
    expect(csv.text).toBe(
      [
        'date,meal,food,brand,amount,unit,portion,portions,kcal,protein g,carbs g,sugar g,fat g,saturated fat g,fibre g,salt g',
        '2026-11-10,Breakfast,Skyr natur,Milbona,225,g,1 Becher,0.5,141.75,24.75,9,9,0.45,0.23,,0.23',
        '2026-11-10,Snacks,"Kuchen, Oma",,,,,,350,,,,,,,',
        '',
      ].join('\n'),
    )
    const data = JSON.parse((await request(app).get('/api/export.json')).text)
    expect(data.diary_entries).toHaveLength(2)
    expect(data.foods[0]).toMatchObject({ name: 'Skyr natur', kind: 'own' })
    expect(data.food_portions).toHaveLength(1)
  })
})

test('one food or combo is read from its own entries, not by a pass over the whole diary', async () => {
  // The SQL the ORM sends to read one food and one combo (on SQLite, whose query plans these are), the values in it.
  const { orm } = await testDatabases[0].open()
  const app = appWithoutLogin(orm)
  await request(app).post('/api/your-foods').send(skyr).expect(201)
  await request(app)
    .post('/api/combos')
    .send({ name: 'Skyr', items: [{ foodId: 1, amount: 150 }] })
    .expect(201)
  const queries = captureQueries(orm)
  await foodById(await firstUserEm(orm), 1)
  await comboById(await firstUserEm(orm), 1)
  // eslint-disable-next-line no-control-regex -- the escape that starts the logger's colours
  const colours = /\x1b\[\d+m/g
  const read = queries.map((query) =>
    query
      .replace(colours, '')
      .replace(/^\[query\] /, '')
      .replace(/ \[took .*$/, ''),
  )
  expect(read.filter((sql) => /diary_entries/.test(sql))).toHaveLength(3) // the food's, the combo's, its item's food's
  const db = await sqliteConnection(orm)
  const plan = (sql: string) =>
    db
      .prepare(`EXPLAIN QUERY PLAN ${sql}`)
      .all()
      .map((row) => String(row.detail))
  for (const sql of read) {
    const steps = plan(sql)
    expect(steps.filter((step) => /diary_entries/.test(step) && !/USING (COVERING )?INDEX|INTEGER PRIMARY KEY/.test(step))).toEqual([])
    expect(steps.some((step) => step.startsWith('MATERIALIZE'))).toBe(false)
  }
})

test('moving an entry to another meal keeps its amount exactly', async () => {
  const { app, orm } = await testApp()
  const { body: food } = await request(app)
    .post('/api/your-foods')
    .send({ name: 'Brot', unit: 'g', nutrients: { kcal: 250 }, portions: [{ name: 'Drittel', amount: 100 / 3 }] })
  const { body: entry } = await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'lunch', foodId: food.foodId, portionName: 'Drittel' })
  await request(app).put(`/api/diary/${entry.id}`).send({ meal: 'dinner' }).expect(200)
  expect((await (await firstUserEm(orm)).findOneOrFail(DiaryEntry, entry.id)).amount).toBe(100 / 3)
})
