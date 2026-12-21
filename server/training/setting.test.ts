import request from 'supertest'
import { createApp } from '../app.ts'
import { testApp } from '../testing/test-databases.ts'

const pike = { name: 'Pike push-ups', groupIds: [], measure: 'reps', track: 'amount', archived: false }
const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' }

async function withPike() {
  const app = (await testApp()).app
  await request(app).post('/api/exercises').send({ name: 'Pike push-ups', groupIds: [] }).expect(201)
  await request(app)
    .put('/api/exercises/1')
    .send({ ...pike, setting: feet })
    .expect(200)
  return app
}

async function logSets(app: ReturnType<typeof createApp>, date: string, reps: number[]) {
  await request(app).put(`/api/days/${date}/exercises/1`).send({ setsDone: reps.length }).expect(204)
  for (const [i, n] of reps.entries())
    await request(app)
      .put(`/api/days/${date}/exercises/1/sets/${i + 1}`)
      .send({ reps: n })
      .expect(204)
}

const setValue = (app: ReturnType<typeof createApp>, date: string, value: unknown) => request(app).put(`/api/days/${date}/exercises/1/setting`).send({ value })

describe('the setting of an exercise', () => {
  test('is named per exercise, trimmed, and checked; left out it stays, null removes it', async () => {
    const app = await withPike()
    const saved = (
      await request(app)
        .put('/api/exercises/1')
        .send({ ...pike, setting: { name: ' Box ', unit: ' cm ', harder: 'more' } })
        .expect(200)
    ).body
    expect(saved.setting).toEqual({ name: 'Box', unit: 'cm', harder: 'more' })
    expect((await request(app).put('/api/exercises/1').send(pike).expect(200)).body.setting).toEqual(saved.setting)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: { name: ' ', unit: '', harder: 'less' } })
      .expect(400)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: { name: 'Box', unit: '', harder: 'easier' } })
      .expect(400)
    expect(
      (
        await request(app)
          .put('/api/exercises/1')
          .send({ ...pike, setting: null })
          .expect(200)
      ).body.setting,
    ).toBeNull()
  })

  test('applies from the day it is set until it changes; the same value again is no change; null takes a change back', async () => {
    const app = await withPike()
    await request(app).post('/api/plan').send({ weekday: 2, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false }) // Tuesdays
    await logSets(app, '2026-11-24', [13, 12])
    await logSets(app, '2026-12-08', [15, 11])
    await setValue(app, '2026-11-24', 60).expect(204)
    await setValue(app, '2026-12-08', 55).expect(204)
    await setValue(app, '2026-12-15', 55).expect(204) // the same: nothing new

    const day = (date: string) =>
      request(app)
        .get(`/api/days/${date}`)
        .then((r) => r.body.entries[0])
    expect((await day('2026-11-24')).setting).toEqual({ value: 60, since: '2026-11-24' })
    expect((await day('2026-12-01')).setting).toEqual({ value: 60, since: '2026-11-24' })
    const tuesday = await day('2026-12-08')
    expect(tuesday.setting).toEqual({ value: 55, since: '2026-12-08' })
    expect(tuesday.previous).toMatchObject({ date: '2026-11-24', setting: 60 })
    expect((await day('2026-12-15')).setting).toEqual({ value: 55, since: '2026-12-08' })
    expect((await day('2026-11-17')).setting).toBeNull() // before any

    const sessions = (await request(app).get('/api/exercises/1/sessions')).body
    expect(sessions.map((s: { setting: number }) => s.setting)).toEqual([55, 60])
    const csv = (await request(app).get('/api/export.csv')).text.split('\n')
    expect(csv[1]).toBe('2026-11-24,Pike push-ups,,1,13,,,,Feet to hands (cm),60,,')
    expect(csv[3]).toBe('2026-12-08,Pike push-ups,,1,15,,,,Feet to hands (cm),55,,')

    await setValue(app, '2026-12-08', null).expect(204)
    expect((await day('2026-12-08')).setting).toEqual({ value: 60, since: '2026-11-24' })

    await setValue(app, '2026-12-08', 'close').expect(400)
    await request(app).put('/api/days/2026-12-08/exercises/9/setting').send({ value: 50 }).expect(404)
  })

  test('counts for records: the harder setting first, then reps; none noted is the easiest', async () => {
    const app = await withPike()
    await logSets(app, '2026-11-17', [14]) // before any setting
    await logSets(app, '2026-11-24', [13, 12])
    await setValue(app, '2026-11-24', 60)
    await logSets(app, '2026-12-08', [11, 10])
    await setValue(app, '2026-12-08', 55)

    const steps = (await request(app).get('/api/records')).body[0].steps
    expect(steps.map((s: { date: string; reps: number; setting: number | null }) => [s.date, s.reps, s.setting])).toEqual([
      ['2026-11-17', 14, null],
      ['2026-11-24', 13, 60],
      ['2026-12-08', 11, 55],
    ])
    const tuesday = (await request(app).get('/api/days/2026-12-08')).body.entries[0]
    expect(tuesday.best).toEqual({ date: '2026-11-24', reps: 13, weightKg: null, easierReps: null, timedReps: null, bands: null, setting: 60, bodyKg: null })

    // Which way is harder belongs to the exercise: "more" turns the order around.
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: { ...feet, harder: 'more' } })
    const more = (await request(app).get('/api/records')).body[0].steps
    expect(more.map((s: { date: string }) => s.date)).toEqual(['2026-11-17', '2026-11-24'])
  })

  test('copying an exercise keeps what its setting is called, not its values; deleting it removes them', async () => {
    const app = await withPike()
    await setValue(app, '2026-11-24', 60)
    const copy = (await request(app).post('/api/exercises/1/copy').send({ name: 'Elevated pike push-ups' }).expect(201)).body
    expect(copy.setting).toEqual(feet)
    await request(app).put(`/api/days/2026-11-24/exercises/${copy.id}`).send({ setsDone: 1 })
    expect((await request(app).get('/api/days/2026-11-24')).body.entries[0].setting).toBeNull()
    await request(app).delete('/api/exercises/1').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/export.json')).text).toContain('"setting_changes": []')
  })

  test('a step is kept with the setting; it must be more than 0', async () => {
    const app = await withPike()
    const saved = (
      await request(app)
        .put('/api/exercises/1')
        .send({ ...pike, setting: { ...feet, step: 5 } })
        .expect(200)
    ).body
    expect(saved.setting).toEqual({ ...feet, step: 5 })
    expect(
      (
        await request(app)
          .put('/api/exercises/1')
          .send({ ...pike, setting: { ...feet, step: null } })
          .expect(200)
      ).body.setting,
    ).toEqual(feet)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: { ...feet, step: 0 } })
      .expect(400)
  })

  test('what it was before the first value applies from the first logged day on, once', async () => {
    const app = await withPike()
    await logSets(app, '2026-11-17', [14])
    await logSets(app, '2026-11-24', [13, 12])
    await setValue(app, '2026-12-08', 55).expect(204)
    await request(app).put('/api/days/2026-12-08/exercises/1/setting').send({ value: 55, before: 60 }).expect(204)
    const values = async (date: string) => (await request(app).get(`/api/exercises/1/sessions`)).body.find((s: { date: string }) => s.date === date)?.setting
    expect(await values('2026-11-17')).toBe(60)
    expect(await values('2026-11-24')).toBe(60)
    // Once there is a value before, another "before" changes nothing.
    await request(app).put('/api/days/2026-12-08/exercises/1/setting').send({ value: 55, before: 70 }).expect(204)
    expect(await values('2026-11-17')).toBe(60)
    // The same as today: today is no change any more.
    const other = await withPike()
    await logSets(other, '2026-11-24', [13])
    await request(other).put('/api/days/2026-12-08/exercises/1/setting').send({ value: 55, before: 55 }).expect(204)
    await request(other).put('/api/days/2026-12-08/exercises/1').send({ setsDone: 1 })
    expect((await request(other).get('/api/days/2026-12-08')).body.entries[0].setting).toEqual({ value: 55, since: '2026-11-24' })
    // Nothing logged before: nothing to put it on.
    const fresh = await withPike()
    await request(fresh).put('/api/days/2026-12-08/exercises/1/setting').send({ value: 55, before: 60 }).expect(204)
    await request(fresh).put('/api/days/2026-12-08/exercises/1').send({ setsDone: 1 })
    expect((await request(fresh).get('/api/days/2026-12-08')).body.entries[0].setting).toEqual({ value: 55, since: '2026-12-08' })
  })

  test('a harder value than the one before is a level-up milestone, kept in step with the changes', async () => {
    const app = await withPike()
    const levelUps = async () =>
      (await request(app).get('/api/milestones')).body.map((m: { date: string; exerciseId: number; reps: null; note: string }) => [m.date, m.note])
    await setValue(app, '2026-11-24', 60) // the first: nothing to compare
    expect(await levelUps()).toEqual([])
    await setValue(app, '2026-12-08', 55)
    expect(await levelUps()).toEqual([['2026-12-08', 'Harder: feet to hands 55 cm (was 60 cm)']])
    await setValue(app, '2026-12-08', 50)
    expect(await levelUps()).toEqual([['2026-12-08', 'Harder: feet to hands 50 cm (was 60 cm)']])
    await setValue(app, '2026-12-15', 65) // easier: no milestone
    expect(await levelUps()).toEqual([['2026-12-08', 'Harder: feet to hands 50 cm (was 60 cm)']])
    // A change in between changes what the next one is compared with.
    await setValue(app, '2026-12-01', 45)
    expect(await levelUps()).toEqual([['2026-12-01', 'Harder: feet to hands 45 cm (was 60 cm)']])
    await setValue(app, '2026-12-01', null)
    expect(await levelUps()).toEqual([['2026-12-08', 'Harder: feet to hands 50 cm (was 60 cm)']])
    // Turned around, the easier changes are the level-ups; without a setting there are none.
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: { ...feet, harder: 'more' } })
    expect(await levelUps()).toEqual([['2026-12-15', 'Harder: feet to hands 65 cm (was 50 cm)']])
    await request(app)
      .put('/api/exercises/1')
      .send({ ...pike, setting: null })
    expect(await levelUps()).toEqual([])
    // Level-ups are notes: no record of their own.
    expect((await request(app).get('/api/records')).body).toEqual([])
  })
})
