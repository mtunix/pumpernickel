import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { importFoods } from '../food-data/import.ts'
import type { FoodOptions } from '../food-data/foods.routes.ts'
import { recipeNutrients } from './recipe-nutrients.ts'
import { testApp } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, '..', 'food-data', 'fixtures')
let dir: string
let foodsDb: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'recipes-'))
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
  return (await testApp({ dbPath: foodsDb, fetch: offline, ...options })).app
}

const nothing = { protein: null, carbs: null, sugar: null, fat: null, saturatedFat: null, fibre: null, salt: null }
const oats = { name: 'Haferflocken', unit: 'g', nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7, fibre: 10 }, portions: [{ name: 'Tasse', amount: 80 }] }
const milk = { name: 'Milch 1,5 %', unit: 'ml', nutrients: { kcal: 47, protein: 3.4, carbs: 4.9, fat: 1.5 } }

describe('recipe nutrients', () => {
  test('sum of the ingredients ÷ the cooked weight, else ÷ the raw weight; one portion = weight ÷ portions', () => {
    const ingredients = [
      { amount: 200, nutrients: { kcal: 100, ...nothing, protein: 10, fibre: 2 }, alcohol: 10 },
      { amount: 300, nutrients: { kcal: 50, ...nothing, protein: 1 }, alcohol: null },
    ]
    // 200 + 150 kcal, 20 + 3 g protein in 500 g raw
    expect(recipeNutrients(ingredients, null, null)).toEqual({
      per100: { kcal: 70, ...nothing, protein: 4.6, fibre: 0.8 }, // fibre: unknown in one ingredient counts as 0
      alcohol: 4,
      weight: 500,
      portion: null,
    })
    // cooked down to 400 g, 3 portions
    expect(recipeNutrients(ingredients, 400, 3)).toEqual({
      per100: { kcal: 87.5, ...nothing, protein: 5.75, fibre: 1 },
      alcohol: 5,
      weight: 400,
      portion: 133.3,
    })
  })
})

describe('recipes', () => {
  test('are foods of kind recipe: per 100 g from the ingredients, a Portion, found and logged like foods', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats).expect(201)
    await request(app).post('/api/your-foods').send(milk).expect(201)
    const created = await request(app)
      .post('/api/recipes')
      .send({
        name: 'Porridge',
        cookedWeight: 500,
        servings: 2,
        ingredients: [
          { foodId: 1, portionName: 'Tasse', portionCount: 1 }, // 80 g
          { foodId: 2, amount: 300 },
          { refId: 'bls:F110100', amount: 120 }, // Apfel roh, copied into your foods
        ],
      })
      .expect(201)
    // kcal: 296 + 141 + 69.6 = 506.6 in 500 g
    expect(created.body).toMatchObject({
      id: 'food:4',
      kind: 'recipe',
      source: 'recipe',
      name: 'Porridge',
      unit: 'g',
      cookedWeight: 500,
      servings: 2,
      rawWeight: 500,
      portions: [{ name: 'Portion', amount: 250 }],
      nutrients: { kcal: 101.32, fibre: 2.15 },
      ingredients: [
        { foodId: 1, amount: 80, portionName: 'Tasse', portionCount: 1, nutrients: { kcal: 296 }, food: { name: 'Haferflocken' } },
        { foodId: 2, amount: 300, portionName: null, nutrients: { kcal: 141 } },
        { foodId: 3, amount: 120, food: { name: 'Apfel roh', kind: 'copy', refId: 'bls:F110100' } },
      ],
    })

    expect((await request(app).get('/api/foods/search?q=porr').expect(200)).body.yours.map((f: { name: string }) => f.name)).toEqual(['Porridge'])
    const entry = await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 4, portionName: 'Portion' }).expect(201)
    expect(entry.body).toMatchObject({ name: 'Porridge', amount: 250, nutrients: { kcal: 253.3 } })
    expect((await request(app).get('/api/recipes').expect(200)).body.map((r: { name: string }) => r.name)).toEqual(['Porridge'])
  })

  test('editing works the values out again; logged entries keep theirs; a changed ingredient changes the recipe', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    await request(app)
      .post('/api/recipes')
      .send({ name: 'Hafer pur', ingredients: [{ foodId: 1, amount: 100 }] })
      .expect(201)
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'breakfast', foodId: 2, amount: 100 }).expect(201)

    // cooked weight 200 g: 370 kcal in 200 g
    const changed = await request(app).put('/api/recipes/2').send({ cookedWeight: 200, servings: 4 }).expect(200)
    expect(changed.body).toMatchObject({ nutrients: { kcal: 185 }, portions: [{ name: 'Portion', amount: 50 }], ingredients: [{ amount: 100 }] })
    const replaced = await request(app)
      .put('/api/recipes/2')
      .send({ cookedWeight: null, servings: null, ingredients: [{ foodId: 1, amount: 50 }] })
      .expect(200)
    expect(replaced.body).toMatchObject({ nutrients: { kcal: 370 }, portions: [], rawWeight: 50, cookedWeight: null })

    // correcting the oats changes the recipe; nutrients typed into the recipe itself are overwritten
    await request(app)
      .put('/api/your-foods/1')
      .send({ nutrients: { ...oats.nutrients, kcal: 380 } })
      .expect(200)
    expect((await request(app).get('/api/recipes/2')).body.nutrients.kcal).toBe(380)
    await request(app)
      .put('/api/your-foods/2')
      .send({ nutrients: { kcal: 1 } })
      .expect(200)
    expect((await request(app).get('/api/recipes/2')).body.nutrients.kcal).toBe(380)

    expect((await request(app).get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(370)
  })

  test('refuse a recipe as ingredient, no ingredients and bad weights', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    await request(app)
      .post('/api/recipes')
      .send({ name: 'Hafer pur', ingredients: [{ foodId: 1, amount: 100 }] })
    const refuse = async (body: object, error: string) => expect((await request(app).post('/api/recipes').send(body).expect(400)).body.error).toBe(error)
    await refuse({ name: '', ingredients: [{ foodId: 1, amount: 1 }] }, 'Enter a name.')
    await refuse({ name: 'X', ingredients: [] }, 'Add at least one ingredient.')
    await refuse({ name: 'X', ingredients: [{ foodId: 2, amount: 10 }] }, "Hafer pur is a recipe; a recipe can't be an ingredient.")
    await refuse({ name: 'X', ingredients: [{ foodId: 1, amount: 0 }] }, 'Enter the amount of Haferflocken.')
    await refuse({ name: 'X', ingredients: [{ foodId: 1, portionName: 'Schüssel' }] }, 'Enter the amount of Haferflocken.')
    await refuse({ name: 'X', cookedWeight: -5, ingredients: [{ foodId: 1, amount: 1 }] }, 'The cooked weight must be more than 0 g.')
    await refuse({ name: 'X', ingredients: [{ foodId: 9, amount: 1 }] }, 'A food could not be found.')
    await request(app).put('/api/recipes/1').send({ name: 'X' }).expect(404) // a food, not a recipe
  })
})

describe('combos', () => {
  afterEach(() => vi.useRealTimers())

  test('are made from foods or a logged meal, found by name and logged as one entry per item', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    await request(app).post('/api/your-foods').send(milk)
    const created = await request(app)
      .post('/api/combos')
      .send({
        name: 'Frühstück',
        items: [
          { foodId: 1, portionName: 'Tasse', portionCount: 1 },
          { foodId: 2, amount: 200 },
          { refId: 'off:20283360', amount: 40 },
        ],
      })
      .expect(201)
    expect(created.body).toMatchObject({
      id: 1,
      name: 'Frühstück',
      favourite: false,
      items: [
        { foodId: 1, amount: 80, portionName: 'Tasse', nutrients: { kcal: 296 } },
        { foodId: 2, amount: 200, nutrients: { kcal: 94 } },
        { foodId: 3, amount: 40, food: { kind: 'copy', name: 'Kernige Haferflocken' } },
      ],
      totals: { kcal: 538.8, fibre: 12 },
      uses: 0,
    })
    expect((await request(app).get('/api/combos?q=fruhst')).body).toHaveLength(1)
    expect((await request(app).get('/api/combos?q=milch')).body).toHaveLength(1) // a food in it

    // the oats changed, the milk left out
    const logged = await request(app)
      .post('/api/days/2026-11-10/diary/combo')
      .send({
        comboId: 1,
        meal: 'breakfast',
        items: [
          { foodId: 1, amount: 120, portionName: 'Tasse', portionCount: 1.5 },
          { foodId: 3, amount: 40 },
        ],
      })
      .expect(201)
    expect(logged.body.entries.map((e: { name: string; amount: number }) => [e.name, e.amount])).toEqual([
      ['Haferflocken', 120],
      ['Kernige Haferflocken', 40],
    ])
    expect(logged.body.entries[0]).toMatchObject({ portionName: 'Tasse', portionCount: 1.5, nutrients: { kcal: 444 } })
    expect(logged.body.day.totals.kcal).toBe(592.8)
    // without items: as saved
    await request(app).post('/api/days/2026-11-11/diary/combo').send({ comboId: 1, meal: 'lunch' }).expect(201)
    expect((await request(app).get('/api/days/2026-11-11/diary')).body.totals.kcal).toBe(538.8)
    expect((await request(app).get('/api/combos/1')).body).toMatchObject({ uses: 2, lastUsed: '2026-11-11' })

    // save a logged meal as a combo; quick adds are left out
    await request(app)
      .post('/api/days/2026-11-10/diary')
      .send({ meal: 'breakfast', quick: { name: 'Kaffee', nutrients: { kcal: 5 } } })
    const fromMeal = await request(app)
      .post('/api/combos')
      .send({ name: 'Wie Dienstag', from: { date: '2026-11-10', meal: 'breakfast' } })
      .expect(201)
    expect(fromMeal.body.items.map((i: { amount: number; portionCount: number | null }) => [i.amount, i.portionCount])).toEqual([
      [120, 1.5],
      [40, null],
    ])
    expect(
      (
        await request(app)
          .post('/api/combos')
          .send({ name: 'Leer', from: { date: '2026-11-12', meal: 'lunch' } })
          .expect(400)
      ).body.error,
    ).toBe("This meal has no foods to save (quick adds can't be part of a combo).")
  })

  test('suggestions: favourites, then logged in the last 30 days, then new ones; changed, archived and deleted', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-10-25T08:00:00Z')) // the combos are made on 25 October
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    for (const name of ['A', 'B', 'C'])
      await request(app)
        .post('/api/combos')
        .send({ name, items: [{ foodId: 1, amount: 50 }] })
    await request(app).post('/api/days/2026-11-01/diary/combo').send({ comboId: 1, meal: 'lunch' })
    await request(app).post('/api/days/2026-09-01/diary/combo').send({ comboId: 2, meal: 'lunch' }) // long ago
    await request(app).put('/api/combos/3').send({ favourite: true }).expect(200)
    // on 10 November: C is a favourite, A was logged on 1 November, B is new (made in the last 30 days)
    vi.setSystemTime(new Date('2026-11-10T08:00:00Z'))
    const suggested = await request(app).get('/api/combos/suggestions?meal=breakfast&date=2026-11-10').expect(200)
    expect(suggested.body.map((c: { name: string }) => c.name)).toEqual(['C', 'A', 'B'])
    vi.setSystemTime(new Date('2026-12-20T08:00:00Z'))
    const later = await request(app).get('/api/combos/suggestions?meal=breakfast&date=2026-12-20').expect(200)
    expect(later.body.map((c: { name: string }) => c.name)).toEqual(['C'])

    const renamed = await request(app)
      .put('/api/combos/1')
      .send({ name: 'A2', items: [{ foodId: 1, amount: 70 }] })
      .expect(200)
    expect(renamed.body).toMatchObject({ name: 'A2', items: [{ amount: 70 }], totals: { kcal: 259 } })
    await request(app).put('/api/combos/3').send({ archived: true }).expect(200)
    expect((await request(app).get('/api/combos')).body.map((c: { name: string }) => c.name)).toEqual(['A2', 'B'])
    expect((await request(app).get('/api/combos?archived=1')).body.map((c: { name: string }) => c.name)).toEqual(['C'])

    // deleting keeps the logged entries
    await request(app).delete('/api/combos/1').set('X-Pumpernickel', '1').expect(204)
    await request(app).get('/api/combos/1').expect(404)
    expect((await request(app).get('/api/days/2026-11-01/diary')).body.totals.kcal).toBe(185)
  })

  test('suggestions: of the combos logged in the meal the most recent first, however many foods they have; then those of other meals', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-30T08:00:00Z') })
    const app = await newApp()
    for (const name of ['Hafer', 'Milch', 'Apfel'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...oats, name })
        .expect(201)
    const combo = (name: string, foods: number[]) =>
      request(app)
        .post('/api/combos')
        .send({ name, items: foods.map((foodId) => ({ foodId, amount: 10 })) })
        .expect(201)
    await combo('Big, long ago', [1, 2, 3])
    await combo('Small, yesterday', [1])
    await combo('At lunch today', [1, 2])
    const log = (date: string, comboId: number, meal: string) => request(app).post(`/api/days/${date}/diary/combo`).send({ comboId, meal }).expect(201)
    await log('2026-11-05', 1, 'breakfast')
    await log('2026-11-29', 2, 'breakfast')
    await log('2026-11-30', 3, 'lunch')
    const { body } = await request(app).get('/api/combos/suggestions?meal=breakfast&date=2026-11-30').expect(200)
    expect(body.map((c: { name: string }) => c.name)).toEqual(['Small, yesterday', 'Big, long ago', 'At lunch today'])
  })

  test('refuse bad input', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    await request(app)
      .post('/api/combos')
      .send({ name: ' ', items: [{ foodId: 1, amount: 50 }] })
      .expect(400)
    await request(app).post('/api/combos').send({ name: 'X', items: [] }).expect(400)
    await request(app)
      .post('/api/combos')
      .send({ name: 'X', items: [{ foodId: 1, amount: 50 }] })
      .expect(201)
    const log = (body: object) => request(app).post('/api/days/2026-11-10/diary/combo').send(body)
    await log({ comboId: 1, meal: 'tea' }).expect(400)
    await log({ comboId: 7, meal: 'lunch' }).expect(404)
    expect((await log({ comboId: 1, meal: 'lunch', items: [] }).expect(400)).body.error).toBe('Choose at least one food.')
    expect((await log({ comboId: 1, meal: 'lunch', items: [{ foodId: 1, amount: -1 }] }).expect(400)).body.error).toBe('Enter the amount of Haferflocken.')
  })
})

test('an item of a recipe or combo is at most 100,000 g or ml, by amount or by portions', async () => {
  const app = await newApp()
  await request(app).post('/api/your-foods').send(oats).expect(201)
  const post = (path: string, body: object) => request(app).post(path).send(body)
  const most = { foodId: 1, amount: 100_000 }
  await post('/api/recipes', { name: 'Most', ingredients: [most] }).expect(201)
  await post('/api/combos', { name: 'Most', items: [most] }).expect(201)
  const limit = { error: 'An amount is at most 100,000 g or ml.' }
  for (const item of [
    { foodId: 1, amount: 100_001 },
    { foodId: 1, portionName: 'Tasse', portionCount: 1251 }, // × 80 g
  ]) {
    await post('/api/recipes', { name: 'More', ingredients: [item] }).expect(400, limit)
    await post('/api/combos', { name: 'More', items: [item] }).expect(400, limit)
  }
  await post('/api/days/2026-11-10/diary/combo', { comboId: 1, meal: 'lunch', items: [{ foodId: 1, amount: 100_001 }] }).expect(400, limit)
})

test('a refused recipe or combo leaves no copies of its reference foods', async () => {
  const app = await newApp()
  await request(app).post('/api/your-foods').send(oats).expect(201)
  const good = [{ foodId: 1, amount: 50 }]
  await request(app).post('/api/recipes').send({ name: 'Hafer pur', ingredients: good }).expect(201) // food 2
  await request(app).post('/api/combos').send({ name: 'Morgens', items: good }).expect(201)
  const bad = [
    { refId: 'off:20283360', amount: 50 },
    { foodId: 1, amount: 0 },
  ] // the first is fine, the second refused
  await request(app).post('/api/recipes').send({ name: 'X', ingredients: bad }).expect(400)
  await request(app).put('/api/recipes/2').send({ ingredients: bad }).expect(400)
  await request(app).post('/api/combos').send({ name: 'X', items: bad }).expect(400)
  await request(app).put('/api/combos/1').send({ items: bad }).expect(400)
  const foods = (await request(app).get('/api/your-foods').expect(200)).body
  expect(foods.map((food: { name: string }) => food.name).sort()).toEqual(['Hafer pur', 'Haferflocken'])
})

describe('foods used in recipes and combos', () => {
  test('are archived instead of deleted, and say where they are used', async () => {
    const app = await newApp()
    for (const name of ['In Rezept', 'In Combo', 'Frei'])
      await request(app)
        .post('/api/your-foods')
        .send({ ...oats, name, portions: [] })
    await request(app)
      .post('/api/recipes')
      .send({ name: 'Rezept', ingredients: [{ foodId: 1, amount: 10 }] })
    await request(app)
      .post('/api/combos')
      .send({ name: 'Combo', items: [{ foodId: 2, amount: 10 }] })
    expect((await request(app).get('/api/your-foods/1')).body).toMatchObject({ uses: 0, usedIn: 1 })

    await request(app).delete('/api/your-foods/1').set('X-Pumpernickel', '1').expect(200, { archived: true })
    await request(app).delete('/api/your-foods/2').set('X-Pumpernickel', '1').expect(200, { archived: true })
    await request(app).delete('/api/your-foods/3').set('X-Pumpernickel', '1').expect(204)
    // the recipe and the combo still work with their archived foods
    expect((await request(app).get('/api/recipes/4')).body.ingredients[0].food).toMatchObject({ name: 'In Rezept', archived: true })
    await request(app).post('/api/days/2026-11-10/diary/combo').send({ comboId: 1, meal: 'lunch' }).expect(201)
    // a recipe that was never logged is deleted with its ingredients
    await request(app).delete('/api/your-foods/4').set('X-Pumpernickel', '1').expect(204)
    await request(app).delete('/api/your-foods/1').set('X-Pumpernickel', '1').expect(204)
  })

  test('are in the JSON export', async () => {
    const app = await newApp()
    await request(app).post('/api/your-foods').send(oats)
    await request(app)
      .post('/api/recipes')
      .send({ name: 'Rezept', cookedWeight: 150, ingredients: [{ foodId: 1, amount: 100 }] })
    await request(app)
      .post('/api/combos')
      .send({ name: 'Combo', items: [{ foodId: 1, amount: 10 }] })
    await request(app).post('/api/days/2026-11-10/diary/combo').send({ comboId: 1, meal: 'lunch' })
    const data = JSON.parse((await request(app).get('/api/export.json')).text)
    expect(data.recipe_ingredients).toMatchObject([{ recipe_id: 2, food_id: 1, amount: 100 }])
    expect(data.foods[1]).toMatchObject({ kind: 'recipe', recipe_weight: 150, recipe_portions: null })
    expect(data.combos).toMatchObject([{ name: 'Combo' }])
    expect(data.combo_items).toMatchObject([{ combo_id: 1, food_id: 1, amount: 10 }])
    expect(data.diary_entries[0]).toMatchObject({ combo_id: 1 })
  })
})

describe('scanned products', () => {
  test('a live OFF product found by barcode is copied with its barcode when logged; the next scan finds the copy', async () => {
    const product = {
      code: '8001',
      product_name: 'Pesto Genovese',
      brands: 'Barilla',
      countries_tags: ['en:italy'],
      nutriments: { 'energy-kcal_100g': 516, proteins_100g: 5, carbohydrates_100g: 6, fat_100g: 51 },
    }
    const fetch = (async () => new Response(JSON.stringify({ status: 1, product }))) as typeof globalThis.fetch
    const app = await newApp({ fetch })
    const scanned = await request(app).get('/api/foods/barcode/8001').expect(200)
    expect(scanned.body).toMatchObject({ id: 'off:8001', source: 'off-live' })
    await request(app).post('/api/days/2026-11-10/diary').send({ meal: 'dinner', refId: scanned.body.id, amount: 50 }).expect(201)
    expect((await request(app).get('/api/foods/barcode/8001').expect(200)).body).toMatchObject({ id: 'food:1', kind: 'copy', barcodes: ['8001'] })
  })
})
