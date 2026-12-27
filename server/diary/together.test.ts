// A save and what follows from it are written together or not at all: with a write that fails half way (a trigger
// refuses it, on both databases), the rows are as before.
import { SqlitePlatform } from '@mikro-orm/sql'
import request from 'supertest'
import type { Orm } from '../platform/orm.ts'
import { testApp } from '../testing/test-databases.ts'

/** Every write (event) of table for which condition holds is refused from now on, until the test is over. */
async function refuseWrites(orm: Orm, event: 'INSERT' | 'UPDATE', table: string, condition: string) {
  const sqlite = orm.em.getPlatform() instanceof SqlitePlatform
  const run = (sql: string) => orm.em.fork().getConnection().execute(sql)
  if (sqlite) await run(`CREATE TRIGGER refuse BEFORE ${event} ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT, 'no room'); END`)
  else {
    await run("CREATE OR REPLACE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no room'; END $$")
    await run(`CREATE TRIGGER refuse BEFORE ${event} ON ${table} FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION refuse()`)
  }
  onTestFinished(async () => void (await run(sqlite ? 'DROP TRIGGER refuse' : `DROP TRIGGER refuse ON ${table}`))) // (Postgres's tables are the next test's too)
}

test('a changed food and the recipes it is in', async () => {
  const { app, orm } = await testApp()
  await request(app)
    .post('/api/your-foods')
    .send({ name: 'Hafer', unit: 'g', nutrients: { kcal: 370 } })
    .expect(201)
  await request(app)
    .post('/api/recipes')
    .send({ name: 'Porridge', ingredients: [{ foodId: 1, amount: 100 }] })
    .expect(201)
  await refuseWrites(orm, 'UPDATE', 'foods', "NEW.kind = 'recipe'")
  const changed = await request(app)
    .put('/api/your-foods/1')
    .send({ nutrients: { kcal: 380 } })
  expect(changed.status).toBeGreaterThanOrEqual(400)
  const kcal = async (id: number) => (await request(app).get(`/api/your-foods/${id}`).expect(200)).body.nutrients.kcal
  expect([await kcal(1), await kcal(2)]).toEqual([370, 370])
})

test('the names of the meals', async () => {
  const { app, orm } = await testApp()
  await refuseWrites(orm, 'INSERT', 'meal_names', "NEW.meal = 'dinner'")
  const changed = await request(app)
    .put('/api/meals')
    .send([
      { key: 'lunch', name: 'Mittag' },
      { key: 'dinner', name: 'Abend' },
    ])
  expect(changed.status).toBeGreaterThanOrEqual(400)
  expect((await request(app).get('/api/meals').expect(200)).body.map((meal: { name: string }) => meal.name)).toEqual(['Breakfast', 'Lunch', 'Dinner', 'Snacks'])
})
