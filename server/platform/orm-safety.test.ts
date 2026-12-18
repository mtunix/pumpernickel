// MikroORM writes every value into the SQL text instead of binding it (orm.ts), so its quoting is all that stands
// between a request's text and the SQL. On every database (test-databases.ts): hostile strings come back exactly as
// they went in, through insert, insertMany, upsert, nativeUpdate and the API, they find exactly their own rows as
// conditions (also with operators, and through plainRows' query builder), and no other row of any table changes.
import request from 'supertest'
import type { EntityManager } from '@mikro-orm/core'
import { Food } from '../diary/your-foods.ts'
import { MealName } from '../diary/meals.ts'
import { plainRows } from './orm-types.ts'
import { appWithoutLogin, firstUserEm, longTest, type TestDatabase, testDatabases } from '../testing/test-databases.ts'

/** Quotes, backslashes, placeholders, dollar quoting, an E string, a tautology, a comment, odd unicode, identifiers. */
const hostile = [
  "'",
  "''",
  '"',
  '\\',
  "\\'",
  "\\''",
  '?',
  '??',
  '$1',
  '$$x$$',
  "$$'$$",
  "E'x'",
  "E'\\''",
  "' OR '1'='1",
  "x'; DELETE FROM foods; --",
  "x');DROP TABLE weights;--",
  'x\n-- y',
  'x\r\n--',
  '/* x',
  'ab‮cd', // right-to-left override
  'Ünïcödé 😀 ﬁ 中文',
  '`x`',
  '[x]',
  '"x" [y] `z`',
  '%_\\%',
  ':name',
  '@x',
]

/** Every row of every table, as text, table by table (to see that nothing changed but what a test wrote). */
async function everything(em: EntityManager, except: string[]) {
  const tables: Record<string, string[]> = {}
  for (const meta of em.getMetadata().getAll().values()) {
    if (!meta.tableName || except.includes(meta.tableName) || meta.virtual || meta.embeddable) continue
    tables[meta.tableName] = (await plainRows(em, meta.class as never, {})).map((row) => JSON.stringify(row)).sort()
  }
  return tables
}

async function seeded(database: TestDatabase) {
  const { orm } = await database.open()
  const app = appWithoutLogin(orm)
  // Rows in other tables, which must stay as they are.
  await request(app).put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }).expect(200)
  await request(app).put('/api/weights/2026-11-02').send({ kg: 80.5 }).expect(200)
  await request(app).post('/api/exercises').send({ name: 'Squat', groupIds: [] }).expect(201)
  await request(app)
    .post('/api/days/2026-11-02/diary')
    .send({ meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 300 } } })
    .expect(201)
  return { app, orm }
}

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('hostile strings go in and come out exactly through insert, insertMany and nativeUpdate', async () => {
    const { orm } = await seeded(database)
    const em = await firstUserEm(orm)
    const before = await everything(em, ['foods'])
    const food = (name: string, brand: string | null) => ({
      kind: 'own',
      name,
      brand,
      unit: 'g',
      kcal: 1,
      favourite: 0,
      archived: 0,
      createdAt: 't',
      updatedAt: 't',
    })
    const ids = []
    for (const text of hostile) ids.push(await em.insert(Food, food(text, text)))
    await em.insertMany(
      Food,
      hostile.map((text) => food(`many ${text}`, null)),
    )
    const rows = await plainRows(em, Food, {}, { fields: ['id', 'name', 'brand'], orderBy: { id: 'asc' } })
    expect(rows.map((row) => row.name)).toEqual([...hostile, ...hostile.map((text) => `many ${text}`)])
    expect(rows.slice(0, hostile.length).map((row) => row.brand)).toEqual(hostile)

    // Each one, as a condition, finds its own row and changes only it.
    for (const [i, text] of hostile.entries()) {
      expect((await em.find(Food, { name: text })).map((row) => row.id)).toEqual([ids[i]])
      expect((await plainRows(em, Food, { brand: text }, { fields: ['id'] })).map((row) => row.id)).toEqual([ids[i]])
      expect(await em.count(Food, { name: { $ne: text }, brand: { $ne: null } })).toBe(hostile.length - 1)
      expect(await em.nativeUpdate(Food, { name: text }, { brand: `changed ${text}${text}` })).toBe(1)
    }
    const inList = await plainRows(em, Food, { name: { $in: [hostile[0], hostile[13], 'nothing'] } }, { fields: ['id'], orderBy: { id: 'asc' } })
    expect(inList.map((row) => row.id)).toEqual([ids[0], ids[13]])
    const either = await em.find(Food, { $or: [{ name: hostile[5] }, { brand: `changed ${hostile[9]}${hostile[9]}` }] }, { orderBy: { id: 'asc' } })
    expect(either.map((row) => row.id)).toEqual([ids[5], ids[9]])
    const changed = await plainRows(em, Food, { id: { $in: ids } }, { fields: ['brand'], orderBy: { id: 'asc' } })
    expect(changed.map((row) => row.brand)).toEqual(hostile.map((text) => `changed ${text}${text}`))

    expect(await em.nativeDelete(Food, { name: hostile[14] })).toBe(1)
    expect(await em.count(Food, {})).toBe(2 * hostile.length - 1)
    expect(await everything(em, ['foods'])).toEqual(before)
  })

  test('hostile strings as the key and the value of an upsert', async () => {
    const { orm } = await seeded(database)
    const em = await firstUserEm(orm)
    const before = await everything(em, ['meal_names'])
    for (const text of hostile) await em.upsert(MealName, { meal: text, name: text })
    for (const text of hostile) await em.upsert(MealName, { meal: text, name: `new ${text}` })
    const rows = await plainRows(em, MealName, {}, { fields: ['meal', 'name'] })
    expect(rows.map((row) => [row.meal, row.name]).sort()).toEqual(hostile.map((text) => [text, `new ${text}`]).sort())
    for (const text of hostile) expect(await plainRows(em, MealName, { meal: text }, { fields: ['name'] })).toEqual([{ name: `new ${text}` }])
    expect(await everything(em, ['meal_names'])).toEqual(before)
  })

  test(
    'hostile strings through the API: your foods and their list, entries, quick adds, combos and meal names',
    async () => {
      const { app, orm } = await seeded(database)
      const before = await everything(await firstUserEm(orm), ['foods', 'food_portions', 'diary_entries', 'combos', 'combo_items', 'meal_names'])
      for (const text of hostile) {
        const { body: food } = await request(app)
          .post('/api/your-foods')
          .send({ name: text, brand: text, unit: 'g', nutrients: { kcal: 10 }, portions: [{ name: text, amount: 5 }] })
          .expect(201)
        expect([food.name, food.brand, food.portions]).toEqual([text, text, [{ name: text, amount: 5 }]])
        expect((await request(app).get(`/api/your-foods/${food.foodId}`).expect(200)).body.name).toBe(text)
        const { body: entry } = await request(app)
          .post('/api/days/2026-11-03/diary')
          .send({ meal: 'dinner', foodId: food.foodId, portionName: text })
          .expect(201)
        expect([entry.name, entry.brand, entry.portionName]).toEqual([text, text, text])
        const { body: quick } = await request(app)
          .post('/api/days/2026-11-03/diary')
          .send({ meal: 'snacks', quick: { name: text, nutrients: { kcal: 1 } } })
          .expect(201)
        expect(quick.name).toBe(text)
        const { body: combo } = await request(app)
          .post('/api/combos')
          .send({ name: text, items: [{ foodId: food.foodId, amount: 1 }] })
          .expect(201)
        expect(combo.name).toBe(text)
        await request(app)
          .put('/api/meals')
          .send([{ key: 'lunch', name: text }])
          .expect(200)
        expect((await request(app).get('/api/meals')).body[1]).toEqual({ key: 'lunch', name: text })
      }
      const listed = (await request(app).get('/api/your-foods').expect(200)).body as { name: string }[]
      expect(listed.map((food) => food.name).sort()).toEqual([...hostile].sort())
      const day = (await request(app).get('/api/days/2026-11-03/diary').expect(200)).body
      expect(day.meals[2].entries.map((entry: { name: string }) => entry.name)).toEqual(hostile)
      expect(day.meals[3].entries.map((entry: { name: string }) => entry.name)).toEqual(hostile)
      expect(await everything(await firstUserEm(orm), ['foods', 'food_portions', 'diary_entries', 'combos', 'combo_items', 'meal_names'])).toEqual(before)
      // The one quick add of the seed is still there, as it was.
      expect((await request(app).get('/api/days/2026-11-02/diary')).body.meals[1].entries.map((entry: { name: string }) => entry.name)).toEqual(['Soup'])
    },
    longTest(30_000),
  ) // 27 strings × 8 requests: over 5 seconds on PGlite while the whole suite runs
})
