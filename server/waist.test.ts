import request from 'supertest'
import { createApp } from './app.ts'
import { openDatabase } from './db.ts'

test('one waist measurement per date: add, replace, read with the last one, delete', async () => {
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/waist/2026-11-02').send({ cm: 90 }).expect(200, { date: '2026-11-02', cm: 90 })
  await request(app).put('/api/waist/2026-11-09').send({ cm: 89 }).expect(200)
  await request(app).put('/api/waist/2026-11-09').send({ cm: 88.5 }).expect(200)

  await request(app).get('/api/waist/2026-11-09').expect(200, { date: '2026-11-09', cm: 88.5, last: { date: '2026-11-09', cm: 88.5 } })
  await request(app).get('/api/waist/2026-11-12').expect(200, { date: '2026-11-12', cm: null, last: { date: '2026-11-09', cm: 88.5 } })
  await request(app).get('/api/waist/2026-11-01').expect(200, { date: '2026-11-01', cm: null, last: null })
  await request(app).get('/api/waist?from=2026-11-01&to=2026-11-30').expect(200, [
    { date: '2026-11-02', cm: 90 },
    { date: '2026-11-09', cm: 88.5 },
  ])

  await request(app).delete('/api/waist/2026-11-09').expect(204)
  await request(app).get('/api/waist').expect(200, [{ date: '2026-11-02', cm: 90 }])
})

test('refuses what is no waist in cm', async () => {
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/waist/2026-11-02').send({ cm: '90' }).expect(400)
  await request(app).put('/api/waist/2026-11-02').send({ cm: 5 }).expect(400)
  await request(app).put('/api/waist/today').send({ cm: 90 }).expect(400)
})

test('the export has the new tables', async () => {
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/waist/2026-11-02').send({ cm: 90 })
  await request(app).put('/api/reminders').send({ enabled: true, topic: 'training' })
  const data = JSON.parse((await request(app).get('/api/export.json')).text)
  expect(data.waist).toEqual([{ date: '2026-11-02', cm: 90 }])
  expect(data.reminder_settings).toEqual([{ id: 1, enabled: 1, server_url: null, topic: 'training', weigh_in_by: '10:00', logged_by: '20:00' }])
  expect(data.reminders_sent).toEqual([])
  expect(data.idempotency_keys).toBeUndefined() // a cache, not your data
})
