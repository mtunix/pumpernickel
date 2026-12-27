import request from 'supertest'
import { entities } from './entities.ts'
import { signInEntities } from './auth/entities.ts'
import { testApp } from './testing/test-databases.ts'

async function newApp() {
  return (await testApp()).app
}

test('health check answers ok and the version (see version.test.ts)', async () => {
  const { body } = await request(await newApp())
    .get('/api/health')
    .expect(200)
  expect(body).toEqual({ ok: true, version: expect.any(String) })
})

describe('muscle groups', () => {
  test('are listed in the order they were created', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' }).expect(201, { id: 1, name: 'Chest' })
    await request(app).post('/api/groups').send({ name: 'Back & lats' }).expect(201)

    await request(app)
      .get('/api/groups')
      .expect(200, [
        { id: 1, name: 'Chest' },
        { id: 2, name: 'Back & lats' },
      ])
  })

  test('can be renamed', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Back' })
    await request(app).put('/api/groups/1').send({ name: 'Back & lats' }).expect(200, { id: 1, name: 'Back & lats' })
    await request(app)
      .get('/api/groups')
      .expect(200, [{ id: 1, name: 'Back & lats' }])
  })
})

describe('exercises', () => {
  test('can belong to several muscle groups', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app).post('/api/groups').send({ name: 'Triceps' })

    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-ups', groupIds: [1, 2] })
      .expect(201, {
        id: 1,
        name: 'Push-ups',
        groupIds: [1, 2],
        measure: 'reps',
        track: 'sets',
        assisted: false,
        easier: null,
        archived: false,
        used: false,
        bodyweight: false,
        ownEffort: false,
        timer: null,
        setting: null,
        restSeconds: null,
        countsReps: false,
        libraryId: null,
        secondaryGroupIds: [],
        equipment: null,
      })

    await request(app)
      .get('/api/exercises')
      .expect(200, [
        {
          id: 1,
          name: 'Push-ups',
          groupIds: [1, 2],
          measure: 'reps',
          track: 'sets',
          assisted: false,
          easier: null,
          archived: false,
          used: false,
          bodyweight: false,
          ownEffort: false,
          timer: null,
          setting: null,
          restSeconds: null,
          countsReps: false,
          libraryId: null,
          secondaryGroupIds: [],
          equipment: null,
        },
      ])
  })

  test('can be measured in seconds instead of reps', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Hollow hold', groupIds: [] })
    await request(app).put('/api/exercises/1').send({ name: 'Hollow hold', groupIds: [], measure: 'seconds', archived: false }).expect(200)
    expect((await request(app).get('/api/exercises')).body[0].measure).toBe('seconds')
  })

  test('archiving takes an exercise out of the plan but keeps its logged sets', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Dips', groupIds: [1] })
    await request(app).post('/api/plan').send({ weekday: 3, exerciseId: 1, sets: '4', reps: '', notes: '', optional: false })
    await request(app).put('/api/days/2026-11-04/exercises/1').send({ setsDone: 4 })

    await request(app)
      .put('/api/exercises/1')
      .send({ name: 'Dips', groupIds: [1], measure: 'reps', archived: true })
      .expect(200)

    expect((await request(app).get('/api/exercises')).body[0].archived).toBe(true)
    expect((await request(app).get('/api/plan')).body).toEqual([])
    expect((await request(app).get('/api/days/2026-11-04')).body.entries[0]).toMatchObject({ name: 'Dips', setsDone: 4 })
    expect((await request(app).get('/api/weeks/2026-11-04')).body.groups[0].setsDone).toBe(4)
  })

  test('can be renamed and moved to other groups', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app).post('/api/groups').send({ name: 'Triceps' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Pushups', groupIds: [1] })

    await request(app)
      .put('/api/exercises/1')
      .send({ name: 'Push-ups', groupIds: [2], measure: 'reps', archived: false })
      .expect(200, {
        id: 1,
        used: false,
        name: 'Push-ups',
        groupIds: [2],
        measure: 'reps',
        track: 'sets',
        assisted: false,
        easier: null,
        archived: false,
        bodyweight: false,
        ownEffort: false,
        timer: null,
        setting: null,
        restSeconds: null,
        countsReps: false,
        libraryId: null,
        secondaryGroupIds: [],
        equipment: null,
      })

    await request(app)
      .get('/api/exercises')
      .expect(200, [
        {
          id: 1,
          used: false,
          name: 'Push-ups',
          groupIds: [2],
          measure: 'reps',
          track: 'sets',
          assisted: false,
          easier: null,
          archived: false,
          bodyweight: false,
          ownEffort: false,
          timer: null,
          setting: null,
          restSeconds: null,
          countsReps: false,
          libraryId: null,
          secondaryGroupIds: [],
          equipment: null,
        },
      ])
  })

  test('an edit that is refused changes nothing: not the name, not its groups', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app).post('/api/groups').send({ name: 'Triceps' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Dips', groupIds: [1, 2] })
      .expect(201)
    await request(app).delete('/api/groups/2').set('X-Pumpernickel', '1').expect(204) // in another tab, meanwhile

    await request(app)
      .put('/api/exercises/1')
      .send({ name: 'Ring dips', groupIds: [2, 1], measure: 'reps', archived: false })
      .expect(400)

    expect((await request(app).get('/api/exercises')).body[0]).toMatchObject({ name: 'Dips', groupIds: [1] })
  })
})

describe('weekly plan', () => {
  test('lists entries by weekday (1 = Monday), then in the order they were added', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] })

    const pushUps = { weekday: 3, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate with pistols', optional: false }
    const dips = { weekday: 1, exerciseId: 2, sets: '3–4', reps: '8–12', notes: '', optional: true }
    await request(app)
      .post('/api/plan')
      .send(pushUps)
      .expect(201, { id: 1, ...pushUps, minutes: null, apart: false })
    await request(app).post('/api/plan').send(dips).expect(201)

    await request(app)
      .get('/api/plan')
      .expect(200, [
        { id: 2, ...dips, minutes: null, apart: false },
        { id: 1, ...pushUps, minutes: null, apart: false },
      ])
  })

  test('entries can be changed', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Nordic curl negatives', groupIds: [] })
    const entry = { weekday: 5, exerciseId: 1, sets: '2–3', reps: '3–6', notes: 'First weeks', optional: false }
    await request(app).post('/api/plan').send(entry)

    const changed = { ...entry, sets: '4', notes: '', optional: true }
    await request(app)
      .put('/api/plan/1')
      .send(changed)
      .expect(200, { id: 1, ...changed, minutes: null, apart: false })
    await request(app)
      .get('/api/plan')
      .expect(200, [{ id: 1, ...changed, minutes: null, apart: false }])
  })

  test('an entry can say how many minutes it takes in all: kept when left out, none again with null, copied into a new plan', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    const entry = { weekday: 4, exerciseId: 1, sets: '1', reps: '', notes: '', optional: false }
    await request(app)
      .post('/api/plan')
      .send({ ...entry, minutes: 165 })
      .expect(201, { id: 1, ...entry, minutes: 165, apart: false })
    await request(app)
      .put('/api/plan/1')
      .send({ ...entry, notes: 'Gym' })
      .expect(200, { id: 1, ...entry, notes: 'Gym', minutes: 165, apart: false })
    await request(app).post('/api/plans').send({ startsOn: '2099-01-05' }).expect(201)
    await request(app)
      .get('/api/plan?plan=2')
      .expect(200, [{ id: 2, ...entry, notes: 'Gym', minutes: 165, apart: false }])
    await request(app)
      .put('/api/plan/1')
      .send({ ...entry, minutes: null })
      .expect(200, { id: 1, ...entry, minutes: null, apart: false })
    await request(app)
      .get('/api/plan?plan=1')
      .expect(200, [{ id: 1, ...entry, minutes: null, apart: false }])

    for (const minutes of [0, -5, 1441, '90', true])
      await request(app)
        .put('/api/plan/2')
        .send({ ...entry, minutes })
        .expect(400, { error: 'Minutes are a number above 0 and up to 1,440, or none.' })
    await request(app)
      .post('/api/plan')
      .send({ ...entry, minutes: 0 })
      .expect(400)
    await request(app)
      .get('/api/plan?plan=2')
      .expect(200, [{ id: 2, ...entry, notes: 'Gym', minutes: 165, apart: false }])
  })
})

describe('training days', () => {
  async function appWithPlan() {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] })
    await request(app).post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate', optional: false })
    await request(app).post('/api/plan').send({ weekday: 3, exerciseId: 2, sets: '4', reps: '4–8', notes: '', optional: false })
    return app
  }

  test("show that weekday's plan with nothing done yet", async () => {
    const app = await appWithPlan()
    // 2026-11-02 is a Monday
    await request(app)
      .get('/api/days/2026-11-02')
      .expect(200, {
        date: '2026-11-02',
        holiday: null,
        entries: [
          {
            exerciseId: 1,
            name: 'Push-ups',
            sets: '4',
            reps: '4–8',
            notes: 'Alternate',
            optional: false,
            setsDone: 0,
            extra: false,
            skipped: false,
            details: [],
            setting: null,
            apart: false,
            previous: null,
            best: null,
            stall: null,
            lighterWeek: null,
          },
        ],
        note: '',
        efforts: [],
        bodyKg: null,
      })
  })

  test('remember how many sets were done on that date', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 }).expect(204)

    const monday = await request(app).get('/api/days/2026-11-02').expect(200)
    expect(monday.body.entries[0].setsDone).toBe(3)
    const nextMonday = await request(app).get('/api/days/2026-11-09').expect(200)
    expect(nextMonday.body.entries[0].setsDone).toBe(0)
  })

  test('keep showing logged sets after the exercise was moved to another day', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 })
    await request(app).put('/api/plan/1').send({ weekday: 2, exerciseId: 1, sets: '4', reps: '4–8', notes: 'Alternate', optional: false })

    await request(app)
      .get('/api/days/2026-11-02')
      .expect(200, {
        date: '2026-11-02',
        holiday: null,
        entries: [
          {
            exerciseId: 1,
            name: 'Push-ups',
            sets: '',
            reps: '',
            notes: '',
            optional: false,
            setsDone: 3,
            extra: true,
            skipped: false,
            details: [],
            setting: null,
            apart: false,
            previous: null,
            best: null,
            stall: null,
            lighterWeek: null,
          },
        ],
        note: '',
        efforts: [],
        bodyKg: null,
      })
  })
})

describe('extra exercises for one day', () => {
  async function appWithPlan() {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] })
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] })
    await request(app).post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false })
    return app
  }

  test('show on that day even before a set is done, without changing the plan', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-02/exercises/2').send({ setsDone: 0 }).expect(204)

    const monday = await request(app).get('/api/days/2026-11-02').expect(200)
    expect(monday.body.entries.map((entry: { name: string; extra: boolean }) => [entry.name, entry.extra])).toEqual([
      ['Push-ups', false],
      ['Dips', true],
    ])
    const nextMonday = await request(app).get('/api/days/2026-11-09').expect(200)
    expect(nextMonday.body.entries).toHaveLength(1)
    const plan = await request(app).get('/api/plan').expect(200)
    expect(plan.body).toHaveLength(1)
  })
  test('can be removed again, with their logged sets', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-02/exercises/2').send({ setsDone: 2 })

    await request(app).delete('/api/days/2026-11-02/exercises/2').set('X-Pumpernickel', '1').expect(204)

    const monday = await request(app).get('/api/days/2026-11-02').expect(200)
    expect(monday.body.entries.map((entry: { name: string }) => entry.name)).toEqual(['Push-ups'])
  })
})

describe('skipping', () => {
  test('marks a planned exercise as skipped on purpose for one date, and can be undone', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] })
    await request(app).post('/api/plan').send({ weekday: 3, exerciseId: 1, sets: '4', reps: '', notes: '', optional: false })

    await request(app).put('/api/days/2026-11-04/exercises/1/skip').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/days/2026-11-04')).body.entries[0].skipped).toBe(true)
    expect((await request(app).get('/api/days/2026-11-11')).body.entries[0].skipped).toBe(false)

    await request(app).delete('/api/days/2026-11-04/exercises/1/skip').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/days/2026-11-04')).body.entries[0].skipped).toBe(false)
  })
})

describe('day notes', () => {
  test('are saved per date', async () => {
    const app = await newApp()
    await request(app).put('/api/days/2026-11-02/note').send({ note: 'Fingers tired' }).expect(204)

    expect((await request(app).get('/api/days/2026-11-02')).body.note).toBe('Fingers tired')
    expect((await request(app).get('/api/days/2026-11-03')).body.note).toBe('')
  })
})

describe('set details', () => {
  async function appWithLoggedPullUps() {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Weighted pull-ups', groupIds: [] })
    await request(app).put('/api/days/2026-11-06/exercises/1').send({ setsDone: 3 })
    return app
  }

  test('reps and weight can be noted per done set', async () => {
    const app = await appWithLoggedPullUps()
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: 6, weightKg: 20 }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/3').send({ reps: 4, weightKg: null }).expect(204)

    const day = await request(app).get('/api/days/2026-11-06')
    expect(day.body.entries[0].details).toEqual([
      { setNumber: 1, reps: 6, weightKg: 20, easierReps: null, timedReps: null, bands: null },
      { setNumber: 3, reps: 4, weightKg: null, easierReps: null, timedReps: null, bands: null },
    ])
  })

  test('of sets that are taken back are dropped', async () => {
    const app = await appWithLoggedPullUps()
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/3').send({ reps: 4, weightKg: 20 })
    await request(app).put('/api/days/2026-11-06/exercises/1').send({ setsDone: 2 })
    await request(app).put('/api/days/2026-11-06/exercises/1').send({ setsDone: 3 })

    expect((await request(app).get('/api/days/2026-11-06')).body.entries[0].details).toEqual([])
  })

  test('are only kept for done sets; emptied, they are removed; refused unless whole reps and numeric kg', async () => {
    const app = await appWithLoggedPullUps()
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/4').send({ reps: 4, weightKg: 20 }).expect(204) // a late write
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/2').send({ reps: 5, weightKg: 22.5 }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: 5 }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: null, weightKg: null }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/2').send({ reps: 4.5, weightKg: 20 }).expect(400)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/2').send({ reps: 4, weightKg: '20' }).expect(400)

    expect((await request(app).get('/api/days/2026-11-06')).body.entries[0].details).toEqual([
      { setNumber: 2, reps: 5, weightKg: 22.5, easierReps: null, timedReps: null, bands: null },
    ])
  })

  test('each entry carries the last earlier session with details, to repeat or beat', async () => {
    const app = await appWithLoggedPullUps()
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: 6, weightKg: 20 })
    await request(app).put('/api/days/2026-11-09/exercises/1').send({ setsDone: 2 }) // no details: not a session to compare
    await request(app).put('/api/days/2026-11-13/exercises/1').send({ setsDone: 1 })

    const later = await request(app).get('/api/days/2026-11-13')
    expect(later.body.entries[0].previous).toEqual({
      date: '2026-11-06',
      details: [{ setNumber: 1, reps: 6, weightKg: 20, easierReps: null, timedReps: null, bands: null }],
      rpe: null,
      bodyKg: null,
      setting: null,
    })
    expect((await request(app).get('/api/days/2026-11-06')).body.entries[0].previous).toBeNull()
  })

  test('what to ask for per set is set per exercise, and stays when left out', async () => {
    const app = await appWithLoggedPullUps()
    const exercise = { name: 'Weighted pull-ups', groupIds: [], measure: 'reps', archived: false }
    const saved = {
      id: 1,
      used: true,
      ...exercise,
      track: 'weighted',
      assisted: false,
      easier: null,
      bodyweight: false,
      ownEffort: false,
      timer: null,
      setting: null,
      restSeconds: null,
      countsReps: false,
      libraryId: null,
      secondaryGroupIds: [],
      equipment: null,
    }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, track: 'weighted' })
      .expect(200, saved)
    await request(app).put('/api/exercises/1').send(exercise).expect(200, saved)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, track: 'kg' })
      .expect(400)
    expect((await request(app).get('/api/exercises')).body[0].track).toBe('weighted')
  })

  test('a held exercise can count reps in the time (side plank hip dips): each set notes both, records count reps first', async () => {
    const app = await newApp()
    const plank = { name: 'Side plank hip dips', groupIds: [], measure: 'seconds', track: 'amount', archived: false }
    await request(app).post('/api/exercises').send({ name: plank.name, groupIds: [] })
    await request(app)
      .put('/api/exercises/1')
      .send({ ...plank, countsReps: true })
      .expect(200, {
        id: 1,
        used: false,
        ...plank,
        assisted: false,
        easier: null,
        bodyweight: false,
        ownEffort: false,
        timer: null,
        setting: null,
        restSeconds: null,
        countsReps: true,
        libraryId: null,
        secondaryGroupIds: [],
        equipment: null,
      })
    await request(app).put('/api/exercises/1').send(plank).expect(200) // left out: stays
    expect((await request(app).get('/api/exercises')).body[0].countsReps).toBe(true)
    await request(app)
      .put('/api/exercises/1')
      .send({ ...plank, countsReps: 'yes' })
      .expect(400)

    await request(app).put('/api/days/2026-12-03/exercises/1').send({ setsDone: 2 })
    await request(app).put('/api/days/2026-12-03/exercises/1/sets/1').send({ reps: 45, timedReps: 10 }).expect(204)
    await request(app).put('/api/days/2026-12-03/exercises/1/sets/2').send({ reps: 60, timedReps: 9 }).expect(204)
    await request(app).put('/api/days/2026-12-03/exercises/1/sets/2').send({ reps: 60, timedReps: 9.5 }).expect(400)
    expect((await request(app).get('/api/days/2026-12-03')).body.entries[0].details).toEqual([
      { setNumber: 1, reps: 45, weightKg: null, easierReps: null, timedReps: 10, bands: null },
      { setNumber: 2, reps: 60, weightKg: null, easierReps: null, timedReps: 9, bands: null },
    ])
    const csv = (await request(app).get('/api/export.csv')).text.split('\n')
    expect(csv[1]).toBe('2026-12-03,Side plank hip dips,,1,45,,,,,,10,')

    // More reps in the time beat a longer hold; the record is that set, to beat on the next day.
    await request(app).put('/api/days/2026-12-10/exercises/1').send({ setsDone: 1 })
    await request(app).put('/api/days/2026-12-10/exercises/1/sets/1').send({ reps: 40, timedReps: 11 }).expect(204)
    const day = (await request(app).get('/api/days/2026-12-10')).body.entries[0]
    expect(day.best).toMatchObject({ date: '2026-12-03', reps: 45, timedReps: 10 })
    expect(day.previous.details[0]).toMatchObject({ reps: 45, timedReps: 10 })
    const steps = (await request(app).get('/api/records')).body[0].steps
    expect(steps.map((s: { reps: number; timedReps: number }) => [s.reps, s.timedReps])).toEqual([
      [45, 10],
      [40, 11],
    ])

    // A copy counts them too.
    const { body: copy } = await request(app).post('/api/exercises/1/copy').send({ name: 'Side plank hip raises' }).expect(201)
    expect(copy.countsReps).toBe(true)
  })

  test('an easier variation per exercise; each set notes its reps too, in the CSV as well', async () => {
    const app = await appWithLoggedPullUps()
    const exercise = { name: 'Weighted pull-ups', groupIds: [], measure: 'reps', archived: false }
    const flags = {
      used: true,
      assisted: false,
      bodyweight: false,
      ownEffort: false,
      timer: null,
      setting: null,
      restSeconds: null,
      countsReps: false,
      libraryId: null,
      secondaryGroupIds: [],
      equipment: null,
    }
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, track: 'amount', easier: ' Band pull-ups ' })
      .expect(200, { id: 1, ...exercise, track: 'amount', easier: 'Band pull-ups', ...flags })
    await request(app)
      .put('/api/exercises/1')
      .send(exercise)
      .expect(200, { id: 1, ...exercise, track: 'amount', easier: 'Band pull-ups', ...flags })
    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, easier: 5 })
      .expect(400)

    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: 4, easierReps: 4 }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/2').send({ reps: null, easierReps: 6 }).expect(204)
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/3').send({ reps: 3, easierReps: 1.5 }).expect(400)
    expect((await request(app).get('/api/days/2026-11-06')).body.entries[0].details).toEqual([
      { setNumber: 1, reps: 4, weightKg: null, easierReps: 4, timedReps: null, bands: null },
      { setNumber: 2, reps: null, weightKg: null, easierReps: 6, timedReps: null, bands: null },
    ])
    const csv = (await request(app).get('/api/export.csv')).text.split('\n')
    expect(csv.slice(1, 4)).toEqual([
      '2026-11-06,Weighted pull-ups,,1,4,,Band pull-ups,4,,,,',
      '2026-11-06,Weighted pull-ups,,2,,,Band pull-ups,6,,,,',
      '2026-11-06,Weighted pull-ups,,3,,,,,,,,',
    ])

    await request(app)
      .put('/api/exercises/1')
      .send({ ...exercise, easier: '  ' })
      .expect(200, { id: 1, ...exercise, track: 'amount', easier: null, ...flags })
  })
})

describe('history', () => {
  test('gives the done sets per group for the last weeks, oldest first, and the training days', async () => {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-ups', groupIds: [1] })
    await request(app).put('/api/days/2026-10-20/exercises/1').send({ setsDone: 2 }) // too old
    await request(app).put('/api/days/2026-10-27/exercises/1').send({ setsDone: 4 })
    await request(app).put('/api/days/2026-11-02/exercises/1').send({ setsDone: 3 })
    await request(app).put('/api/days/2026-11-03/exercises/1').send({ setsDone: 0 }) // an extra, nothing done

    await request(app)
      .get('/api/history/2026-11-04?weeks=2')
      .expect(200, {
        weeks: [
          { start: '2026-10-26', end: '2026-11-01', groups: [{ id: 1, name: 'Chest', setsDone: 4 }] },
          { start: '2026-11-02', end: '2026-11-08', groups: [{ id: 1, name: 'Chest', setsDone: 3 }] },
        ],
        trainingDays: [
          { date: '2026-10-27', setsDone: 4, efforts: [] },
          { date: '2026-11-02', setsDone: 3, efforts: [] },
        ],
      })
  })

  test('of one exercise lists its sessions with their details, newest first', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Max hangs', groupIds: [] })
    await request(app).put('/api/days/2026-10-30/exercises/1').send({ setsDone: 5 })
    await request(app).put('/api/days/2026-10-30/exercises/1/sets/1').send({ reps: null, weightKg: 18 })
    await request(app).put('/api/days/2026-11-06/exercises/1').send({ setsDone: 6 })
    await request(app).put('/api/days/2026-11-07/exercises/1').send({ setsDone: 0 })

    await request(app)
      .get('/api/exercises/1/sessions')
      .expect(200, [
        { date: '2026-11-06', setsDone: 6, details: [], rpe: null, bodyKg: null, setting: null },
        {
          date: '2026-10-30',
          setsDone: 5,
          details: [{ setNumber: 1, reps: null, weightKg: 18, easierReps: null, timedReps: null, bands: null }],
          rpe: null,
          bodyKg: null,
          setting: null,
        },
      ])
  })
})

describe('weekly totals', () => {
  test('count each done set for every group of its exercise, Monday to Sunday', async () => {
    const app = await newApp()
    for (const name of ['Chest', 'Triceps', 'Calves']) await request(app).post('/api/groups').send({ name })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-ups', groupIds: [1, 2] })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Dips', groupIds: [2] })

    await request(app).put('/api/days/2026-11-01/exercises/1').send({ setsDone: 2 }) // Sunday before
    await request(app).put('/api/days/2026-11-02/exercises/1').send({ setsDone: 4 }) // Monday
    await request(app).put('/api/days/2026-11-08/exercises/2').send({ setsDone: 3 }) // Sunday
    await request(app).put('/api/days/2026-11-09/exercises/2').send({ setsDone: 1 }) // Monday after

    await request(app)
      .get('/api/weeks/2026-11-05')
      .expect(200, {
        start: '2026-11-02',
        end: '2026-11-08',
        groups: [
          { id: 1, name: 'Chest', setsDone: 4, setsPlanned: 0 },
          { id: 2, name: 'Triceps', setsDone: 7, setsPlanned: 0 },
          { id: 3, name: 'Calves', setsDone: 0, setsPlanned: 0 },
        ],
        sources: {
          exercises: [
            { id: 1, groupIds: [1, 2], secondaryGroupIds: [] },
            { id: 2, groupIds: [2], secondaryGroupIds: [] },
          ],
          counting: 'full',
          days: [
            { date: '2026-11-02', exerciseId: 1, planned: [], setsDone: 4, skipped: false },
            { date: '2026-11-08', exerciseId: 2, planned: [], setsDone: 3, skipped: false },
          ],
        },
      })
  })
})

describe('sets still planned this week', () => {
  async function appWithPlan() {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-ups', groupIds: [1] })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Dips', groupIds: [1] })
    const entry = { exerciseId: 1, sets: '4', reps: '', notes: '', optional: false }
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 1 }) // Monday 2 Nov, already past
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 3, sets: '3–4' }) // Wednesday 4 Nov, today
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 5 }) // Friday 6 Nov
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 6, exerciseId: 2, optional: true }) // not counted
    return app
  }

  test('count the planned sets from today to Sunday that are not done yet', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-04/exercises/1').send({ setsDone: 1 })

    const week = await request(app).get('/api/weeks/2026-11-02?from=2026-11-04').expect(200)
    expect(week.body.groups).toEqual([{ id: 1, name: 'Chest', setsDone: 1, setsPlanned: 2 + 4 }])
  })

  test('leave out skipped exercises', async () => {
    const app = await appWithPlan()
    await request(app).put('/api/days/2026-11-06/exercises/1/skip').set('X-Pumpernickel', '1')

    const week = await request(app).get('/api/weeks/2026-11-02?from=2026-11-04').expect(200)
    expect(week.body.groups[0].setsPlanned).toBe(3)
  })
})

describe('export', () => {
  async function appWithData() {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Back & lats' })
    await request(app).post('/api/groups').send({ name: 'Biceps' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Weighted pull-ups', groupIds: [1, 2] })
    await request(app).put('/api/days/2026-11-06/exercises/1').send({ setsDone: 2 })
    await request(app).put('/api/days/2026-11-06/exercises/1/sets/1').send({ reps: 6, weightKg: 20 })
    await request(app).put('/api/days/2026-11-06/note').send({ note: 'Strong day' })
    return app
  }

  test('downloads everything as JSON', async () => {
    const app = await appWithData()
    const response = await request(app).get('/api/export.json').expect(200)

    expect(response.headers['content-disposition']).toMatch(/attachment; filename="?training-\d{4}-\d{2}-\d{2}\.json/)
    const data = JSON.parse(response.text)
    expect(Object.keys(data)).toEqual([
      'muscle_groups',
      'exercises',
      'exercise_groups',
      'plans',
      'plan_entries',
      'kept_apart',
      'set_logs',
      'set_details',
      'skipped_exercises',
      'day_notes',
      'day_efforts',
      'milestones',
      'setting_changes',
      'bands',
      'gyms',
      'gym_colours',
      'climbs',
      'profile',
      'weights',
      'activities',
      'training_minutes',
      'foods',
      'food_barcodes',
      'food_portions',
      'meal_names',
      'diary_entries',
      'day_status',
      'recipe_ingredients',
      'combos',
      'combo_items',
      'waist',
      'reminder_settings',
      'reminders_sent',
      'supplements',
      'supplement_intake',
      'supplement_slot_reminders',
      'supplement_slot_reminders_sent',
      'app_settings',
      'imported_items',
    ])
    // Every table of yours: all but the idempotency cache, the users, the instance's settings and the sign-in tables
    // (and the migrations' list, which is no entity's); your settings under their old name.
    const notYours = ['idempotency_keys', 'users', 'instance_settings', ...signInEntities.map((entity) => entity.meta.tableName)]
    const all = entities
      .map((entity) => (entity.meta.tableName === 'user_settings' ? 'app_settings' : entity.meta.tableName))
      .filter((table) => !notYours.includes(table))
    expect(Object.keys(data).sort()).toEqual(all.sort())
    expect(data.set_details).toEqual([
      { date: '2026-11-06', exercise_id: 1, set_number: 1, reps: 6, weight_kg: 20, easier_reps: null, timed_reps: null, bands: null },
    ])
  })

  test('downloads the logged sets as CSV, one row per set', async () => {
    const app = await appWithData()
    const response = await request(app).get('/api/export.csv').expect(200)

    expect(response.headers['content-type']).toMatch(/text\/csv/)
    expect(response.text).toBe(
      [
        'date,exercise,muscle groups,set,reps or seconds,kg,easier variation,its reps,setting,its value,reps in the time,bands',
        '2026-11-06,Weighted pull-ups,Back & lats; Biceps,1,6,20,,,,,,',
        '2026-11-06,Weighted pull-ups,Back & lats; Biceps,2,,,,,,,,',
        '',
      ].join('\n'),
    )
  })
})

describe('deleting', () => {
  async function appWithLoggedPushUps() {
    const app = await newApp()
    await request(app).post('/api/groups').send({ name: 'Chest' })
    await request(app).post('/api/groups').send({ name: 'Triceps' })
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Push-ups', groupIds: [1, 2] })
    await request(app).post('/api/plan').send({ weekday: 1, exerciseId: 1, sets: '4', reps: '4–8', notes: '', optional: false })
    await request(app).put('/api/days/2026-11-02/exercises/1').send({ setsDone: 4 })
    return app
  }

  test('a plan entry removes it from the plan', async () => {
    const app = await appWithLoggedPushUps()
    await request(app).delete('/api/plan/1').set('X-Pumpernickel', '1').expect(204)
    await request(app).get('/api/plan').expect(200, [])
  })

  test('an exercise also removes its plan entries and logged sets', async () => {
    const app = await appWithLoggedPushUps()
    await request(app).delete('/api/exercises/1').set('X-Pumpernickel', '1').expect(204)

    await request(app).get('/api/exercises').expect(200, [])
    await request(app).get('/api/plan').expect(200, [])
    const week = await request(app).get('/api/weeks/2026-11-02')
    expect(week.body.groups.map((group: { setsDone: number }) => group.setsDone)).toEqual([0, 0])
  })

  test('a muscle group removes it from its exercises', async () => {
    const app = await appWithLoggedPushUps()
    await request(app).delete('/api/groups/1').set('X-Pumpernickel', '1').expect(204)

    await request(app)
      .get('/api/groups')
      .expect(200, [{ id: 2, name: 'Triceps' }])
    const exercises = await request(app).get('/api/exercises')
    expect(exercises.body[0].groupIds).toEqual([2])
  })
})

describe('invalid input', () => {
  test('a name that is already taken is refused', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] })
    await request(app).post('/api/exercises').send({ name: 'Dips', groupIds: [] }).expect(400, { error: 'This name is already taken.' })
  })

  test('an empty name is refused', async () => {
    const app = await newApp()
    const response = await request(app).post('/api/groups').send({ name: '' }).expect(400)
    expect(response.body.error).toBe('The value of "name" is not allowed.')
    await request(app).get('/api/groups').expect(200, [])
  })
})

test('CSV fields with a carriage return are quoted too', async () => {
  const { csvField } = await import('./platform/csv.ts')
  expect(csvField('Brot\rfrisch')).toBe('"Brot\rfrisch"')
  expect(csvField('Brot')).toBe('Brot')
})
