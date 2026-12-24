// What the exercises' routes decide (exercises.routes.ts): what they are sent, checked, and the statuses. Their older
// tests are in plan.routes.test.ts, extras.test.ts and app.test.ts.
import request from 'supertest'
import { testApp } from '../testing/test-databases.ts'

test('a name of more than 80 characters is refused (400) by adding, copying and changing, nothing written', async () => {
  const app = (await testApp()).app
  const longest = 'N'.repeat(80)
  const tooLong = { error: "An exercise's name has at most 80 characters." }
  const { body: dips } = await request(app)
    .post('/api/exercises')
    .send({ name: ` ${longest} `, groupIds: [] })
    .expect(201)
  expect(dips.name).toBe(longest)

  await request(app)
    .post('/api/exercises')
    .send({ name: `${longest}N`, groupIds: [] })
    .expect(400, tooLong)
  await request(app)
    .post(`/api/exercises/${dips.id}/copy`)
    .send({ name: 'C'.repeat(81) })
    .expect(400, tooLong)
  await request(app)
    .put(`/api/exercises/${dips.id}`)
    .send({ ...dips, name: `${longest}N` })
    .expect(400, tooLong)
  await request(app)
    .put(`/api/exercises/${dips.id}`)
    .set('Accept-Language', 'de')
    .send({ ...dips, name: `${longest}N` })
    .expect(400, { error: 'Der Name einer Übung hat höchstens 80 Zeichen.' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([dips])
})

test("a changed exercise's name is trimmed; a blank one or none is refused (400), nothing written", async () => {
  const app = (await testApp()).app
  const { body: dips } = await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(201)
  for (const name of ['', '  ', undefined, 7])
    await request(app)
      .put(`/api/exercises/${dips.id}`)
      .send({ ...dips, name })
      .expect(400, { error: 'Give the exercise a name.' })
  expect((await request(app).get('/api/exercises').expect(200)).body).toEqual([dips])
  const { body: renamed } = await request(app)
    .put(`/api/exercises/${dips.id}`)
    .send({ ...dips, name: ' Ring dips ' })
    .expect(200)
  expect(renamed.name).toBe('Ring dips')
})
