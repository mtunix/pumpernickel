// The rest timer's setting (GET/PUT /api/settings): silent until changed, off, silent or sound only.
import request from 'supertest'
import { testApp } from '../testing/test-databases.ts'

test('the rest timer is silent until changed; off, silent or sound only, and exported as rest_timer', async () => {
  const app = (await testApp()).app
  expect((await request(app).get('/api/settings').expect(200)).body.restTimer).toBe('silent')
  for (const restTimer of ['loud', '', true, null])
    await request(app).put('/api/settings').send({ units: 'imperial', restTimer }).expect(400, { error: 'restTimer is off, silent or sound.' })
  expect((await request(app).get('/api/settings').expect(200)).body).toMatchObject({ units: 'metric', restTimer: 'silent' }) // nothing written
  for (const restTimer of ['off', 'silent', 'sound'])
    expect((await request(app).put('/api/settings').send({ restTimer }).expect(200)).body).toMatchObject({ units: 'metric', restTimer })
  expect((await request(app).get('/api/export.json').expect(200)).body.app_settings).toContainEqual({ key: 'rest_timer', value: '"sound"' })
})
