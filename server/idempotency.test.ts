import request from 'supertest'
import { testApp } from './test-databases.ts'

async function newApp() {
  const { app, db } = await testApp()
  return { app, db }
}

const quick = { meal: 'breakfast', quick: { name: 'Riegel', nutrients: { kcal: 200 } } }

test('a POST replayed with the same key returns the first answer and creates nothing new', async () => {
  const { app } = await newApp()
  const first = await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k1').send(quick).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k1').send(quick).expect(201)
  expect(again.body).toEqual(first.body)
  expect(again.headers['idempotent-replay']).toBe('true')
  const day = await request(app).get('/api/days/2026-11-10/diary')
  expect(day.body.meals[0].entries).toHaveLength(1)
  // another key is another entry
  await request(app).post('/api/days/2026-11-10/diary').set('Idempotency-Key', 'k2').send(quick).expect(201)
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries).toHaveLength(2)
})

test('without a key nothing changes: every POST counts', async () => {
  const { app } = await newApp()
  await request(app).post('/api/days/2026-11-10/diary').send(quick).expect(201)
  await request(app).post('/api/days/2026-11-10/diary').send(quick).expect(201)
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.meals[0].entries).toHaveLength(2)
})

test('empty answers (204) are replayed too', async () => {
  const { app } = await newApp()
  const { body: entry } = await request(app).post('/api/days/2026-11-10/diary').send(quick)
  await request(app).delete(`/api/diary/${entry.id}`).set('Idempotency-Key', 'd1').expect(204)
  const replay = await request(app).delete(`/api/diary/${entry.id}`).set('Idempotency-Key', 'd1').expect(204)
  expect(replay.headers['idempotent-replay']).toBe('true')

})

test('a refusal is not stored: retried with the same key after fixing its cause, the write goes through', async () => {
  const { app } = await newApp()
  const run = { code: '12150', minutes: 30 }
  const refused = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(400)
  expect(refused.body.error).toMatch(/weight first/)
  await request(app).put('/api/weights/2026-11-10').send({ kg: 80 }).expect(200)
  const saved = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/activities').set('Idempotency-Key', 'a1').send(run).expect(201)
  expect(again.headers['idempotent-replay']).toBe('true')
  expect(again.body).toEqual(saved.body)
})

test('a combo log replayed after a lost answer gives the same entries', async () => {
  const { app } = await newApp()
  const { body: food } = await request(app).post('/api/your-foods').send({ name: 'Skyr', unit: 'g', nutrients: { kcal: 60 } })
  const { body: combo } = await request(app).post('/api/combos').send({ name: 'Frühstück', items: [{ foodId: food.foodId, amount: 200 }] })
  const body = { comboId: combo.id, meal: 'breakfast' }
  const first = await request(app).post('/api/days/2026-11-10/diary/combo').set('Idempotency-Key', 'c1').send(body).expect(201)
  const again = await request(app).post('/api/days/2026-11-10/diary/combo').set('Idempotency-Key', 'c1').send(body).expect(201)
  expect(again.body.entries.map((e: { id: number }) => e.id)).toEqual(first.body.entries.map((e: { id: number }) => e.id))
  expect((await request(app).get('/api/days/2026-11-10/diary')).body.totals.kcal).toBe(120)
})

test('the same key on another route is refused; GETs ignore the header', async () => {
  const { app } = await newApp()
  await request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'w1').send({ kg: 80 }).expect(200)
  await request(app).put('/api/weights/2026-11-11').set('Idempotency-Key', 'w1').send({ kg: 81 }).expect(422)
  await request(app).get('/api/weight/2026-11-10').set('Idempotency-Key', 'w1').expect(200)
})

test('keys older than 7 days are forgotten', async () => {
  const { app, db } = await newApp()
  db.prepare("INSERT INTO idempotency_keys (key, method, path, status, body, created_at) VALUES ('old', 'PUT', '/x', 200, NULL, '2020-01-01T00:00:00Z')").run()
  await request(app).put('/api/weights/2026-11-10').set('Idempotency-Key', 'new').send({ kg: 80 }).expect(200)
  expect(db.prepare('SELECT key FROM idempotency_keys').all().map((row) => row.key)).toEqual(['new'])
})
