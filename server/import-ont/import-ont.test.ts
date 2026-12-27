import type { EntityManager } from '@mikro-orm/core'
import { SqlitePlatform } from '@mikro-orm/sql'
import request from 'supertest'
import { insertActivities } from '../activities/activities.ts'
import { Activity } from '../activities/entities.ts'
import type { createApp } from '../app.ts'
import { completePastDays, insertEntries } from '../diary/diary.ts'
import { DayStatus, DiaryEntry, Food, FoodBarcode, FoodPortion } from '../diary/entities.ts'
import { addDays } from '../../shared/dates.ts'
import { nutrientKeys } from '../../shared/food-data/item.ts'
import { plainRows } from '../platform/orm-types.ts'
import { Weight } from '../body/entities.ts'
import { fixtureFiles, ontFixtureZip, zipFiles } from './fixture-zip.ts'
import { matchActivity } from './import.ts'
import { ImportedItem } from './entities.ts'
import { ontDay, parseCsv, parseOntExport } from './ont.ts'
import { send } from '../testing/requests.ts'
import { captureQueries, testApp } from '../testing/test-databases.ts'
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

test("a NUL in an export's texts, which no database takes, is left out of them", () => {
  const files = fixtureFiles('json')
  const intakes = JSON.parse(files['user_intake.json']) as { meal: { name: string } }[]
  intakes[0].meal.name = 'Oat\0s'
  const parsed = parseOntExport(new Map(Object.entries({ ...files, 'user_intake.json': JSON.stringify(intakes) })))
  expect(parsed.intakes[0].name).toBe('Oats')
  const csv = fixtureFiles('csv')
  const withNul = Object.fromEntries(Object.entries(csv).map(([name, text]) => [name, text.replaceAll('a', 'a\0')]))
  expect(parseOntExport(new Map(Object.entries(withNul)))).toEqual(parseOntExport(new Map(Object.entries(csv))))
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

describe('a row of yours that took the id of a deleted imported one is yours (SQLite gives the last id again)', () => {
  /** The rows of a kind the import remembers, by id. */
  const idsOf = async (em: EntityManager, kind: string) => (await plainRows(em, ImportedItem, { kind }, { fields: ['rowId'] })).map((row) => row.rowId)

  test('an entry and an activity: their date clashes, and replacing takes them', async () => {
    const { app, em } = await setup()
    await upload(app, '', ontFixtureZip('csv')).expect(200) // one activity and three entries, all on the 5th
    for (const { id } of await plainRows(em(), DiaryEntry, {}, { fields: ['id'] })) await send(app, 'delete', `/api/diary/${id}`)
    for (const { id } of await plainRows(em(), Activity, {}, { fields: ['id'] })) await send(app, 'delete', `/api/activities/${id}`)
    await send(app, 'post', '/api/days/2026-10-05/diary', { meal: 'lunch', quick: { name: 'Mine', nutrients: { kcal: 500 } } })
    await send(app, 'put', '/api/weights/2026-10-05', { kg: 80 }) // (the kcal need it)
    await send(app, 'post', '/api/days/2026-10-05/activities', { code: '12150', minutes: 10, note: 'Mine' })
    if (em().getPlatform() instanceof SqlitePlatform) {
      expect(await idsOf(em(), 'intake')).toContain((await plainRows(em(), DiaryEntry, {}, { fields: ['id'] }))[0].id)
      expect(await idsOf(em(), 'activity')).toContain((await plainRows(em(), Activity, {}, { fields: ['id'] }))[0].id)
    }

    const files = fixtureFiles('json')
    const activities = JSON.parse(files['user_activity.json'])
    const zip = zipFiles({ ...files, 'user_activity.json': JSON.stringify([...activities, { ...activities[0], id: 'one-more-on-the-5th' }]) })
    const dry = (await upload(app, '?dryRun=1', zip).expect(200)).body
    expect(dry.diary.conflictDates).toEqual(['2026-10-05'])
    expect(dry.activities.conflictDates).toEqual(['2026-10-05'])
    await upload(app, '?diary=replace&activities=replace', zip).expect(200)
    expect(await em().count(DiaryEntry, { name: 'Mine' })).toBe(0)
    expect(await em().count(Activity, { note: 'Mine' })).toBe(0)
  })

  test("an imported activity stays the import's: another one on its date is no clash, and replacing leaves it", async () => {
    const { app, em } = await setup()
    await upload(app, '', ontFixtureZip('csv')).expect(200) // one activity, on the 5th
    const [first] = await plainRows(em(), Activity, {}, { fields: ['id'] })
    const files = fixtureFiles('json')
    const activities = JSON.parse(files['user_activity.json'])
    const zip = zipFiles({ ...files, 'user_activity.json': JSON.stringify([...activities, { ...activities[0], id: 'one-more-on-the-5th' }]) })
    expect((await upload(app, '?dryRun=1', zip).expect(200)).body.activities.conflictDates).toEqual([])
    await upload(app, '?activities=replace', zip).expect(200)
    expect((await plainRows(em(), Activity, {}, { fields: ['id'] })).map((row) => row.id)).toContain(first.id)
  })

  test('a food: the entries that need the deleted one get it made again, not yours', async () => {
    const { app, em } = await setup()
    await upload(app, '', ontFixtureZip('csv')).expect(200) // the soup, with one entry
    for (const { id } of await plainRows(em(), DiaryEntry, {}, { fields: ['id'] })) await send(app, 'delete', `/api/diary/${id}`)
    for (const { id } of await plainRows(em(), Food, {}, { fields: ['id'] })) await send(app, 'delete', `/api/your-foods/${id}`)
    await send(app, 'post', '/api/your-foods', { name: 'Mine', unit: 'g', nutrients: { kcal: 100 }, portions: [], barcodes: [] })

    expect((await upload(app, '', ontFixtureZip()).expect(200)).body.foods).toBe(2)
    const foods = new Map((await plainRows(em(), Food, {}, { fields: ['id', 'name'] })).map((food) => [food.id, food.name]))
    const entries = await plainRows(em(), DiaryEntry, { foodId: { $ne: null } }, { fields: ['name', 'foodId'] })
    expect(entries.map((entry) => foods.get(entry.foodId!))).toEqual(entries.map((entry) => entry.name))
  })
})

test('years of logging are written in batches: more of it takes hardly more statements, in the order logged', async () => {
  const { app, em, orm } = await setup()
  const files = fixtureFiles('json')
  const [intake] = JSON.parse(files['user_intake.json'])
  const [activity] = JSON.parse(files['user_activity.json'])
  const at = (row: object, i: number) => JSON.parse(JSON.stringify({ ...row, id: `many-${i}` }).replaceAll(/2026-10-0\d/g, addDays('2025-01-01', i % 100)))
  const many = <T>(count: number, of: (i: number) => T) => Array.from({ length: count }, (_, i) => of(i))
  const zip = zipFiles({
    'user_intake.json': JSON.stringify(many(1000, (i) => at(intake, i))),
    'user_activity.json': JSON.stringify(many(100, (i) => at(activity, i))),
    'weight_log.json': JSON.stringify(many(100, (i) => ({ date: addDays('2025-01-01', i), weightKg: 80 }))),
  })
  const queries = captureQueries(orm)
  const { body } = await upload(app, '?markComplete=1', zip).expect(200)
  const sent = queries.length
  expect(body).toMatchObject({ entries: 1000, activities: 100, weights: 100, completeDays: 100 })
  expect(sent).toBeLessThan(150)
  const day = await plainRows(em(), DiaryEntry, { date: '2025-01-01' }, { fields: ['id', 'sort'], orderBy: { id: 'asc' } })
  expect(day.map((entry) => entry.sort)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  const remembered = await plainRows(em(), ImportedItem, { kind: 'intake', key: { $in: many(10, (i) => `many-${i * 100}`) } }, { orderBy: { rowId: 'asc' } })
  expect(remembered.map((item) => [item.key, item.rowId])).toEqual(day.map((entry, i) => [`many-${i * 100}`, entry.id]))
})

test('entries go after those already in their meal', async () => {
  const { app, em } = await setup()
  await upload(app, '').expect(200)
  const files = fixtureFiles('json')
  const intakes = JSON.parse(files['user_intake.json'])
  const more = ['one-more', 'and-another'].map((id) => ({ ...intakes[0], id }))
  const [first] = await plainRows(em(), DiaryEntry, { name: 'Kernige Haferflocken' }, { fields: ['date', 'meal'] })
  const meal = () => plainRows(em(), DiaryEntry, { date: first.date, meal: first.meal }, { fields: ['id', 'sort'], orderBy: { sort: 'asc', id: 'asc' } })
  const before = await meal()
  expect(before.map((entry) => entry.sort)).toEqual([1, 2])

  await upload(app, '', zipFiles({ ...files, 'user_intake.json': JSON.stringify([...intakes, ...more]) })).expect(200)
  const after = await meal()
  expect(after.slice(0, 2)).toEqual(before)
  expect(after.map((entry) => entry.sort)).toEqual([1, 2, 3, 4])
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

test('your entries and activities on the clashing dates are removed in batches, not one by one', async () => {
  const { app, em, orm } = await setup()
  const mine = (i: number) => ({ date: '2026-10-05', meal: 'lunch' as const, foodId: null, name: `Mine ${i}`, brand: null, amount: null, unit: null })
  const nutrients = { kcal: 1, protein: null, carbs: null, sugar: null, fat: null, saturatedFat: null, fibre: null, salt: null }
  await insertEntries(
    em(),
    Array.from({ length: 300 }, (_, i) => ({ ...mine(i), portionName: null, portionCount: null, nutrients })),
  )
  await insertActivities(
    em(),
    Array.from({ length: 300 }, () => ({ date: '2026-10-05', code: '02060', minutes: 1, kcal: 1, note: '' })),
  )
  const queries = captureQueries(orm)
  await upload(app, '?diary=replace&activities=replace').expect(200)
  // (on a Postgres server the table's name comes after its schema's)
  const deletes = (table: string) => queries.filter((query) => new RegExp(`delete from \\S*\\b${table}\\b`).test(query)).length
  expect([deletes('diary_entries'), deletes('activities')]).toEqual([2, 2]) // 200 and 100
  expect(await em().count(DiaryEntry, { name: { $like: 'Mine%' } })).toBe(0)
  expect(await em().count(Activity, { kcal: 1 })).toBe(0)
})

test('marks the imported days complete on request', async () => {
  const { app } = await setup()
  expect((await upload(app, '?markComplete=1')).body.completeDays).toBe(3)
  expect((await request(app).get('/api/days/2026-10-06/status')).body.complete).toBe(true)
})

test('without the request, a day marked complete already stays complete; the others are incomplete, not completed for being over', async () => {
  const { app, em } = await setup()
  await send(app, 'put', '/api/days/2026-10-06/status', { complete: true })
  await upload(app, '').expect(200)
  await completePastDays(em())
  const marks = await plainRows(em(), DayStatus, {}, { fields: ['date', 'complete'], orderBy: { date: 'asc' } })
  expect(marks.map(({ date, complete }) => [date, complete])).toEqual([
    ['2026-10-05', 0],
    ['2026-10-06', 1],
    ['2026-10-07', 0],
  ])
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

test('refuses a broken file or a row that is none by the name of the file, the dry run as the import', async () => {
  const { app } = await setup()
  const refused = async (files: Record<string, string>, error: string) => {
    const zip = zipFiles({ ...fixtureFiles('json'), ...files })
    for (const query of ['?dryRun=1', '']) expect((await upload(app, query, zip).expect(400)).body).toEqual({ error })
  }
  await refused({ 'tracked_day_boundary.json': '{' }, 'tracked_day_boundary.json is not valid JSON.')
  await refused({ 'user_intake.json': '[null]' }, 'user_intake.json has an entry without fields.')
  await refused({ 'user_recipes.json': '["soup"]' }, 'user_recipes.json has an entry without fields.')
})

describe('values below 0, which no food or entry can have', () => {
  const intake = (over: object, meal: object = {}) => ({
    id: 'below',
    dateTime: '2026-10-05T12:00:00.000',
    type: 'lunch',
    amount: 100,
    unit: 'g',
    ...over,
    meal: { code: 'soup', name: 'Soup', source: 'custom', mealUnit: 'g', nutriments: { energyKcal100: 50 }, ...meal },
  })
  const recipe = (over: object) => ({ id: 'r', name: 'Stew', totalWeightG: 900, servingsCount: 3, aggregatedNutrimentsPer100: { energyKcal100: 90 }, ...over })
  const inDiary = 'The diary item "Soup" of 2026-10-05 has an amount, a serving or an energy below 0.'
  const inRecipes = 'The recipe "Stew" has a weight, portions or an energy below 0.'

  test.each([
    ['an amount', { 'user_intake.json': [intake({ amount: -50 })] }, inDiary],
    ['a serving', { 'user_intake.json': [intake({}, { servingQuantity: -5 })] }, inDiary],
    ['an energy', { 'user_intake.json': [intake({}, { nutriments: { energyKcal100: -5 } })] }, inDiary],
    ['a recipe weight', { 'user_intake.json': [], 'user_recipes.json': [recipe({ totalWeightG: -900 })] }, inRecipes],
    ['a recipe energy', { 'user_intake.json': [], 'user_recipes.json': [recipe({ aggregatedNutrimentsPer100: { energyKcal100: -1 } })] }, inRecipes],
  ])('%s: the dry run refuses it as the import does, naming the item', async (_what, files, error) => {
    const { app } = await setup()
    const zip = zipFiles(Object.fromEntries(Object.entries(files).map(([name, rows]) => [name, JSON.stringify(rows)])))
    for (const query of ['?dryRun=1', '']) expect((await upload(app, query, zip).expect(400)).body, query).toEqual({ error })
  })
})

test('refuses an export that unpacks to more data than fits in memory', async () => {
  const { app } = await setup()
  const huge = zipFiles({ ...fixtureFiles('json'), 'user_intake.json': `[${' '.repeat(25 * 1024 * 1024)}]` })
  expect(huge.length).toBeLessThan(1024 * 1024) // a small upload
  const { body } = await upload(app, '?dryRun=1', huge).expect(400)
  expect(body.error).toMatch(/too big to import/)
})
