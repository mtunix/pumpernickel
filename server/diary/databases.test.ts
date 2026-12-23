// The diary, your foods, recipes, combos, day status and the energy routes (diary/*.ts, energy/energy.routes.ts,
// energy/adaptive.routes.ts, energy/nutrition-history.routes.ts) on every database (test-databases.ts): the
// same answers byte for byte as on SQLite in memory. Five weeks of a diary with copies of reference foods (foods.db and
// a live Open Food Facts product), foods with several barcodes, recipes, combos, refused requests and absurd numbers.
//
// The ids are the same on every database because nothing is refused by the database after a row was added and
// before another is (a rolled-back insert takes an id from Postgres's sequence, not from SQLite), and no row is
// deleted that has the highest id of its table before rows are added to it (SQLite gives that id again): the one
// request that takes an id from Postgres comes last. Portions, ingredients and combo items are deleted and added again
// on every change, so their ids differ between the databases from then on; the API never shows those ids, and they
// only break ties of position, which never happen. /api/export.json is left out: Postgres lists the rows of tables
// without an id in another order (export.test.ts).
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { importFoods } from '../food-data/import.ts'
import { type Expected, type Method, send } from '../testing/requests.ts'
import { appWithoutLogin, longTest, type TestDatabase, testDatabases } from '../testing/test-databases.ts'

const fixtures = join(import.meta.dirname, '..', 'food-data', 'fixtures')
let dir: string
let foodsDb: string

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'diary-databases-'))
  foodsDb = join(dir, 'foods.db')
  await importFoods({
    out: foodsDb,
    bls: join(fixtures, 'bls-sample.zip'),
    off: join(fixtures, 'off-sample.csv.gz'),
    minRows: { bls: 1, off: 1 },
    log: () => {},
  })
}, 60_000)
afterAll(() => rmSync(dir, { recursive: true, force: true }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') }) // a Monday
})
afterEach(() => vi.useRealTimers())

/** A product of the live Open Food Facts API, for barcode 8001 (no network in tests). */
const offProduct = {
  status: 1,
  product: {
    code: '8001',
    product_name: 'Live Müsli',
    brands: 'Live',
    nutriments: { 'energy-kcal_100g': 380, proteins_100g: 9, carbohydrates_100g: 60, fat_100g: 8 },
    serving_size: '50 g',
    serving_quantity: 50,
    countries_tags: ['en:germany'],
  },
}

const fetch = (async (url: string) =>
  String(url).includes('8001')
    ? new Response(JSON.stringify(offProduct), { status: 200 })
    : new Response('{}', { status: 404 })) as unknown as typeof globalThis.fetch

/**
 * Every answer of the scenario: method, path, body, status, content type and disposition, text. Each request as the
 * client sends it, and 2xx unless the refusal is named (send, testing/requests.ts).
 */
async function diaryAnswers(database: TestDatabase) {
  const { orm } = await database.open()
  const app = appWithoutLogin(orm, { dbPath: foodsDb, fetch })
  const texts: string[] = []
  async function call(method: Method, path: string, body?: unknown, expected?: Expected) {
    const answer = await send(app, method, path, body, expected)
    const headers = ['content-type', 'content-disposition'].map((header) => answer.headers[header] ?? '').join(' ')
    texts.push(`${method.toUpperCase()} ${path} ${JSON.stringify(body) ?? ''} -> ${answer.status} ${headers} ${answer.text}`)
    return answer
  }
  let seed = 42
  const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
  const pick = <T>(list: T[]) => list[Math.floor(random() * list.length)]
  const day = (offset: number) => new Date(Date.UTC(2026, 10, 1 + offset)).toISOString().slice(0, 10) // from 2026-11-01

  // Body and training (what the energy reads)
  await call('put', '/api/profile', {
    validFrom: '2026-10-20',
    sex: 'male',
    birthDate: '1990-05-17',
    heightCm: 181,
    pal: 1.5,
    goal: 'cut',
    goalMode: 'rate',
    ratePct: 0.5,
    goalWeightKg: 76,
  })
  await call('put', '/api/profile', {
    validFrom: '2026-11-20',
    sex: 'male',
    birthDate: '1990-05-17',
    heightCm: 181,
    pal: 1.55,
    goal: 'cut',
    goalMode: 'kcal',
    fixedKcal: 400,
  })
  for (let i = 0; i < 36; i++)
    if (i % 2 === 0 || i > 30) await call('put', `/api/weights/${day(i)}`, { kg: Math.round((82.4 - i * 0.07 + random() * 0.6) * 100) / 100 })
  await call('post', '/api/days/2026-11-10/activities', { code: '12050', minutes: 30 })
  await call('post', '/api/days/2026-12-02/activities', { code: '01015', minutes: 45, kcal: 333.3 })
  await call('post', '/api/groups', { name: 'Back' })
  await call('post', '/api/exercises', { name: 'Pull-ups', groupIds: [1] })
  await call('put', '/api/training-activities/1', { activityCode: '02022', minutesPerSet: 3.5 })
  for (const date of ['2026-11-16', '2026-11-23', '2026-12-01', '2026-12-07']) await call('put', `/api/days/${date}/exercises/1`, { setsDone: 4 })

  // Meals
  await call('get', '/api/meals')
  await call('put', '/api/meals', [
    { key: 'breakfast', name: ' Frühstück ' },
    { key: 'snacks', name: 'Snacks' },
  ])
  await call('put', '/api/meals', [{ key: 'tea', name: 'x' }], { status: 400 })
  await call('put', '/api/meals', { key: 'lunch' }) // (a bug, reported: no list changes nothing and answers 200)
  await call('put', '/api/meals', [{ key: 'lunch', name: 5 }], { status: 400 })
  await call('get', '/api/meals')

  // Your foods
  const skyr = {
    name: 'Skyr natur',
    brand: 'Milbona',
    unit: 'g',
    nutrients: { kcal: 63, protein: 11, carbs: 4, sugar: 4, fat: 0.2, saturatedFat: 0.1, fibre: null, salt: 0.1 },
    portions: [
      { name: '1 Becher', amount: 450 },
      { name: 'Löffel', amount: 15 },
    ],
    barcodes: ['4056489000000', '20283361', '0012345678905'],
  }
  await call('post', '/api/your-foods', skyr) // 1
  await call('post', '/api/your-foods', {
    name: 'Haferflocken',
    unit: 'g',
    nutrients: { kcal: 370, protein: 13, carbs: 59, fat: 7, fibre: 10 },
    portions: [{ name: 'Tasse', amount: 80 }],
    barcodes: ['99887766', '11223344'],
  }) // 2
  await call('post', '/api/your-foods', {
    name: 'Milch 1,5 %',
    brand: '',
    unit: 'ml',
    nutrients: { kcal: 47, protein: 3.4, carbs: 4.9, fat: 1.5, salt: 0.13 },
    portions: [{ name: 'Glas', amount: 200 }],
  }) // 3
  await call('post', '/api/your-foods', {
    name: 'Brot',
    unit: 'g',
    nutrients: { kcal: 250, protein: 8.1, carbs: 45.3, fat: 1.7, fibre: 6.6, salt: 1.21 },
    portions: [
      { name: 'Scheibe', amount: 45 },
      { name: 'Drittel', amount: 100 / 3 },
    ],
  }) // 4
  await call('post', '/api/your-foods', { name: 'Kaffee', unit: 'ml', nutrients: { kcal: 2 } }) // 5
  await call('post', '/api/your-foods', {
    name: 'Äpfel',
    unit: 'g',
    nutrients: { kcal: 52, carbs: 11.4, sugar: 10.3, fibre: 2.4 },
    portions: [{ name: 'Stück', amount: 180 }],
  }) // 6
  await call('post', '/api/your-foods', { name: 'Linsen rot', brand: 'Bio', unit: 'g', nutrients: { kcal: 336, protein: 24, carbs: 49, fat: 1.5, fibre: 11 } }) // 7
  await call('post', '/api/your-foods', { name: 'Olivenöl', unit: 'ml', nutrients: { kcal: 819, fat: 91 }, portions: [{ name: 'EL', amount: 10 }] }) // 8
  await call('post', '/api/your-foods', {
    name: 'Tomaten passiert',
    unit: 'g',
    nutrients: { kcal: 31, protein: 1.4, carbs: 5, sugar: 4.6, fat: 0.2, salt: 0.33 },
  }) // 9
  await call('post', '/api/your-foods', { name: 'Alt', unit: 'g', nutrients: { kcal: 100 }, favourite: true }) // 10
  // refused
  await call('post', '/api/your-foods', { ...skyr, name: '' }, { status: 400 })
  await call('post', '/api/your-foods', { ...skyr, unit: 'kg' }, { status: 400 })
  await call('post', '/api/your-foods', { ...skyr, nutrients: { kcal: -1 } }, { status: 400 })
  await call('post', '/api/your-foods', { ...skyr, nutrients: { protein: 1 } }, { status: 400 })
  await call('post', '/api/your-foods', { ...skyr, portions: [{ name: 'a', amount: 0 }] }, { status: 400 })
  await call(
    'post',
    '/api/your-foods',
    {
      ...skyr,
      portions: [
        { name: 'a', amount: 1 },
        { name: ' a ', amount: 2 },
      ],
    },
    { status: 400 },
  )
  await call('post', '/api/your-foods', { ...skyr, barcodes: ['12ab'] }, { status: 400 })
  await call('post', '/api/your-foods', {}, { status: 400 })
  await call('get', '/api/your-foods')
  for (const [id, status] of [
    ['1', 200],
    ['2', 200],
    ['11', 404],
    ['99', 404],
    ['abc', 404],
    ['1.5', 404],
    ['1e0', 200], // (a bug, reported: 1e0 is food 1)
  ] as const)
    await call('get', `/api/your-foods/${id}`, undefined, { status })
  await call('put', '/api/your-foods/2', { favourite: true })
  await call('put', '/api/your-foods/2', { barcodes: ['11223344', '99887766', '000011223344'] }, { status: 400 }) // (11223344 twice)
  await call('put', '/api/your-foods/3', { brand: 'Weihenstephan' })
  await call('put', '/api/your-foods/3', { brand: null, portions: [] })
  await call('put', '/api/your-foods/11', { barcodes: ['4056489000000'] }, { status: 404 })
  await call('put', '/api/your-foods/99', { favourite: true }, { status: 404 })
  await call('put', '/api/your-foods/abc', { favourite: true }, { status: 404 })
  await call('put', '/api/your-foods/1', { nutrients: { kcal: 'x' } }, { status: 400 })
  await call('get', '/api/your-foods/2')

  // Logging: references, live OFF, and a few weeks of a diary
  await call('post', '/api/days/2026-11-01/diary', { meal: 'breakfast', refId: 'off:20283360', portionName: '1 portion (40 g)', portionCount: 2 })
  await call('post', '/api/days/2026-11-01/diary', { meal: 'lunch', refId: 'bls:C133000', amount: 100 })
  await call('post', '/api/days/2026-11-01/diary', { meal: 'snacks', refId: 'bls:F110100', amount: 150 })
  await call('post', '/api/days/2026-11-01/diary', { meal: 'dinner', refId: 'off:8001', portionName: '50 g' }) // (its serving_size)
  await call('post', '/api/days/2026-11-01/diary', { meal: 'dinner', refId: 'bls:NOPE', amount: 100 }, { status: 404 })
  await call('get', '/api/foods/barcode/8001')
  await call('get', '/api/foods/barcode/20283360')
  await call('get', '/api/foods/barcode/4056489000000')
  await call('get', '/api/foods/barcode/04056489000000')
  await call('get', '/api/foods/barcode/0012345678905')
  await call('get', '/api/foods/barcode/12345678905')
  await call('get', '/api/foods/barcode/99999999', undefined, { status: 404 })
  const meals = ['breakfast', 'lunch', 'dinner', 'snacks']
  for (let i = 1; i < 37; i++) {
    const date = day(i)
    await call('post', `/api/days/${date}/diary`, {
      meal: 'breakfast',
      foodId: 2,
      ...(random() < 0.5 ? { portionName: 'Tasse' } : { amount: pick([60, 80, 80, 100]) }),
    })
    await call('post', `/api/days/${date}/diary`, { meal: 'breakfast', foodId: 3, amount: pick([200, 200, 250, 150.5]) })
    if (random() < 0.7) await call('post', `/api/days/${date}/diary`, { meal: 'breakfast', foodId: 5, amount: 250 })
    const lunch = pick([4, 7, 9, 12])
    const portion = random() < 0.3 // (one of Brot's, 4: refused for the others)
    await call(
      'post',
      `/api/days/${date}/diary`,
      {
        meal: 'lunch',
        foodId: lunch,
        ...(portion ? { portionName: pick(['Scheibe', 'Drittel']), portionCount: pick([1, 2, 1.5]) } : { amount: pick([90, 120, 155.5]) }),
      },
      { status: portion && lunch !== 4 ? 400 : 201 },
    )
    if (random() < 0.4) await call('post', `/api/days/${date}/diary`, { meal: 'lunch', foodId: 8, portionName: 'EL', portionCount: pick([1, 2]) })
    if (random() < 0.8) await call('post', `/api/days/${date}/diary`, { meal: 'dinner', foodId: pick([1, 4, 6, 7, 13]), amount: pick([100, 150, 200, 333.3]) })
    if (random() < 0.5) await call('post', `/api/days/${date}/diary`, { meal: 'snacks', foodId: 6, portionName: 'Stück', portionCount: pick([1, 0.5]) })
    if (random() < 0.3)
      await call('post', `/api/days/${date}/diary`, {
        meal: pick(meals),
        quick: {
          name: pick(['Pizza', 'Eis', '', ' Kuchen, Oma ']),
          nutrients: random() < 0.5 ? { kcal: pick([250, 812.5, 99.99]) } : { protein: 20, carbs: 30.3, fat: 11.1 },
        },
      })
    if (i % 10 !== 0) await call('put', `/api/days/${date}/status`, { complete: true }) // (by the accept, 23 of the adaptive's 28 days)
    if (i % 15 === 0) await call('put', `/api/days/${date}/status`, { complete: false })
  }
  // refused entries
  await call('post', '/api/days/2026-11-05/diary', { meal: 'elevenses', foodId: 1, amount: 1 }, { status: 400 })
  await call('post', '/api/days/2026-11-31/diary', { meal: 'lunch', foodId: 1, amount: 1 }, { status: 400 })
  await call('post', '/api/days/abc/diary', { meal: 'lunch', foodId: 1, amount: 1 }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 99, amount: 1 }, { status: 404 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 'abc', amount: 1 }, { status: 404 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 1, amount: 0 }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 1, amount: 'x' }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 1, portionName: 'Eimer' }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 1, portionName: '1 Becher', portionCount: -1 }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', quick: { name: 'x' } }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', quick: { name: 'x', nutrients: { kcal: -5 } } }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', quick: { name: 'x', nutrients: { kcal: 'a' } } }, { status: 400 })
  await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: true, amount: 10 }) // (a bug, reported: true is food 1, logged)
  await call('post', '/api/days/2026-11-05/diary', {}, { status: 400 })

  // Changing and deleting entries
  for (const date of ['2026-11-05', '2026-11-06']) await call('get', `/api/days/${date}/diary`)
  const day5 = (await call('get', '/api/days/2026-11-05/diary')).body as { meals: { entries: { id: number; quick: boolean; portionName: string | null }[] }[] }
  const entries5 = day5.meals.flatMap((m) => m.entries)
  const food5 = entries5.find((e) => !e.quick)!
  await call('put', `/api/diary/${food5.id}`, { amount: 123.4 })
  await call('put', `/api/diary/${food5.id}`, { meal: 'snacks' })
  await call('put', `/api/diary/${food5.id}`, { meal: 'tea' }, { status: 400 })
  await call('put', `/api/diary/${food5.id}`, { amount: 0 }, { status: 400 })
  await call('put', `/api/diary/${food5.id}`, { portionName: 'Tasse', portionCount: 2 })
  await call('put', `/api/diary/${entries5[1].id}`, { meal: 'dinner', amount: 99 })
  await call('put', '/api/diary/99999', { amount: 1 }, { status: 404 })
  await call('put', '/api/diary/abc', { amount: 1 }, { status: 404 })
  const quick = (await call('post', '/api/days/2026-11-05/diary', { meal: 'snacks', quick: { name: 'Riegel', nutrients: { kcal: 210, protein: 10 } } })).body
  await call('put', `/api/diary/${quick.id}`, { name: ' Proteinriegel ', nutrients: { kcal: 220, fat: null } })
  await call('put', `/api/diary/${quick.id}`, { nutrients: { kcal: null, protein: 20, carbs: 20 } })
  await call('put', `/api/diary/${quick.id}`, { amount: 5 })
  const drittel = (await call('post', '/api/days/2026-11-05/diary', { meal: 'lunch', foodId: 4, portionName: 'Drittel' })).body
  await call('put', `/api/diary/${drittel.id}`, { meal: 'dinner' })
  await call('put', '/api/your-foods/4', { portions: [{ name: 'Scheibe', amount: 50 }] })
  await call('put', `/api/diary/${drittel.id}`, { portionName: 'Drittel', portionCount: 2 })
  await call('get', '/api/days/2026-11-05/diary')
  await call('delete', `/api/diary/${entries5[0].id}`)
  await call('delete', '/api/diary/abc')
  await call('delete', '/api/diary/99999')
  await call('get', '/api/days/2026-11-05/diary')

  // Copying
  await call('post', '/api/days/2026-12-08/diary/copy', { from: '2026-12-01', meal: 'breakfast' })
  await call('post', '/api/days/2026-12-08/diary/copy', { from: '2026-12-01', meal: 'breakfast', toMeal: 'snacks' })
  await call('post', '/api/days/2026-12-09/diary/copy', { from: '2026-12-02' })
  await call('post', '/api/days/2026-12-09/diary/copy', { from: '2026-10-01', meal: 'lunch' })
  await call('post', '/api/days/2026-12-09/diary/copy', { from: 'yesterday' }, { status: 400 })
  await call('post', '/api/days/2026-12-09/diary/copy', { from: '2026-12-02', meal: 'tea' }, { status: 400 })

  // Recipes
  await call('post', '/api/recipes', {
    name: 'Linsensuppe',
    cookedWeight: 1450,
    servings: 4,
    ingredients: [
      { foodId: 7, amount: 250 },
      { foodId: 9, amount: 500 },
      { foodId: 8, portionName: 'EL', portionCount: 2 },
      { refId: 'bls:F110100', amount: 120 },
    ],
  })
  await call('post', '/api/recipes', {
    name: 'Porridge',
    favourite: true,
    ingredients: [
      { foodId: 2, portionName: 'Tasse' },
      { foodId: 3, amount: 300 },
      { foodId: 6, amount: 90.5 },
    ],
  })
  await call('post', '/api/recipes', { name: 'Leer', ingredients: [] }, { status: 400 })
  await call('post', '/api/recipes', { name: '', ingredients: [{ foodId: 2, amount: 1 }] }, { status: 400 })
  await call('post', '/api/recipes', { name: 'Bad', cookedWeight: -1, ingredients: [{ foodId: 2, amount: 1 }] }, { status: 400 })
  await call('post', '/api/recipes', { name: 'Bad', servings: 'x', ingredients: [{ foodId: 2, amount: 1 }] }, { status: 400 })
  await call('post', '/api/recipes', { name: 'Bad', ingredients: [{ foodId: 99, amount: 1 }] }, { status: 400 })
  await call('post', '/api/recipes', { name: 'Bad', ingredients: [{ foodId: 2 }] }, { status: 400 })
  await call('post', '/api/recipes', { name: 'Bad', ingredients: [{ refId: 'bls:NOPE', amount: 1 }] }, { status: 400 })
  const recipes = (await call('get', '/api/recipes')).body as { foodId: number }[]
  const [soup, porridge] = recipes.map((r) => r.foodId).sort((a, b) => a - b)
  await call('post', '/api/recipes', { name: 'Nested', ingredients: [{ foodId: soup, amount: 100 }] }, { status: 400 })
  await call('get', `/api/recipes/${soup}`)
  await call('get', '/api/recipes/1', undefined, { status: 404 })
  await call('get', '/api/recipes/abc', undefined, { status: 404 })
  await call('put', `/api/recipes/${soup}`, { cookedWeight: null, servings: 5 })
  await call('put', `/api/recipes/${soup}`, { ingredients: [{ foodId: soup, amount: 5 }] }, { status: 400 })
  await call('put', `/api/recipes/${soup}`, {
    name: ' Rote Linsensuppe ',
    ingredients: [
      { foodId: 7, amount: 300 },
      { foodId: 9, amount: 400 },
    ],
  })
  await call('put', `/api/recipes/${porridge}`, { archived: true })
  await call('put', '/api/recipes/99', { name: 'x' }, { status: 404 })
  await call('put', '/api/your-foods/7', { nutrients: { kcal: 340, protein: 25, carbs: 50, fat: 1.6, fibre: 11.5 } })
  await call('get', `/api/recipes/${soup}`)
  await call('get', '/api/recipes?archived=1')
  await call('get', '/api/recipes?q=suppe')
  for (const date of ['2026-12-03', '2026-12-04', '2026-12-05'])
    await call('post', `/api/days/${date}/diary`, { meal: 'dinner', foodId: soup, portionName: 'Portion' })
  await call('post', '/api/days/2026-12-06/diary', { meal: 'dinner', foodId: soup, amount: 410 })

  // Combos
  await call('post', '/api/combos', {
    name: 'Frühstück',
    items: [
      { foodId: 2, portionName: 'Tasse', portionCount: 1 },
      { foodId: 3, amount: 200 },
      { refId: 'off:20283360', amount: 40 },
    ],
  })
  await call('post', '/api/combos', { name: 'Brotzeit', favourite: true, from: { date: '2026-11-10', meal: 'lunch' } })
  await call('post', '/api/combos', { name: 'Abend', from: { date: '2026-11-12', meal: 'dinner' } })
  await call('post', '/api/combos', { name: 'Leer', from: { date: '2026-10-12', meal: 'dinner' } }, { status: 400 })
  await call('post', '/api/combos', { name: 'Bad', from: { date: 'x', meal: 'dinner' } }, { status: 400 })
  await call('post', '/api/combos', { name: '', items: [{ foodId: 2, amount: 1 }] }, { status: 400 })
  await call('post', '/api/combos', { name: 'Bad', items: [] }, { status: 400 })
  await call('post', '/api/combos', {
    name: 'Kaffee',
    items: [
      { foodId: 5, amount: 250 },
      { foodId: 3, amount: 30 },
    ],
  })
  await call('post', '/api/combos', { name: 'Kaffee', items: [{ foodId: 5, amount: 300 }] })
  await call('get', '/api/combos')
  await call('get', '/api/combos?q=kaffee')
  await call('get', '/api/combos?q=milch')
  for (const id of ['1', '2', '3']) await call('get', `/api/combos/${id}`)
  for (const id of ['99', 'abc']) await call('get', `/api/combos/${id}`, undefined, { status: 404 })
  await call('put', '/api/combos/1', { favourite: true })
  await call('put', '/api/combos/1', {
    items: [
      { foodId: 2, amount: 70 },
      { foodId: 3, amount: 250 },
    ],
  })
  await call('put', '/api/combos/3', { name: ' Abendbrot ', archived: true })
  await call('put', '/api/combos/99', { name: 'x' }, { status: 404 })
  await call('put', '/api/combos/2', { name: '' }, { status: 400 })
  await call('post', '/api/days/2026-12-01/diary/combo', { comboId: 1, meal: 'breakfast' })
  await call('post', '/api/days/2026-12-02/diary/combo', { comboId: 1, meal: 'lunch', items: [{ foodId: 2, amount: 90 }] })
  await call('post', '/api/days/2026-12-03/diary/combo', { comboId: 4, meal: 'snacks' })
  await call('post', '/api/days/2026-12-04/diary/combo', { comboId: 5, meal: 'breakfast' })
  await call('post', '/api/days/2026-12-05/diary/combo', {
    comboId: 2,
    meal: 'lunch',
    items: [{ foodId: 4, amount: 90, portionName: 'Scheibe', portionCount: 2 }],
  })
  await call('post', '/api/days/2026-12-05/diary/combo', { comboId: 2, meal: 'lunch', items: [{ foodId: 4, amount: 0 }] }, { status: 400 })
  await call('post', '/api/days/2026-12-05/diary/combo', { comboId: 2, meal: 'lunch', items: [{ foodId: 99, amount: 1 }] }, { status: 400 })
  await call('post', '/api/days/2026-12-05/diary/combo', { comboId: 2, meal: 'lunch', items: [] }, { status: 400 })
  await call('post', '/api/days/2026-12-05/diary/combo', { comboId: 99, meal: 'lunch' }, { status: 404 })
  await call('post', '/api/days/2026-12-05/diary/combo', { comboId: 1, meal: 'x' }, { status: 400 })
  await call('post', '/api/days/x/diary/combo', { comboId: 1, meal: 'lunch' }, { status: 400 })
  for (const [meal, date] of [
    ['breakfast', '2026-12-07'],
    ['lunch', '2026-12-07'],
    ['dinner', '2026-12-10'],
    ['snacks', '2026-11-03'],
  ])
    await call('get', `/api/combos/suggestions?meal=${meal}&date=${date}`)
  for (const [meal, date] of [
    ['lunch', 'x'],
    ['tea', '2026-12-07'],
  ])
    await call('get', `/api/combos/suggestions?meal=${meal}&date=${date}`, undefined, { status: 400 })

  // Suggestions, search, lists
  for (const [meal, date] of [
    ['breakfast', '2026-12-07'],
    ['lunch', '2026-12-07'],
    ['dinner', '2026-12-07'],
    ['snacks', '2026-12-07'],
    ['breakfast', '2026-11-20'],
    ['dinner', '2026-12-31'],
    ['breakfast', '2027-03-01'],
  ])
    await call('get', `/api/diary/suggestions?meal=${meal}&date=${date}`)
  for (const [meal, date] of [
    ['lunch', 'x'],
    ['tea', '2026-12-07'],
  ])
    await call('get', `/api/diary/suggestions?meal=${meal}&date=${date}`, undefined, { status: 400 })
  for (const q of ['br', 'brot', 'milch', 'äpfel', 'apfel', 'linsen', 'suppe', 'hafer', 'x']) await call('get', `/api/foods/search?q=${encodeURIComponent(q)}`)
  await call('get', '/api/foods/search?q=brot&meal=lunch&date=2026-12-07')
  await call('get', '/api/foods/search?q=milch&meal=breakfast&date=2026-12-07&limit=2')
  await call('get', '/api/foods/search?q=milch&meal=breakfast&date=yesterday')
  await call('get', '/api/your-foods')
  await call('get', '/api/your-foods?q=milch')
  await call('get', '/api/your-foods?q=b')

  // Archive and delete foods and combos
  await call('delete', '/api/your-foods/10') // never used: deleted
  await call('delete', '/api/your-foods/9') // in a recipe: archived
  await call('delete', '/api/your-foods/5') // logged: archived
  await call('delete', '/api/your-foods/abc')
  await call('delete', '/api/your-foods/99')
  await call('get', '/api/your-foods?archived=1')
  await call('get', '/api/foods/search?q=kaffee')
  await call('get', '/api/diary/suggestions?meal=breakfast&date=2026-12-07')
  await call('put', '/api/your-foods/5', { archived: false })
  await call('delete', '/api/combos/2')
  await call('delete', '/api/combos/abc')
  await call('get', '/api/combos')
  await call('get', '/api/combos?archived=1')
  await call('get', '/api/days/2026-12-05/diary')

  // Day status
  for (const date of ['2026-11-09', '2026-11-10', '2026-11-11', 'abc', '2026-13-01']) await call('get', `/api/days/${date}/status`)
  await call('put', '/api/days/2026-12-07/status', { complete: true })
  await call('put', '/api/days/2026-12-07/status', { complete: false })
  await call('put', '/api/days/2026-12-08/status', { complete: true })
  await call('put', '/api/days/2026-11-09/status', { complete: false })
  await call('put', '/api/days/2026-11-09/status', { complete: 'yes' }, { status: 400 })
  await call('put', '/api/days/abc/status', { complete: true }, { status: 400 })
  await call('get', '/api/days/abc/diary') // (a bug, reported: a day that is no date answers 200)
  await call('get', '/api/days/2026-13-01/diary')

  // Energy, adaptive, history, check-in
  for (const date of ['2026-10-15', '2026-11-01', '2026-11-10', '2026-11-25', '2026-12-02', '2026-12-07', '2026-12-08'])
    await call('get', `/api/energy/${date}`)
  await call('get', '/api/energy/abc', undefined, { status: 400 })
  for (const date of ['2026-11-15', '2026-12-07']) await call('get', `/api/adaptive-tdee/${date}`)
  await call('get', '/api/adaptive-tdee/abc', undefined, { status: 400 })
  await call('post', '/api/adaptive-tdee/2026-12-07/accept')
  await call('get', '/api/energy/2026-12-07')
  await call('post', '/api/adaptive-tdee/2026-12-08/formula')
  await call('post', '/api/adaptive-tdee/2026-10-01/accept', undefined, { status: 400 }) // (no estimate yet)
  await call('post', '/api/adaptive-tdee/2026-10-01/formula')
  for (const [from, to, status] of [
    ['2026-11-01', '2026-12-07', 200],
    ['2026-10-01', '2026-10-31', 200],
    ['2026-12-01', '2026-11-01', 400],
    ['2025-01-01', '2026-12-07', 400], // (more than a year)
    ['x', '2026-12-07', 400],
  ] as const)
    await call('get', `/api/nutrition-history?from=${from}&to=${to}`, undefined, { status })
  for (const date of ['2026-12-07', '2026-11-25', '2026-11-03']) await call('get', `/api/check-in/${date}`)
  await call('get', '/api/check-in/abc', undefined, { status: 400 })
  await call('get', '/api/supplements')
  await call('get', '/api/export-diary.csv')
  // Absurd numbers (JSON's 1e999 is Infinity; huge products overflow), after the export
  async function raw(method: 'put' | 'post', path: string, body: string, expected?: Expected) {
    const answer = await send(app, method, path, body, expected)
    texts.push(`${method.toUpperCase()} ${path} ${body} -> ${answer.status} ${answer.text}`)
    return answer
  }
  await raw(
    'post',
    '/api/your-foods',
    '{"name":"Huge","unit":"g","nutrients":{"kcal":1e300},"portions":[{"name":"Inf","amount":1e999},{"name":"Big","amount":1e300}]}',
  )
  await call('get', '/api/your-foods?q=huge')
  await raw('post', '/api/days/2026-12-10/diary', '{"meal":"lunch","foodId":1,"amount":1e308}') // (a bug, reported: logged, its amount and kcal null)
  await raw('post', '/api/days/2026-12-10/diary', '{"meal":"lunch","foodId":1,"portionName":"1 Becher","portionCount":1e307}') // (a bug, reported: logged, its amount and nutrients null)
  await raw('post', '/api/days/2026-12-10/diary', '{"meal":"lunch","quick":{"name":"x","nutrients":{"kcal":1e999}}}', { status: 400 })
  await call('get', '/api/days/2026-12-10/diary')
  await call('get', '/api/energy/2026-12-10')
  // Last: foods refused for a barcode another food (or the same one, without leading zeros) has. Their inserts are
  // rolled back, which gives the id back on SQLite but not on Postgres (a sequence never goes back), so the next new
  // food would get another id there.
  await call('post', '/api/your-foods', { ...skyr, name: 'Other', barcodes: ['04056489000000'] }, { status: 400 })
  await call('post', '/api/your-foods', { ...skyr, name: 'Barcodes twice', barcodes: ['5555', ' 5555 ', '', '00005555'] }, { status: 400 })
  await call('get', '/api/your-foods/0012345678905', undefined, { status: 404 })
  await call('get', '/api/foods/barcode/04056489000000')
  return texts
}

describe.each(testDatabases.slice(1))('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test(
    'the diary and energy routes answer byte for byte as on SQLite in memory',
    async () => {
      const reference = await diaryAnswers(testDatabases[0])
      expect(reference.length).toBeGreaterThan(450)
      expect(await diaryAnswers(database)).toEqual(reference)
    },
    longTest(120_000),
  )
})
