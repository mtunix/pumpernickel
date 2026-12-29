import request from 'supertest'
import { testApp } from '../testing/test-databases.ts'

test('the waist is asked for every 7 days until changed; 7, 14, 28 or null (never) only, and exported as waist_every', async () => {
  const { app } = await testApp()
  expect((await request(app).get('/api/settings').expect(200)).body.waistEvery).toBe(7)
  for (const waistEvery of ['7', 0, 8, true, false])
    await request(app).put('/api/settings').send({ units: 'imperial', waistEvery }).expect(400, { error: 'waistEvery is 7, 14 or 28 days, or null.' })
  expect((await request(app).get('/api/settings').expect(200)).body).toMatchObject({ units: 'metric', waistEvery: 7 }) // nothing written
  for (const waistEvery of [14, 28, null])
    expect((await request(app).put('/api/settings').send({ waistEvery }).expect(200)).body).toMatchObject({ units: 'metric', waistEvery })
  expect((await request(app).get('/api/export.json').expect(200)).body.app_settings).toContainEqual({ key: 'waist_every', value: 'null' })
})
