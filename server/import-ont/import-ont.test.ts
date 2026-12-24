import type { EntityManager } from '@mikro-orm/core'
import { SqlitePlatform } from '@mikro-orm/sql'
import request from 'supertest'
import { Activity } from '../activities/entities.ts'
import type { createApp } from '../app.ts'
import { completePastDays } from '../diary/diary.ts'
import { DayStatus, DiaryEntry, Food, FoodBarcode, FoodPortion } from '../diary/entities.ts'
import { nutrientKeys } from '../../shared/food-data/item.ts'
import { plainRows } from '../platform/orm-types.ts'
import { Weight } from '../body/entities.ts'
import { fixtureFiles, ontFixtureZip, zipFiles } from './fixture-zip.ts'
import { matchActivity } from './import.ts'
import { ImportedItem } from './entities.ts'
import { ontDay, parseCsv } from './ont.ts'
import { send } from '../testing/requests.ts'
import { testApp } from '../testing/test-databases.ts'
import { userEm } from '../platform/owner.ts'
import { firstUserId } from '../platform/users.ts'

async function setup() {
  const { app, orm } = await testApp()
  const user = await firstUserId(orm.em.fork())
  return { app, orm, em: () => userEm(orm, user) } // what the tests look at: the first user's, a fork of its own each time
}

const upload = (app: ReturnType<typeof createApp>, query: string, zip = ontFixtureZip()) =>
  request(app).post(`/api/import/ont${query}`).set('Content-Type', 'application/zip').set('X-Pumpernickel', '1').send(zip)

test('files a timestamp under its diary day like ONT', () => {
  expect(ontDay('2026-10-06T01:30:00.000', 240)).toBe('2026-10-05') // before the 04:00 boundary
  expect(ontDay('2026-10-06T04:00:00.000', 240)).toBe('2026-10-06')
  expect(ontDay('2026-10-07T00:00:00.000Z', 240)).toBe('2026-10-07') // a day label stays
  expect(ontDay('2026-10-07T00:30:00.000', 0)).toBe('2026-10-07')
})

test('a timestamp of a day no calendar has is not a date (refused, never stored or rolled into the next day)', () => {
  for (const timestamp of ['2026-02-30T00:00:00.000', '2026-13-01T12:00:00.000', '2026-02-30T01:30:00.000', '2026-04-31'])
    expect(() => ontDay(timestamp, 240), timestamp).toThrow(`Not a date: ${timestamp}`)
  expect(ontDay('2028-02-29T12:00:00.000', 240)).toBe('2028-02-29') // a leap day is one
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
  const { em, app } = await setup()
  const { body } = await upload(app, '?dryRun=1').expect(200)
  expect(body).toMatchObject({
    format: 'json',
    dayStartMinutes: 240,
    from: '2026-10-05',
    to: '2026-10-07',
    diary: { total: 9, new: 9, days: 3, withFood: 3, quickAdds: 1, newFoods: 2, conflictDates: [] },
    weights: { total: 3, new: 3, conflictDates: [] },
    activities: {
      total: 3,
      new: 3,
      approximate: [
        { name: 'rowing machine', code: '02070' },
        { name: 'custom', code: '02060' },
      ],
    },
    profile: { lastWeight: { date: '2026-10-07', kg: 82.6 }, lastCalorieGoal: { kcal: 2310, proteinG: 150 }, goalSettings: { kcalAdjustment: -300 } },
  })
  expect(await em().count(DiaryEntry)).toBe(0)
})

test('imports diary items as snapshots, custom foods and recipes as your foods', async () => {
  const { em, app, orm } = await setup()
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
  expect(await em().count(DayStatus, { complete: 1 })).toBe(0)
  expect(await completePastDays(userEm(orm, await firstUserId(orm.em.fork())), '2026-12-01')).toEqual([]) // imported days aren't completed for being over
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
  const { em, app } = await setup()
  await upload(app, '?markComplete=1').expect(200)
  const count = async () => (await em().count(DiaryEntry)) + (await em().count(Food)) + (await em().count(Activity))
  const before = await count()
  const dry = (await upload(app, '?dryRun=1').expect(200)).body
  expect(dry).toMatchObject({ diary: { new: 0, alreadyImported: 9, newFoods: 0, conflictDates: [] }, weights: { new: 0, same: 3 }, activities: { new: 0 } })
  const { body } = await upload(app, '?markComplete=1').expect(200)
  expect(body).toMatchObject({ entries: 0, foods: 0, weights: 0, activities: 0 })
  expect(await count()).toBe(before)
  expect(await em().count(DayStatus, { complete: 1 })).toBe(3)
})

test('importing again does not bring back what you deleted since', async () => {
  const { em, app } = await setup()
  await upload(app, '').expect(200)
  const entries = () => plainRows(em(), DiaryEntry, {}, { fields: ['id', 'name', 'foodId'], orderBy: { id: 'asc' } })
  const deleted = (await entries()).find((entry) => entry.name === 'Kernige Haferflocken')!
  await request(app).delete(`/api/diary/${deleted.id}`).set('X-Pumpernickel', '1').expect(204)
  // Chili sin Carne: its entry, then the food itself
  const chili = (await entries()).find((entry) => entry.name === 'Chili sin Carne')!
  await request(app).delete(`/api/diary/${chili.id}`).set('X-Pumpernickel', '1').expect(204)
  await request(app).delete(`/api/your-foods/${chili.foodId}`).set('X-Pumpernickel', '1').expect(204)
  const [activity] = await plainRows(em(), Activity, {}, { fields: ['id'], orderBy: { id: 'asc' }, limit: 1 })
  await request(app).delete(`/api/activities/${activity.id}`).set('X-Pumpernickel', '1').expect(204)
  await request(app).delete('/api/weights/2026-10-05').set('X-Pumpernickel', '1').expect(204)
  await request(app).put('/api/weights/2026-10-06').send({ kg: 81 }).expect(200) // corrected by hand
  const left = (await entries()).length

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
  expect(await entries()).toHaveLength(left)
  expect((await entries()).map((entry) => entry.name)).not.toContain('Kernige Haferflocken')
  expect(await em().count(Activity)).toBe(2)
  expect(await em().count(Food, { name: 'Chili sin Carne' })).toBe(0)
})

describe('the import does what the dry run says', () => {
  /** What is stored, a line per row: a row made or changed shows as a line that wasn't there. */
  async function rows(em: EntityManager) {
    const lines = async (table: Promise<object[]>) => (await table).map((row) => JSON.stringify(row))
    return {
      entries: await lines(plainRows(em, DiaryEntry, {}, { fields: ['id', 'name', 'date'] })),
      foods: await lines(plainRows(em, Food, {}, { fields: ['id', 'name'] })),
      weights: await lines(plainRows(em, Weight, {}, { fields: ['date', 'kg'] })),
      activities: await lines(plainRows(em, Activity, {}, { fields: ['id', 'date', 'note'] })),
    }
  }

  /** A dry run, then the import with every clash replaced: the counts of both and of the rows made are the same; those counts. */
  async function dryRunThenImport({ app, em }: Awaited<ReturnType<typeof setup>>, zip: ReturnType<typeof ontFixtureZip>) {
    const dry = (await upload(app, '?dryRun=1', zip).expect(200)).body
    const before = await rows(em())
    const { entries, foods, weights, activities } = (await upload(app, '?diary=replace&weights=replace&activities=replace', zip).expect(200)).body
    const after = await rows(em())
    const made = (kind: keyof typeof after) => after[kind].filter((row) => !before[kind].includes(row)).length
    const said = {
      entries: dry.diary.new,
      foods: dry.diary.newFoods,
      weights: dry.weights.new + dry.weights.conflictDates.length,
      activities: dry.activities.new,
    }
    expect({ entries, foods, weights, activities }).toEqual(said)
    expect({ entries: made('entries'), foods: made('foods'), weights: made('weights'), activities: made('activities') }).toEqual(said)
    return said
  }

  /** Deletes every food, their entries first: a food with entries would only be archived. */
  async function deleteFoods({ app, em }: Awaited<ReturnType<typeof setup>>) {
    for (const { id } of await plainRows(em(), DiaryEntry, { foodId: { $ne: null } }, { fields: ['id'] })) await send(app, 'delete', `/api/diary/${id}`)
    for (const { id } of await plainRows(em(), Food, {}, { fields: ['id'] })) await send(app, 'delete', `/api/your-foods/${id}`)
    expect(await em().count(Food)).toBe(0)
  }

  const nothing = { entries: 0, foods: 0, weights: 0, activities: 0 }

  test.each([
    { format: 'json', first: { entries: 9, foods: 2, weights: 3, activities: 3 } },
    { format: 'csv', first: { entries: 3, foods: 1, weights: 0, activities: 1 } },
  ] as const)('$format: the first time, again, and after its foods were deleted', async ({ format, first }) => {
    const s = await setup()
    const zip = ontFixtureZip(format)
    expect(await dryRunThenImport(s, zip)).toEqual(first)
    expect(await dryRunThenImport(s, zip)).toEqual(nothing)
    await deleteFoods(s)
    expect(await dryRunThenImport(s, zip)).toEqual(nothing)
  })

  test('a food deleted since that a new entry needs is made again', async () => {
    const s = await setup()
    await dryRunThenImport(s, ontFixtureZip('csv')) // one entry of the soup
    await deleteFoods(s)
    // The soup, for its second entry, and the chili, never imported.
    expect(await dryRunThenImport(s, ontFixtureZip('json'))).toEqual({ entries: 6, foods: 2, weights: 3, activities: 2 })
  })

  test('skipping a date, a deleted food only its entries need is not made again', async () => {
    const s = await setup()
    await dryRunThenImport(s, ontFixtureZip('csv'))
    // ONT's second soup is on the 6th, the chili on the 5th. Yours comes before the soup's entry goes: after it, SQLite
    // would give yours that entry's id, and the import take it for its own.
    await send(s.app, 'post', '/api/days/2026-10-06/diary', { meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
    await deleteFoods(s)
    const { body } = await upload(s.app, '?diary=skip', ontFixtureZip()).expect(200)
    expect(body).toMatchObject({ foods: 1, skippedDates: ['2026-10-06'] })
    expect(await plainRows(s.em(), Food, {}, { fields: ['name'] })).toEqual([{ name: 'Chili sin Carne' }])
  })

  test('with rows of yours on its dates', async () => {
    const s = await setup()
    await send(s.app, 'post', '/api/days/2026-10-05/diary', { meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
    await send(s.app, 'put', '/api/weights/2026-10-06', { kg: 80 })
    await send(s.app, 'put', '/api/weights/2026-10-05', { kg: 82.4 }) // the same as ONT's: stays
    await send(s.app, 'post', '/api/days/2026-10-05/activities', { code: '12150', minutes: 10 })
    expect(await dryRunThenImport(s, ontFixtureZip())).toEqual({ entries: 9, foods: 2, weights: 2, activities: 3 })
    expect((await rows(s.em())).entries.join()).not.toContain('Mine')
    expect(await s.em().count(Activity)).toBe(3)
  })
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
  await request(app)
    .post('/api/days/2026-10-05/diary')
    .send({ meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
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
  const without = (record: object, ...keys: string[]) => Object.fromEntries(Object.entries(record).filter(([key]) => !keys.includes(key)))
  const foodRows = async (em: EntityManager, id: number) => ({
    food: without((await plainRows(em, Food, { id }))[0], 'id', 'createdAt', 'updatedAt', 'userId'),
    portions: await plainRows(em, FoodPortion, { foodId: id }, { fields: ['name', 'amount', 'position'], orderBy: { position: 'asc' } }),
    barcodes: await plainRows(em, FoodBarcode, { foodId: id }, { fields: ['barcode'], orderBy: { position: 'asc' } }),
  })
  const entryRow = async (em: EntityManager, name: string, date: string) =>
    without((await plainRows(em, DiaryEntry, { name, date }))[0], 'id', 'createdAt', 'sort', 'foodId', 'userId')

  // The same food typed into the food form, logged the same way, and the same quick add, in a new database. (The
  // imported rows read first: with TEST_DATABASE_URL the new database is the same one, emptied.)
  const [{ id: soupId }] = await plainRows(imported.em(), Food, { name: 'Linsensuppe (selbst gekocht)' }, { fields: ['id'] })
  const soup = (await request(imported.app).get(`/api/your-foods/${soupId}`)).body
  expect(soup.barcodes).toEqual(['04012345678901'])
  const importedFood = await foodRows(imported.em(), soupId)
  const days = [
    ['Linsensuppe (selbst gekocht)', '2026-10-05'],
    ['Kantine Mittag', '2026-10-06'],
  ]
  const importedEntries = await Promise.all(days.map(([entryName, date]) => entryRow(imported.em(), entryName, date)))
  const made = await setup()
  const { name, brand, unit, nutrients, portions, barcodes } = soup
  const food = (await request(made.app).post('/api/your-foods').send({ name, brand, unit, nutrients, portions, barcodes }).expect(201)).body
  expect(await foodRows(made.em(), food.foodId)).toEqual(importedFood)

  await request(made.app).post('/api/days/2026-10-05/diary').send({ meal: 'lunch', foodId: food.foodId, portionName: 'Serving', portionCount: 1 }).expect(201)
  const quick = { name: 'Kantine Mittag', nutrients: { kcal: 750, protein: 35, carbs: 80, fat: 28 } }
  await request(made.app).post('/api/days/2026-10-06/diary').send({ meal: 'lunch', quick }).expect(201)
  for (const [i, [entryName, date]] of days.entries()) {
    const mine = await entryRow(made.em(), entryName, date)
    const theirs = importedEntries[i]
    // Nutrients: ONT's snapshot (per 100 × amount ÷ 100) and ours (per 100 × amount/100) may differ in the last bit.
    for (const key of nutrientKeys) {
      if (theirs[key] === null) expect(mine[key]).toBeNull()
      else expect(mine[key]).toBeCloseTo(theirs[key] as number, 9)
    }
    expect(without(mine, ...nutrientKeys)).toEqual(without(theirs, ...nutrientKeys))
  }
})

test('an import that fails part way writes nothing at all', async () => {
  const { em, app, orm } = await setup()
  // Activities are written after the entries, foods and weigh-ins: a trigger refuses them.
  const sqlite = orm.em.getPlatform() instanceof SqlitePlatform
  const refuse = sqlite
    ? ["CREATE TRIGGER refuse BEFORE INSERT ON activities BEGIN SELECT RAISE(ABORT, 'no room'); END"]
    : [
        "CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no room'; END $$",
        'CREATE TRIGGER refuse BEFORE INSERT ON activities FOR EACH ROW EXECUTE FUNCTION refuse()',
      ]
  for (const sql of refuse) await em().getConnection().execute(sql)
  const { status } = await upload(app, '?markComplete=1')
  expect(status).toBeGreaterThanOrEqual(400)
  const counts = [
    await em().count(DiaryEntry),
    await em().count(Food),
    await em().count(FoodPortion),
    await em().count(Weight),
    await em().count(Activity),
    await em().count(DayStatus),
    await em().count(ImportedItem),
  ]
  expect(counts).toEqual([0, 0, 0, 0, 0, 0, 0])
  await em()
    .getConnection()
    .execute(sqlite ? 'DROP TRIGGER refuse' : 'DROP TRIGGER refuse ON activities')
  expect((await upload(app, '?markComplete=1').expect(200)).body).toMatchObject({ entries: 9, foods: 2, weights: 3, activities: 3, completeDays: 3 })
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
  expect((await request(app).post('/api/import/ont?dryRun=1').set('X-Pumpernickel', '1')).status).toBe(400)
})

test('refuses an export that unpacks to more data than fits in memory', async () => {
  const { app } = await setup()
  const huge = zipFiles({ ...fixtureFiles('json'), 'user_intake.json': `[${' '.repeat(25 * 1024 * 1024)}]` })
  expect(huge.length).toBeLessThan(1024 * 1024) // a small upload
  const { body } = await upload(app, '?dryRun=1', huge).expect(400)
  expect(body.error).toMatch(/too big to import/)
})
