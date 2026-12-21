import request from 'supertest'
import { createApp } from '../app.ts'
import { testApp } from '../testing/test-databases.ts'

async function withPullUps() {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Weighted pull-ups', groupIds: [] }).expect(201)
  await request(app).post('/api/exercises').send({ name: 'L-sit', groupIds: [] }).expect(201)
  return app
}

async function logSets(app: ReturnType<typeof createApp>, date: string, exerciseId: number, sets: [number | null, number | null][]) {
  await request(app).put(`/api/days/${date}/exercises/${exerciseId}`).send({ setsDone: sets.length }).expect(204)
  for (const [i, [reps, weightKg]] of sets.entries())
    await request(app)
      .put(`/api/days/${date}/exercises/${exerciseId}/sets/${i + 1}`)
      .send({ reps, weightKg })
      .expect(204)
}

test('milestones: add, change, list newest first, delete; an exercise or a note is needed', async () => {
  const app = await withPullUps()
  const max = { date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36, note: 'Max pull' }
  await request(app)
    .post('/api/milestones')
    .send(max)
    .expect(201, { id: 1, ...max })
  await request(app).post('/api/milestones').send({ date: '2026-11-01', note: ' First 7A boulder ' }).expect(201, {
    id: 2,
    date: '2026-11-01',
    exerciseId: null,
    reps: null,
    weightKg: null,
    note: 'First 7A boulder',
  })
  await request(app)
    .put('/api/milestones/1')
    .send({ ...max, weightKg: 36.5 })
    .expect(200, { id: 1, ...max, weightKg: 36.5 })
  expect((await request(app).get('/api/milestones')).body.map((m: { id: number }) => m.id)).toEqual([2, 1])

  await request(app).post('/api/milestones').send({ date: '2026-11-01', note: '  ' }).expect(400)
  await request(app).post('/api/milestones').send({ date: '1.11.2026', note: 'x' }).expect(400)
  await request(app).post('/api/milestones').send({ date: '2026-11-01', exerciseId: 99 }).expect(400)
  await request(app).post('/api/milestones').send({ date: '2026-11-01', exerciseId: 1, reps: 1.5 }).expect(400)
  await request(app).put('/api/milestones/9').send(max).expect(404)

  await request(app).delete('/api/milestones/2').set('X-Pumpernickel', '1').expect(204)
  await request(app).delete('/api/exercises/1').set('X-Pumpernickel', '1').expect(204) // its milestones go with it
  await request(app).get('/api/milestones').expect(200, [])
})

test('records: heaviest first, then most reps; milestones count; one step per day that beat everything before', async () => {
  const app = await withPullUps()
  await request(app).post('/api/milestones').send({ date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36 })
  await logSets(app, '2026-11-17', 1, [
    [3, 25],
    [3, 25],
  ])
  await logSets(app, '2026-11-20', 1, [
    [3, 27],
    [5, 20],
  ])
  await request(app).post('/api/milestones').send({ date: '2026-11-24', exerciseId: 1, reps: 1, weightKg: 45 })
  await logSets(app, '2026-11-10', 2, [
    [8, null],
    [10, null],
  ]) // seconds, bodyweight
  await logSets(app, '2026-11-24', 2, [
    [15, null],
    [12, null],
  ])

  const records = (await request(app).get('/api/records')).body
  expect(records).toEqual([
    {
      exerciseId: 2,
      name: 'L-sit',
      steps: [
        { date: '2026-11-10', reps: 10, weightKg: null, easierReps: null, timedReps: null, bands: null, milestoneId: null, setting: null, bodyKg: null },
        { date: '2026-11-24', reps: 15, weightKg: null, easierReps: null, timedReps: null, bands: null, milestoneId: null, setting: null, bodyKg: null },
      ],
    },
    {
      exerciseId: 1,
      name: 'Weighted pull-ups',
      steps: [
        { date: '2026-05-28', reps: 1, weightKg: 36, easierReps: null, timedReps: null, bands: null, milestoneId: 1, setting: null, bodyKg: null },
        { date: '2026-11-24', reps: 1, weightKg: 45, easierReps: null, timedReps: null, bands: null, milestoneId: 2, setting: null, bodyKg: null },
      ],
    },
  ])
})

test('the Training day carries the record before that day, to show a new best', async () => {
  const app = await withPullUps()
  await request(app).post('/api/milestones').send({ date: '2026-05-28', exerciseId: 1, reps: 1, weightKg: 36 })
  await logSets(app, '2026-11-20', 1, [[3, 27]])
  await logSets(app, '2026-11-27', 1, [[1, 37]])
  await logSets(app, '2026-11-20', 2, [[10, null]])

  const day = (await request(app).get('/api/days/2026-11-27')).body
  expect(day.entries[0].best).toEqual({
    date: '2026-05-28',
    reps: 1,
    weightKg: 36,
    easierReps: null,
    timedReps: null,
    bands: null,
    setting: null,
    bodyKg: null,
  }) // not the day's own 37 kg
  const before = (await request(app).get('/api/days/2026-05-28')).body
  expect(before.entries).toEqual([]) // nothing logged, nothing planned
  const lsit = (await request(app).get('/api/days/2026-11-20')).body.entries.find((e: { name: string }) => e.name === 'L-sit')
  expect(lsit.best).toBeNull() // first time
})
