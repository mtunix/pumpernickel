import request from 'supertest'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'
import { testDatabases } from './test-databases.ts'
import { navyBodyFatPct } from './waist.ts'

// On every database the ORM's tables are tested on (test-databases.ts).
describe.each(testDatabases)('$name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  async function newApp() {
    const { db, orm } = await database.open()
    return createApp(db, {}, { orm })
  }

  test('one waist measurement per date: add, replace, read with the last one, delete', async () => {
    const app = await newApp()
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90 }).expect(200, { date: '2026-11-02', cm: 90, neckCm: null })
    await request(app).put('/api/waist/2026-11-09').send({ cm: 89 }).expect(200)
    await request(app).put('/api/waist/2026-11-09').send({ cm: 88.5 }).expect(200)

    const none = { neckCm: null, lastNeck: null, bodyFatPct: null }
    await request(app).get('/api/waist/2026-11-09').expect(200, { date: '2026-11-09', cm: 88.5, last: { date: '2026-11-09', cm: 88.5 }, ...none })
    await request(app).get('/api/waist/2026-11-12').expect(200, { date: '2026-11-12', cm: null, last: { date: '2026-11-09', cm: 88.5 }, ...none })
    await request(app).get('/api/waist/2026-11-01').expect(200, { date: '2026-11-01', cm: null, last: null, ...none })
    await request(app).get('/api/waist?from=2026-11-01&to=2026-11-30').expect(200, [
      { date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null },
      { date: '2026-11-09', cm: 88.5, neckCm: null, bodyFatPct: null },
    ])

    await request(app).delete('/api/waist/2026-11-09').expect(204)
    await request(app).get('/api/waist').expect(200, [{ date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null }])
  })

  test('refuses what is no waist in cm', async () => {
    const app = await newApp()
    await request(app).put('/api/waist/2026-11-02').send({ cm: '90' }).expect(400)
    await request(app).put('/api/waist/2026-11-02').send({ cm: 5 }).expect(400)
    await request(app).put('/api/waist/today').send({ cm: 90 }).expect(400)
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90, neckCm: 120 }).expect(400)
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90, neckCm: '39' }).expect(400)
  })

  test('neck: saved with the waist, the last one carries over to later waists; body fat from the profile on that date', async () => {
    const app = await newApp()
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90, neckCm: 39 }).expect(200, { date: '2026-11-02', cm: 90, neckCm: 39 })
    await request(app).put('/api/waist/2026-11-09').send({ cm: 89 })
    // No profile yet: no height, no estimate.
    expect((await request(app).get('/api/waist/2026-11-09')).body.bodyFatPct).toBeNull()

    await request(app).put('/api/profile').send({ validFrom: '2026-10-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }).expect(200)
    await request(app).get('/api/waist/2026-11-12').expect(200, {
      date: '2026-11-12',
      cm: null,
      neckCm: null,
      last: { date: '2026-11-09', cm: 89 },
      lastNeck: { date: '2026-11-02', cm: 39 },
      bodyFatPct: navyBodyFatPct(89, 39, 180),
    })
    expect((await request(app).get('/api/waist')).body).toEqual([
      { date: '2026-11-02', cm: 90, neckCm: 39, bodyFatPct: 19.1 },
      { date: '2026-11-09', cm: 89, neckCm: null, bodyFatPct: navyBodyFatPct(89, 39, 180) },
    ])
    // A waist before the first neck has no estimate.
    await request(app).put('/api/waist/2026-10-26').send({ cm: 91 })
    expect((await request(app).get('/api/waist/2026-10-26')).body.bodyFatPct).toBeNull()

    await request(app).put('/api/profile').send({ validFrom: '2026-11-05', sex: 'female', birthDate: '1990-01-01', heightCm: 170 }).expect(200)
    expect((await request(app).get('/api/waist/2026-11-09')).body.bodyFatPct).toBeNull() // needs the hip, not tracked
    expect((await request(app).get('/api/waist/2026-11-02')).body.bodyFatPct).toBe(19.1) // still the profile of then
  })

  test('a date must be a date: Postgres compares dates, not text', async () => {
    const app = await newApp()
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90 }).expect(200)
    await request(app).get('/api/waist/today').expect(400)
    await request(app).get('/api/waist?from=2026-11').expect(400)
    await request(app).get('/api/waist?to=x').expect(400)
    await request(app).delete('/api/waist/today').expect(204) // nothing there to delete, as before
    await request(app).get('/api/waist?to=2026-11-02').expect(200, [{ date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null }])
  })

  test('a waist entered again without a neck has none (replaced, not merged)', async () => {
    const app = await newApp()
    await request(app).put('/api/waist/2026-11-02').send({ cm: 90, neckCm: 39 }).expect(200)
    await request(app).put('/api/waist/2026-11-02').send({ cm: 91 }).expect(200)
    await request(app).get('/api/waist').expect(200, [{ date: '2026-11-02', cm: 91, neckCm: null, bodyFatPct: null }])
  })
})

test('Navy body fat for men: 495 / (1.0324 − 0.19077·log10(waist − neck) + 0.15456·log10(height)) − 450', () => {
  expect(navyBodyFatPct(90, 39, 180)).toBe(19.1)
  expect(navyBodyFatPct(80, 40, 180)).toBe(10.3)
  expect(navyBodyFatPct(38, 40, 180)).toBeNull() // waist under neck: a typo
})

test('the export has the new tables', async () => {
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/waist/2026-11-02').send({ cm: 90 })
  await request(app).put('/api/reminders').send({ enabled: true, topic: 'training' })
  const data = JSON.parse((await request(app).get('/api/export.json')).text)
  expect(data.waist).toEqual([{ date: '2026-11-02', cm: 90, neck_cm: null }])
  expect(data.reminder_settings).toEqual([{ id: 1, enabled: 1, server_url: null, topic: 'training', weigh_in_by: '10:00', logged_by: '20:00' }])
  expect(data.reminders_sent).toEqual([])
  expect(data.idempotency_keys).toBeUndefined() // a cache, not your data
})
