import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import request from 'supertest'
import { createApp } from '../app.ts'
import { completePastDays } from '../diary/diary.ts'
import { nutrientColumns } from '../diary/foods.ts'
import { fixtureFiles, ontFixtureZip, zipFiles } from './fixture-zip.ts'
import { matchActivity } from './import.ts'
import { ontDay, parseCsv } from './ont.ts'
import { testApp } from '../test-databases.ts'

async function setup() {
  const { app, db, orm } = await testApp()
  return { db, app, orm }
}

const upload = (app: ReturnType<typeof createApp>, query: string, zip = ontFixtureZip()) =>
  request(app).post(`/api/import/ont${query}`).set('Content-Type', 'application/zip').send(zip)

test('files a timestamp under its diary day like ONT', () => {
  expect(ontDay('2026-10-06T01:30:00.000', 240)).toBe('2026-10-05') // before the 04:00 boundary
  expect(ontDay('2026-10-06T04:00:00.000', 240)).toBe('2026-10-06')
  expect(ontDay('2026-10-07T00:00:00.000Z', 240)).toBe('2026-10-07') // a day label stays
  expect(ontDay('2026-10-07T00:30:00.000', 0)).toBe('2026-10-07')
})

test('reads ONT CSV with quotes, doubled quotes and line breaks', () => {
  expect(parseCsv('ID,Name\n1,"Brot, ""dunkel""\nfrisch"\n2,x\n')).toEqual([
    { id: '1', name: 'Brot, "dunkel"\nfrisch' },
    { id: '2', name: 'x' },
  ])
})

test('maps ONT activities to the 2024 Compendium', () => {
  expect(matchActivity({ code: '12150', name: 'running', description: 'general', mets: 8.3, type: 'running' })).toEqual({ code: '12150', exact: true })
  // 02080 is "ski machine" in 2024: the closest rowing ergometer instead.
  expect(matchActivity({ code: '02080', name: 'rowing machine', description: 'moderate effort', mets: 7, type: 'conditioningExercise' })).toEqual({
    code: '02070',
    exact: false,
  })
  expect(matchActivity({ code: '19260', name: 'snowshoeing', description: 'general', mets: 5.3, type: 'winterActivities' }).code).toBe('19075')
  expect(matchActivity({ code: '99999', name: 'custom', description: '', mets: 0, type: 'conditioningExercise' })).toEqual({ code: '02060', exact: false })
})

test('a dry run counts what would be imported and writes nothing', async () => {
  const { db, app } = await setup()
  const { body } = await upload(app, '?dryRun=1').expect(200)
  expect(body).toMatchObject({
    format: 'json',
    dayStartMinutes: 240,
    from: '2026-10-05',
    to: '2026-10-07',
    diary: { total: 9, new: 9, days: 3, withFood: 3, quickAdds: 1, newFoods: 2, conflictDates: [] },
    weights: { total: 3, new: 3, conflictDates: [] },
    activities: { total: 3, new: 3, approximate: [{ name: 'rowing machine', code: '02070' }, { name: 'custom', code: '02060' }] },
    profile: { lastWeight: { date: '2026-10-07', kg: 82.6 }, lastCalorieGoal: { kcal: 2310, proteinG: 150 }, goalSettings: { kcalAdjustment: -300 } },
  })
  expect(db.prepare('SELECT count(*) AS n FROM diary_entries').get()!.n).toBe(0)
})

test('imports diary items as snapshots, custom foods and recipes as your foods', async () => {
  const { db, app, orm } = await setup()
  const { body } = await upload(app, '').expect(200)
  expect(body).toMatchObject({ entries: 9, foods: 2, weights: 3, activities: 3, completeDays: 0 })

  const day = (await request(app).get('/api/days/2026-10-05/diary')).body
  const entries = day.meals.flatMap((meal: { entries: object[] }) => meal.entries)
  expect(entries.map((e: { name: string }) => e.name)).toEqual([
    'Kernige Haferflocken',
    'Frische Vollmilch 3,5 %',
    'Linsensuppe (selbst gekocht)',
    'Chili sin Carne',
    'Ritter Sport Ganze Haselnüsse', // logged at 01:30 the next morning, before the 04:00 boundary
  ])
  // The first of two copies of one id wins (60 g, not 80 g); sodium in mg → salt.
  expect(entries[0]).toMatchObject({ foodId: null, amount: 60, unit: 'g', nutrients: { kcal: 223.2, protein: 8.1, salt: 0.02 } })
  // An old OFF row (no dataVersion) has sodium in grams: 0.04 g/100 ml → 0.1 g salt per 100 ml.
  expect(entries[1]).toMatchObject({ amount: 200, unit: 'ml', nutrients: { kcal: 128, salt: 0.2 } })
  expect(entries[2]).toMatchObject({ amount: 350, portionName: 'Serving', portionCount: 1, nutrients: { kcal: 287 } })
  expect(entries[3]).toMatchObject({ amount: 450, portionCount: 1, nutrients: { kcal: 441 } })

  const foods = (await request(app).get('/api/your-foods')).body
  expect(foods.map((f: { name: string; kind: string; uses: number }) => [f.name, f.kind, f.uses])).toEqual(
    expect.arrayContaining([
      ['Linsensuppe (selbst gekocht)', 'own', 2],
      ['Chili sin Carne', 'own', 1],
    ]),
  )
  const chili = foods.find((f: { name: string }) => f.name === 'Chili sin Carne')
  expect(chili).toMatchObject({ unit: 'g', nutrients: { kcal: 98, salt: 0.95 }, portions: [{ name: 'Serving', amount: 450 }] })

  // ONT's Quick add stays a quick add; the FDC banana keeps its amount without a food.
  const next = (await request(app).get('/api/days/2026-10-06/diary')).body
  const lunch = next.meals.find((m: { key: string }) => m.key === 'lunch').entries
  expect(lunch[0]).toMatchObject({ name: 'Kantine Mittag', quick: true, amount: null, nutrients: { kcal: 750, protein: 35, sugar: null } })
  const snacks = (await request(app).get('/api/days/2026-10-07/diary')).body.meals.find((m: { key: string }) => m.key === 'snacks')
  expect(snacks.entries.map((e: { name: string; amount: number }) => [e.name, e.amount])).toEqual([
    ['Bananas, raw', 118],
    ['Skyr Natur', 150], // blank id: imported with a key derived from its fields
  ])
  expect(db.prepare("SELECT count(*) AS n FROM day_status WHERE complete = 1").get()!.n).toBe(0)
  expect(await completePastDays(orm.em.fork(), '2026-12-01')).toEqual([]) // imported days aren't completed for being over
})

test('imports weights (last per day) and activities with ONT kcal', async () => {
  const { app } = await setup()
  await upload(app, '').expect(200)
  expect((await request(app).get('/api/weights?from=2026-10-05&to=2026-10-07')).body.weighIns).toEqual([
    { date: '2026-10-05', kg: 82.4 },
    { date: '2026-10-06', kg: 82.1 },
    { date: '2026-10-07', kg: 82.6 },
  ])
  const run = (await request(app).get('/api/days/2026-10-05/activities')).body
  expect(run).toEqual([expect.objectContaining({ source: 'manual', code: '12150', minutes: 30, kcal: 345.6, note: 'ONT: running (general)' })])
  const rowing = (await request(app).get('/api/days/2026-10-06/activities')).body
  expect(rowing[0]).toMatchObject({ code: '02070', minutes: 20, kcal: 150 }) // the kcal the user corrected in ONT
  const custom = (await request(app).get('/api/days/2026-10-07/activities')).body
  expect(custom[0]).toMatchObject({ code: '02060', minutes: 1, kcal: 200 })
})

test('importing the same file twice adds nothing', async () => {
  const { db, app } = await setup()
  await upload(app, '?markComplete=1').expect(200)
  const count = () => db.prepare('SELECT (SELECT count(*) FROM diary_entries) + (SELECT count(*) FROM foods) + (SELECT count(*) FROM activities) AS n').get()!.n
  const before = count()
  const dry = (await upload(app, '?dryRun=1').expect(200)).body
  expect(dry).toMatchObject({ diary: { new: 0, alreadyImported: 9, newFoods: 0, conflictDates: [] }, weights: { new: 0, same: 3 }, activities: { new: 0 } })
  const { body } = await upload(app, '?markComplete=1').expect(200)
  expect(body).toMatchObject({ entries: 0, foods: 0, weights: 0, activities: 0 })
  expect(count()).toBe(before)
  expect(db.prepare('SELECT count(*) AS n FROM day_status WHERE complete = 1').get()!.n).toBe(3)
})

test('importing again does not bring back what you deleted since', async () => {
  const { db, app } = await setup()
  await upload(app, '').expect(200)
  const entries = () => db.prepare('SELECT id, name FROM diary_entries ORDER BY id').all() as { id: number; name: string }[]
  const deleted = entries().find((entry) => entry.name === 'Kernige Haferflocken')!
  await request(app).delete(`/api/diary/${deleted.id}`).expect(204)
  // Chili sin Carne: its entry, then the food itself
  const chili = entries().find((entry) => entry.name === 'Chili sin Carne')!
  const chiliFood = Number(db.prepare('SELECT food_id FROM diary_entries WHERE id = ?').get(chili.id)!.food_id)
  await request(app).delete(`/api/diary/${chili.id}`).expect(204)
  await request(app).delete(`/api/your-foods/${chiliFood}`).expect(204)
  const activity = db.prepare('SELECT id FROM activities ORDER BY id LIMIT 1').get()!
  await request(app).delete(`/api/activities/${activity.id}`).expect(204)
  await request(app).delete('/api/weights/2026-10-05').expect(204)
  await request(app).put('/api/weights/2026-10-06').send({ kg: 81 }).expect(200) // corrected by hand
  const left = entries().length

  const dry = (await upload(app, '?dryRun=1').expect(200)).body
  expect(dry).toMatchObject({
    diary: { new: 0, alreadyImported: 9, newFoods: 0 },
    activities: { new: 0, alreadyImported: 3 },
    weights: { new: 0, alreadyImported: 3, conflictDates: [] },
  })
  const { body } = await upload(app, '?weights=replace').expect(200)
  expect(body).toMatchObject({ entries: 0, foods: 0, activities: 0, weights: 0 })
  expect((await request(app).get('/api/weights?from=2026-10-05&to=2026-10-07')).body.weighIns).toEqual([
    { date: '2026-10-06', kg: 81 },
    { date: '2026-10-07', kg: 82.6 },
  ])
  expect(entries()).toHaveLength(left)
  expect(entries().map((entry) => entry.name)).not.toContain('Kernige Haferflocken')
  expect(db.prepare('SELECT count(*) AS n FROM activities').get()!.n).toBe(2)
  expect(db.prepare("SELECT count(*) AS n FROM foods WHERE name = 'Chili sin Carne'").get()!.n).toBe(0)
})

test('a recipe never logged in ONT becomes one of your foods too', async () => {
  const { app } = await setup()
  const files = fixtureFiles('json')
  const recipes = JSON.parse(files['user_recipes.json'])
  recipes.push({ ...recipes[0], id: 'never-logged', name: 'Linsencurry' })
  const zip = zipFiles({ ...files, 'user_recipes.json': JSON.stringify(recipes) })
  expect((await upload(app, '?dryRun=1', zip).expect(200)).body.diary.newFoods).toBe(3)
  expect((await upload(app, '', zip).expect(200)).body.foods).toBe(3)
  const foods = (await request(app).get('/api/your-foods?q=linsencurry')).body
  expect(foods).toMatchObject([{ name: 'Linsencurry', nutrients: { kcal: 98 }, portions: [{ name: 'Serving', amount: 450 }] }])
})

test('dates with your own entries are skipped or replaced', async () => {
  const { app } = await setup()
  await request(app).post('/api/days/2026-10-05/diary').send({ meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
  await request(app).put('/api/weights/2026-10-06').send({ kg: 80 })
  await request(app).put('/api/weights/2026-10-05').send({ kg: 82.4 }) // the same as ONT: no conflict
  const dry = (await upload(app, '?dryRun=1')).body
  expect(dry.diary.conflictDates).toEqual(['2026-10-05'])
  expect(dry.weights).toMatchObject({ new: 1, same: 1, conflictDates: ['2026-10-06'] })

  const skipped = (await upload(app, '?diary=skip&weights=skip')).body
  expect(skipped).toMatchObject({ entries: 4, weights: 1, skippedDates: ['2026-10-05'] })
  const names = async (date: string) =>
    (await request(app).get(`/api/days/${date}/diary`)).body.meals.flatMap((m: { entries: { name: string }[] }) => m.entries.map((e) => e.name))
  expect(await names('2026-10-05')).toEqual(['Mine'])
  expect((await request(app).get('/api/weight/2026-10-06')).body.weighIn).toBe(80)

  // Again with replace: your entry goes, ONT's come in; the already imported ones are not doubled.
  const replaced = (await upload(app, '?diary=replace&weights=replace')).body
  expect(replaced).toMatchObject({ entries: 5, weights: 1 })
  expect(await names('2026-10-05')).not.toContain('Mine')
  expect(await names('2026-10-05')).toHaveLength(5)
  expect(await names('2026-10-06')).toHaveLength(2)
  expect((await request(app).get('/api/weight/2026-10-06')).body.weighIn).toBe(82.1)
})

test('marks the imported days complete on request', async () => {
  const { app } = await setup()
  expect((await upload(app, '?markComplete=1')).body.completeDays).toBe(3)
  expect((await request(app).get('/api/days/2026-10-06/status')).body.complete).toBe(true)
})

test('an imported food and diary entry look like ones made in the app', async () => {
  // Linsensuppe with a barcode as its code, so the food gets one.
  const files = fixtureFiles('json')
  const intakes = files['user_intake.json'].replaceAll('5e0f2b1a-77c4-4d0e-b8a1-9c2d3e4f5a61', '04012345678901')
  const imported = await setup()
  await upload(imported.app, '', zipFiles({ ...files, 'user_intake.json': intakes })).expect(200)
  const row = (db: DatabaseSync, sql: string, ...params: SQLInputValue[]) => db.prepare(sql).get(...params)!
  const without = (record: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))
  const foodRows = (db: DatabaseSync, id: number) => ({
    food: without(row(db, 'SELECT * FROM foods WHERE id = ?', id), 'id', 'created_at', 'updated_at'),
    portions: db.prepare('SELECT name, amount, position FROM food_portions WHERE food_id = ?').all(id),
    barcodes: db.prepare('SELECT barcode FROM food_barcodes WHERE food_id = ?').all(id),
  })
  const entryRow = (db: DatabaseSync, name: string, date: string) =>
    without(row(db, 'SELECT * FROM diary_entries WHERE name = ? AND date = ?', name, date), 'id', 'created_at', 'sort', 'food_id')

  // The same food typed into the food form, logged the same way, and the same quick add, in a new database.
  const soupId = Number(row(imported.db, "SELECT id FROM foods WHERE name LIKE 'Linsensuppe%'").id)
  const soup = (await request(imported.app).get(`/api/your-foods/${soupId}`)).body
  expect(soup.barcodes).toEqual(['04012345678901'])
  const made = await setup()
  const { name, brand, unit, nutrients, portions, barcodes } = soup
  const food = (await request(made.app).post('/api/your-foods').send({ name, brand, unit, nutrients, portions, barcodes }).expect(201)).body
  expect(foodRows(made.db, food.foodId)).toEqual(foodRows(imported.db, soupId))

  await request(made.app).post('/api/days/2026-10-05/diary').send({ meal: 'lunch', foodId: food.foodId, portionName: 'Serving', portionCount: 1 }).expect(201)
  const quick = { name: 'Kantine Mittag', nutrients: { kcal: 750, protein: 35, carbs: 80, fat: 28 } }
  await request(made.app).post('/api/days/2026-10-06/diary').send({ meal: 'lunch', quick }).expect(201)
  for (const [entryName, date] of [['Linsensuppe (selbst gekocht)', '2026-10-05'], ['Kantine Mittag', '2026-10-06']]) {
    const mine = entryRow(made.db, entryName, date)
    const theirs = entryRow(imported.db, entryName, date)
    // Nutrients: ONT's snapshot (per 100 × amount ÷ 100) and ours (per 100 × amount/100) may differ in the last bit.
    for (const column of nutrientColumns) {
      if (theirs[column] === null) expect(mine[column]).toBeNull()
      else expect(mine[column]).toBeCloseTo(theirs[column] as number, 9)
    }
    expect(without(mine, ...nutrientColumns)).toEqual(without(theirs, ...nutrientColumns))
  }
})

test('imports the CSV variant', async () => {
  const { app } = await setup()
  const { body } = await upload(app, '', ontFixtureZip('csv')).expect(200)
  expect(body).toMatchObject({ entries: 3, foods: 1, weights: 0, activities: 1 })
  const day = (await request(app).get('/api/days/2026-10-05/diary')).body
  expect(day.totals.kcal).toBe(638.2) // 223.2 + 128 + 287, as from the JSON
})

test('refuses files that are not an ONT export', async () => {
  const { app } = await setup()
  expect((await upload(app, '?dryRun=1', Buffer.from('hello'))).status).toBe(400)
  const other = zipFiles({ 'readme.txt': 'hi' })
  expect((await upload(app, '?dryRun=1', other)).body.error).toMatch(/not an OpenNutriTracker export/)
  const broken = zipFiles({ ...fixtureFiles('json'), 'user_intake.json': '[{' })
  expect((await upload(app, '?dryRun=1', broken)).body.error).toBe('user_intake.json is not valid JSON.')
  expect((await request(app).post('/api/import/ont?dryRun=1')).status).toBe(400)
})

test('refuses an export that unpacks to more data than fits in memory', async () => {
  const { app } = await setup()
  const huge = zipFiles({ ...fixtureFiles('json'), 'user_intake.json': `[${' '.repeat(25 * 1024 * 1024)}]` })
  expect(huge.length).toBeLessThan(1024 * 1024) // a small upload
  const { body } = await upload(app, '?dryRun=1', huge).expect(400)
  expect(body.error).toMatch(/too big to import/)
})
