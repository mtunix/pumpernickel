// Copying exercises, % of body weight, the hang timer's settings and the day's effort (RPE).
import request from 'supertest'
import { openDatabase } from '../db.ts'
import { appWithoutLogin, testApp } from '../testing/test-databases.ts'

async function withExercises() {
  const app = (await testApp()).app
  await request(app).post('/api/groups').send({ name: 'Fingers' })
  await request(app).post('/api/groups').send({ name: 'Back' })
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Max hangs: half crimp', groupIds: [1] })
    .expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Bouldering', groupIds: [1, 2] })
    .expect(201)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Pull-ups', groupIds: [2] })
    .expect(201)
  return app
}

const hangs = { name: 'Max hangs: half crimp', groupIds: [1], measure: 'seconds', track: 'weighted', archived: false }

describe('copying an exercise', () => {
  test('makes a new one with the same groups and settings, but not its plan or sets', async () => {
    const app = await withExercises()
    const timer = { work: 10, reps: 1, restRep: 0, restSet: 180 }
    const setting = { name: 'Edge', unit: 'mm', harder: 'less' }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...hangs, easier: 'Box hangs', bodyweight: true, timer, setting, restSeconds: 240, countsReps: true })
      .expect(200)
    await request(app).put('/api/exercises/1/library').send({ libraryId: 'dead-hang' }).expect(200)
    await request(app).put('/api/training-activities/1').send({ activityCode: '02022', minutesPerSet: 3.5 }).expect(200)
    await request(app).post('/api/plan').send({ weekday: 5, exerciseId: 1, sets: '5', reps: '10 s', notes: '', optional: false })
    await request(app).put('/api/days/2026-11-20/exercises/1').send({ setsDone: 2 })

    const { body: copy } = await request(app).post('/api/exercises/1/copy').send({ name: ' Max hangs: open hand ' }).expect(201)
    expect(copy).toEqual({
      id: 4,
      name: 'Max hangs: open hand',
      groupIds: [1],
      measure: 'seconds',
      track: 'weighted',
      assisted: false,
      easier: 'Box hangs',
      archived: false,
      used: false, // (the sets stay with the original)
      bodyweight: true,
      ownEffort: false,
      timer,
      setting,
      restSeconds: 240,
      countsReps: true,
      libraryId: 'dead-hang',
      secondaryGroupIds: [],
      equipment: ['pull-up-bar'], // of the dead hang, linked
    })
    const activities = (await request(app).get('/api/training-activities')).body
    expect(activities.find((a: { exerciseId: number }) => a.exerciseId === 4)).toEqual({ exerciseId: 4, activityCode: '02022', minutesPerSet: 3.5 })
    expect((await request(app).get('/api/plan')).body.map((e: { exerciseId: number }) => e.exerciseId)).toEqual([1])
    expect((await request(app).get('/api/exercises/4/sessions')).body).toEqual([])
  })

  test('needs a free name, and an exercise to copy', async () => {
    const app = await withExercises()
    await request(app).post('/api/exercises/1/copy').send({ name: 'Bouldering' }).expect(400, { error: 'This name is already taken.' })
    await request(app).post('/api/exercises/1/copy').send({ name: '  ' }).expect(400)
    await request(app).post('/api/exercises/99/copy').send({ name: 'New' }).expect(404)
    expect((await request(app).get('/api/exercises')).body).toHaveLength(3)
  })
})

describe('exercise settings', () => {
  test('body weight, own effort and timer stay when left out; a timer can be cleared', async () => {
    const app = await withExercises()
    const timer = { work: null, reps: 6, restRep: 3, restSet: 120 }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...hangs, bodyweight: true, ownEffort: true, timer })
      .expect(200)
    const { body } = await request(app).put('/api/exercises/1').send(hangs).expect(200)
    expect(body).toMatchObject({ bodyweight: true, ownEffort: true, timer })
    expect(
      (
        await request(app)
          .put('/api/exercises/1')
          .send({ ...hangs, timer: null })
      ).body.timer,
    ).toBeNull()
  })

  test('refuses flags that are no booleans and timers that make no sense', async () => {
    const app = await withExercises()
    await request(app)
      .put('/api/exercises/1')
      .send({ ...hangs, bodyweight: 'yes' })
      .expect(400)
    for (const timer of [
      { work: 0, reps: 1, restRep: 0, restSet: 60 },
      { work: 10, reps: 0, restRep: 0, restSet: 60 },
      { work: 10, reps: 1, restRep: -1, restSet: 60 },
      'fast',
    ])
      await request(app)
        .put('/api/exercises/1')
        .send({ ...hangs, timer })
        .expect(400)
    await request(app).put('/api/exercises/99').send(hangs).expect(404)
  })

  test('a timer keeps only its own fields', async () => {
    const app = await withExercises()
    const { body } = await request(app)
      .put('/api/exercises/1')
      .send({ ...hangs, timer: { work: 7, reps: 6, restRep: 3, restSet: 180, extra: 'x' } })
      .expect(200)
    expect(body.timer).toEqual({ work: 7, reps: 6, restRep: 3, restSet: 180 })
  })
})

describe('the day effort (RPE)', () => {
  test('one per exercise with its own, 0 for the rest; set, changed, cleared', async () => {
    const app = await withExercises()
    await request(app).put('/api/days/2026-11-20/efforts/2').send({ rpe: 8 }).expect(204)
    await request(app).put('/api/days/2026-11-20/efforts/0').send({ rpe: 6 }).expect(204)
    await request(app).put('/api/days/2026-11-20/efforts/0').send({ rpe: 7 }).expect(204)
    expect((await request(app).get('/api/days/2026-11-20')).body.efforts).toEqual([
      { exerciseId: 0, rpe: 7 },
      { exerciseId: 2, rpe: 8 },
    ])
    await request(app).delete('/api/days/2026-11-20/efforts/0').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/days/2026-11-20')).body.efforts).toEqual([{ exerciseId: 2, rpe: 8 }])
  })

  test('is a whole number from 1 to 10, for a date and an exercise that exists', async () => {
    const app = await withExercises()
    for (const rpe of [0, 11, 7.5, '8', null]) await request(app).put('/api/days/2026-11-20/efforts/0').send({ rpe }).expect(400)
    await request(app).put('/api/days/2026-11-20/efforts/99').send({ rpe: 5 }).expect(400)
    await request(app).put('/api/days/20.11.2026/efforts/0').send({ rpe: 5 }).expect(400)
  })

  test('last time carries the effort that applied to the exercise: its own, else the rest of the day', async () => {
    const app = await withExercises()
    await request(app)
      .put('/api/exercises/2')
      .send({ name: 'Bouldering', groupIds: [1, 2], measure: 'reps', archived: false, ownEffort: true })
    for (const id of [2, 3]) {
      await request(app).put(`/api/days/2026-11-20/exercises/${id}`).send({ setsDone: 1 })
      await request(app).put(`/api/days/2026-11-20/exercises/${id}/sets/1`).send({ reps: 5 })
      await request(app).put(`/api/days/2026-11-27/exercises/${id}`).send({ setsDone: 0 })
    }
    await request(app).put('/api/days/2026-11-20/efforts/2').send({ rpe: 9 })
    await request(app).put('/api/days/2026-11-20/efforts/0').send({ rpe: 6 })

    const entries = (await request(app).get('/api/days/2026-11-27')).body.entries
    expect(entries.find((e: { exerciseId: number }) => e.exerciseId === 2).previous.rpe).toBe(9)
    expect(entries.find((e: { exerciseId: number }) => e.exerciseId === 3).previous.rpe).toBe(6)
    expect((await request(app).get('/api/exercises/3/sessions')).body[0].rpe).toBe(6)
    const history = (await request(app).get('/api/history/2026-11-27?weeks=2')).body
    expect(history.trainingDays[0]).toEqual({
      date: '2026-11-20',
      setsDone: 2,
      efforts: [
        { exerciseId: 0, rpe: 6 },
        { exerciseId: 2, rpe: 9 },
      ],
    })
  })

  test('an exercise’s own goes when it is taken out of the day, with its sets or as an extra without any; the rest of the day stays', async () => {
    const app = await withExercises()
    const day = '/api/days/2026-11-20'
    const efforts = async () => (await request(app).get(day)).body.efforts
    const used = async () => (await request(app).get('/api/exercises')).body.find((e: { id: number }) => e.id === 2).used
    const rest = { exerciseId: 0, rpe: 6 }
    await request(app).put(`${day}/efforts/0`).send({ rpe: 6 }).expect(204)
    for (const [setsDone, path] of [
      [1, 'exercises/2'],
      [0, 'extras/2'],
    ] as const) {
      await request(app).put(`${day}/exercises/2`).send({ setsDone }).expect(204)
      await request(app).put(`${day}/efforts/2`).send({ rpe: 9 }).expect(204)
      await request(app).delete(`${day}/${path}`).set('X-Pumpernickel', '1').expect(204)
      expect(await efforts(), path).toEqual([rest])
      expect(await used(), path).toBe(false)
    }
    // The extra stays while it has sets, and so does its effort. The rest's effort is no exercise's.
    await request(app).put(`${day}/exercises/2`).send({ setsDone: 1 }).expect(204)
    await request(app).put(`${day}/efforts/2`).send({ rpe: 9 }).expect(204)
    await request(app).delete(`${day}/extras/2`).set('X-Pumpernickel', '1').expect(400)
    for (const path of ['exercises/0', 'extras/0']) await request(app).delete(`${day}/${path}`).set('X-Pumpernickel', '1').expect(204)
    expect(await efforts()).toEqual([rest, { exerciseId: 2, rpe: 9 }])
  })

  test('an exercise’s own is not in the history while none of its sets is done', async () => {
    const app = await withExercises()
    const day = '/api/days/2026-11-20'
    await request(app).put(`${day}/exercises/3`).send({ setsDone: 2 }).expect(204)
    await request(app).put(`${day}/exercises/2`).send({ setsDone: 1 }).expect(204)
    await request(app).put(`${day}/efforts/0`).send({ rpe: 6 }).expect(204)
    await request(app).put(`${day}/efforts/2`).send({ rpe: 9 }).expect(204)
    const efforts = async () => (await request(app).get('/api/history/2026-11-20?weeks=1')).body.trainingDays[0].efforts
    await request(app).put(`${day}/exercises/2`).send({ setsDone: 0 }).expect(204) // "Take back the session"
    expect(await efforts()).toEqual([{ exerciseId: 0, rpe: 6 }])
    await request(app).put(`${day}/exercises/2`).send({ setsDone: 1 }).expect(204)
    expect(await efforts()).toEqual([
      { exerciseId: 0, rpe: 6 },
      { exerciseId: 2, rpe: 9 },
    ])
  })

  test('goes with an exercise deleted for good; the rest of the day stays', async () => {
    const app = await withExercises()
    await request(app).put('/api/days/2026-11-20/efforts/2').send({ rpe: 8 })
    await request(app).put('/api/days/2026-11-20/efforts/0').send({ rpe: 6 })
    await request(app).delete('/api/exercises/2').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/days/2026-11-20')).body.efforts).toEqual([{ exerciseId: 0, rpe: 6 }])
  })
})

describe('body weight for % of body weight', () => {
  test('the day, last time, the record and the sessions carry the 7-day average of their date', async () => {
    const app = await withExercises()
    await request(app).put('/api/weights/2026-11-18').send({ kg: 80 }).expect(200)
    await request(app).put('/api/weights/2026-11-20').send({ kg: 81 }).expect(200)
    await request(app).put('/api/weights/2026-11-27').send({ kg: 79 }).expect(200)
    await request(app).put('/api/days/2026-11-20/exercises/3').send({ setsDone: 1 })
    await request(app).put('/api/days/2026-11-20/exercises/3/sets/1').send({ reps: 3, weightKg: 27 })
    await request(app).put('/api/days/2026-11-27/exercises/3').send({ setsDone: 0 })

    const day = (await request(app).get('/api/days/2026-11-27')).body
    expect(day.bodyKg).toBe(79) // only the 27th's weigh-in is within its 7 days
    expect(day.entries[0].previous).toMatchObject({ date: '2026-11-20', bodyKg: 80.5 })
    expect(day.entries[0].best).toMatchObject({ date: '2026-11-20', weightKg: 27, bodyKg: 80.5 })
    expect((await request(app).get('/api/exercises/3/sessions')).body[0].bodyKg).toBe(80.5)
    expect((await request(app).get('/api/records')).body[0].steps[0].bodyKg).toBe(80.5)
  })
})

describe('database', () => {
  test('marks bouldering as having its own effort, once, when the column is added', async () => {
    const { DatabaseSync } = await import('node:sqlite')
    const { rmSync } = await import('node:fs')
    const { tmpdir } = await import('node:os')
    const { join } = await import('node:path')
    const path = join(tmpdir(), `training-effort-test-${process.pid}.db`)
    rmSync(path, { force: true })
    const old = new DatabaseSync(path)
    old.exec(
      "CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE); INSERT INTO exercises (name) VALUES ('Bouldering'), ('Weighted pull-ups'), ('Max hangs'), ('Push-ups')",
    )
    old.close()
    const exercises = (await request(appWithoutLogin(await openDatabase(path))).get('/api/exercises')).body
    expect(exercises.map((e: { ownEffort: boolean; bodyweight: boolean }) => [e.ownEffort, e.bodyweight])).toEqual([
      [true, false],
      [false, true],
      [false, true],
      [false, false],
    ])
    rmSync(path)
  })
})

test('an extra is put on its day without a set; on it already, twice or with sets logged meanwhile, it stays as it is', async () => {
  const app = await withExercises()
  const extra = '/api/days/2026-11-20/extras/3'
  const day = async () =>
    (await request(app).get('/api/days/2026-11-20').expect(200)).body.entries.map(
      ({ exerciseId, extra, setsDone, details }: { exerciseId: number; extra: boolean; setsDone: number; details: { reps: number }[] }) => ({
        exerciseId,
        extra,
        setsDone,
        reps: details.map(({ reps }) => reps),
      }),
    )
  for (const time of ['first', 'again']) {
    await request(app).put(extra).send({}).expect(204)
    expect(await day(), time).toEqual([{ exerciseId: 3, extra: true, setsDone: 0, reps: [] }])
  }
  await request(app).put('/api/days/2026-11-20/exercises/3').send({ setsDone: 2 }).expect(204)
  await request(app).put('/api/days/2026-11-20/exercises/3/sets/2').send({ reps: 8 }).expect(204)
  await request(app).put(extra).send({}).expect(204)
  expect(await day()).toEqual([{ exerciseId: 3, extra: true, setsDone: 2, reps: [8] }])
  for (const id of ['99', 'abc', '1.5']) await request(app).put(`/api/days/2026-11-20/extras/${id}`).send({}).expect(400)
  await request(app).put('/api/days/20.11.2026/extras/3').send({}).expect(400)
})

test('an extra is taken off its day only while nothing is logged of it: a set or a session logged meanwhile stays', async () => {
  const app = await withExercises()
  const day = async () => {
    const { entries } = (await request(app).get('/api/days/2026-11-20').expect(200)).body as { entries: { exerciseId: number; setsDone: number }[] }
    return entries.map(({ exerciseId, setsDone }) => [exerciseId, setsDone])
  }
  await request(app).put('/api/days/2026-11-20/exercises/3').send({ setsDone: 0 }).expect(204)
  await request(app).delete('/api/days/2026-11-20/extras/3').set('X-Pumpernickel', '1').expect(204)
  expect(await day()).toEqual([])
  await request(app).delete('/api/days/2026-11-20/extras/3').set('X-Pumpernickel', '1').expect(204) // gone already: as wanted

  await request(app).put('/api/days/2026-11-20/exercises/3').send({ setsDone: 2 }).expect(204)
  await request(app)
    .delete('/api/days/2026-11-20/extras/3')
    .set('X-Pumpernickel', '1')
    .expect(400, { error: 'Sets are logged for this exercise on this day: remove it together with them, or keep it.' })
  expect(await day()).toEqual([[3, 2]])
})
