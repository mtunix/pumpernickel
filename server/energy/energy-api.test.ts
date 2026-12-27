import request from 'supertest'
import { diaryTotals } from '../diary/diary.ts'
import { firstUserEm, testApp, testDatabase } from '../testing/test-databases.ts'

const person = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

/** 80 kg all week before 10 Nov (a Tuesday); BMR 1,750, base 2,450, deficit 440, target without activities 2,010. */
async function seed(profile: object = {}) {
  const app = (await testApp()).app
  await request(app)
    .put('/api/profile')
    .send({ ...person, ...profile })
  for (let day = 3; day <= 10; day++)
    await request(app)
      .put(`/api/weights/2026-11-${String(day).padStart(2, '0')}`)
      .send({ kg: 80 })
  return app
}

test('asks for the profile and a weigh-in first', async () => {
  const app = (await testApp()).app
  await request(app)
    .get('/api/energy/2026-11-10')
    .expect(200, {
      ready: false,
      date: '2026-11-10',
      missing: ['profile', 'weight'],
      weight: null,
      activities: [],
      planned: [],
      training: { sources: [], overrides: [], codes: {}, planned: false },
    })
  await request(app).put('/api/weights/2026-11-10').send({ kg: 80 })
  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({ ready: false, missing: ['profile'] })
})

test("gives the day's target, macros, nutrient limits and week", async () => {
  const app = await seed()
  await request(app).post('/api/exercises').send({ name: 'Bench press', groupIds: [] })
  await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 4 }) // 12 min resistance training = 40 kcal

  const { body } = await request(app).get('/api/energy/2026-11-10').expect(200)
  expect(body).toEqual({
    ready: true,
    date: '2026-11-10',
    profileValidFrom: '2026-11-01',
    weight: { kg: 80, asOf: '2026-11-10', count: 7, fewDataPoints: false, weighIn: 80, changeKg: 0, changePct: 0, water: null },
    goalWeight: null, // none set (server/energy/goal.test.ts)
    bmr: 1750,
    tdeeSource: 'formula',
    pal: 1.4,
    base: 2450,
    usualActivityKcal: 0,
    deficit: 440,
    activities: [expect.objectContaining({ source: 'training', code: '02054', minutes: 12, kcal: 40, note: 'Bench press' })],
    // What From training comes from, so the phone can work it out again offline (client/offline/writes.ts).
    training: {
      sources: [{ exerciseId: 1, name: 'Bench press', code: '02054', minutesPerSet: 3, setsDone: 4, skipped: false, plan: null }],
      overrides: [],
      codes: { '02054': { description: expect.any(String), met: 3.5 } },
      planned: false, // not today: nothing planned counts
    },
    activityKcal: 40,
    activityShare: 0.5,
    creditedActivityKcal: 20,
    planned: [],
    plannedKcal: 0,
    creditedPlannedKcal: 0,
    target: 2030,
    eaten: { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 },
    left: 2030,
    macros: { proteinG: 160, carbsG: 204, fatG: 64, ratio: { protein: 32, carbs: 40, fat: 28 } },
    nutrients: { fibreMinG: 30, saltMaxG: 6, sugarMaxG: 51, saturatedFatMaxG: 23 },
    week: {
      start: '2026-11-09',
      end: '2026-11-15',
      target: 6 * 2010 + 2030,
      eaten: 0,
      left: 6 * 2010 + 2030,
      days: [
        { date: '2026-11-09', target: 2010, eaten: 0 },
        { date: '2026-11-10', target: 2030, eaten: 0 },
        { date: '2026-11-11', target: 2010, eaten: 0 }, // later days use the last known weight
        { date: '2026-11-12', target: 2010, eaten: 0 },
        { date: '2026-11-13', target: 2010, eaten: 0 },
        { date: '2026-11-14', target: 2010, eaten: 0 },
        { date: '2026-11-15', target: 2010, eaten: 0 },
      ],
    },
    // The rest it is worked out from (shared/day-energy.ts), for the phone: of the profile no more than counts.
    inputs: {
      settings: {
        ...{ sex: 'male', birthDate: '1990-01-01', heightCm: 180, pal: 1.4, tdeeMode: 'formula', adaptiveBaseKcal: null, adaptiveActivityKcal: null },
        ...{ goal: 'cut', goalMode: 'rate', ratePct: 0.5, fixedKcal: 500, activityShare: 0.5 },
        ...{ macroMode: 'perKg', proteinPerKg: 2, fatPerKg: 0.8, proteinPct: 30, carbsPct: 40, fatPct: 30 },
        ...{ fibreMinG: 30, saltMaxG: 6, sugarMaxPct: 10, saturatedFatMaxPct: 10 },
      },
      manualKcal: {},
    },
  })
})

test('a past day keeps the target of the settings it had', async () => {
  const app = await seed()
  await request(app)
    .put('/api/profile')
    .send({ ...person, validFrom: '2026-11-12', goal: 'maintain' })

  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({ target: 2010, deficit: 440 })
  expect((await request(app).get('/api/energy/2026-11-12')).body).toMatchObject({ target: 2450, deficit: 0 })
  const week = (await request(app).get('/api/energy/2026-11-10')).body.week
  expect(week.target).toBe(3 * 2010 + 4 * 2450)
})

test('manual activities are credited with the share', async () => {
  const app = await seed({ activityShare: 1 })
  await request(app).post('/api/days/2026-11-10/activities').send({ code: '17200', minutes: 60 }) // 3.8 × 80 = 304 kcal
  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({
    activityKcal: 304,
    creditedActivityKcal: 304,
    target: 2010 + 304,
  })
})

test('uses the accepted adaptive base in adaptive mode, and the formula without one', async () => {
  // (adaptiveBase: energy.test.ts) 2,600 − 0.5 × 400 of usual activity.
  const app = await seed({ tdeeMode: 'adaptive', adaptiveBaseKcal: 2600, adaptiveActivityKcal: 400 })
  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({ tdeeSource: 'adaptive', base: 2400, usualActivityKcal: 200 })
  const formula = await seed({ tdeeMode: 'adaptive', adaptiveBaseKcal: null })
  expect((await request(formula).get('/api/energy/2026-11-10')).body).toMatchObject({ tdeeSource: 'formula', base: 2450 })
})

test('diaryTotals lists every date with zeros until the diary fills it', async () => {
  const days = await diaryTotals(await firstUserEm((await testDatabase()).orm), '2026-11-09', '2026-11-11')
  expect(days.map((day) => day.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11'])
  expect(days[0]).toEqual({ date: '2026-11-09', kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 })
})

test("a week with a new plan from Wednesday: each day's done sets count with the minutes of that day's plan", async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(new Date('2026-11-08T08:00:00Z')) // Sunday: the first plan applies
    const app = await seed()
    await request(app).post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    await request(app).put('/api/training-activities/1').send({ activityCode: '15537', minutesPerSet: 90 }) // 5.8 MET
    const entry = { exerciseId: 1, sets: '1', reps: '', notes: '', optional: false, minutes: 60 }
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 2 })
      .expect(201) // Tuesday
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 4 })
      .expect(201) // Thursday
    const second = (await request(app).post('/api/plans').send({ startsOn: '2026-11-11' }).expect(201)).body.id // a copy
    const thursday = (await request(app).get(`/api/plan?plan=${second}`).expect(200)).body.find((e: { weekday: number }) => e.weekday === 4)
    await request(app)
      .put(`/api/plan/${thursday.id}`)
      .send({ ...entry, weekday: 4, minutes: 120 })
      .expect(200)
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 1 })
    await request(app).put('/api/days/2026-11-12/exercises/1').send({ setsDone: 1 })

    // (5.8 − 1) × 80 kg: 384 kcal an hour, half credited. Tuesday's plan says 60 min, Thursday's 120.
    const { week } = (await request(app).get('/api/energy/2026-11-12').expect(200)).body
    expect(week.days.filter((d: { date: string }) => ['2026-11-10', '2026-11-12'].includes(d.date))).toEqual([
      { date: '2026-11-10', target: 2010 + 192, eaten: 0 },
      { date: '2026-11-12', target: 2010 + 384, eaten: 0 },
    ])
  } finally {
    vi.useRealTimers()
  }
})

describe("today's plan counts as Planned until it is logged", () => {
  afterEach(() => vi.useRealTimers())

  /** Today is Tuesday 10 Nov: bench press 4 sets (3 min each, 40 kcal) and bouldering 1 × 60 min (384 kcal) planned. */
  async function planned(bouldering: object = {}) {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-10T08:00:00Z'))
    const app = await seed()
    await request(app).post('/api/exercises').send({ name: 'Bench press', groupIds: [] })
    await request(app).post('/api/exercises').send({ name: 'Bouldering', groupIds: [] })
    await request(app).put('/api/training-activities/2').send({ activityCode: '15537', minutesPerSet: 90 }) // 5.8 MET
    const entry = { weekday: 2, reps: '', notes: '', optional: false }
    await request(app)
      .post('/api/plan')
      .send({ ...entry, exerciseId: 1, sets: '4–5' })
      .expect(201)
    await request(app)
      .post('/api/plan')
      .send({ ...entry, exerciseId: 2, sets: '1', minutes: 60, ...bouldering })
      .expect(201)
    return app
  }

  test('the sessions still to come, their kcal and the credited share in the target and the week', async () => {
    const app = await planned()
    const { body } = await request(app).get('/api/energy/2026-11-10').expect(200)
    expect(body).toMatchObject({
      activities: [],
      activityKcal: 0,
      planned: [
        { code: '02054', minutes: 12, kcal: 40, note: 'Bench press', met: 3.5, description: expect.any(String) },
        { code: '15537', minutes: 60, kcal: 384, note: 'Bouldering', met: 5.8, description: expect.any(String) },
      ],
      plannedKcal: 424,
      creditedPlannedKcal: 212,
      target: 2010 + 212,
      left: 2010 + 212,
    })
    expect(body.week.days[1]).toEqual({ date: '2026-11-10', target: 2010 + 212, eaten: 0 })
    // Another Tuesday (next week; or one gone by) has its plan, but nothing planned counts.
    expect((await request(app).get('/api/energy/2026-11-17')).body).toMatchObject({ planned: [], plannedKcal: 0, target: 2010 })
  })

  test("done sets take its place: the entry's minutes per set when it has them; what is left of the sets stays planned", async () => {
    const app = await planned()
    await request(app).put('/api/days/2026-11-10/exercises/2').send({ setsDone: 1 })
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 1 })
    const { body } = await request(app).get('/api/energy/2026-11-10').expect(200)
    expect(body.activities).toEqual([
      expect.objectContaining({ code: '02054', minutes: 3, kcal: 10 }),
      expect.objectContaining({ code: '15537', minutes: 60, kcal: 384, setMinutes: 60 }), // the plan's 60, not 90
    ])
    expect(body).toMatchObject({ planned: [{ code: '02054', minutes: 9, kcal: 30 }], plannedKcal: 30, target: 2010 + 212 })
  })

  test('minutes set by hand count as logged; skipped and optional entries are not planned', async () => {
    const app = await planned()
    await request(app).put('/api/days/2026-11-10/training-minutes/15537').send({ minutes: 150 })
    await request(app).put('/api/days/2026-11-10/exercises/1/skip').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({ planned: [], plannedKcal: 0, activityKcal: 960 })

    const optional = await planned({ optional: true })
    expect((await request(optional).get('/api/energy/2026-11-10')).body).toMatchObject({ planned: [{ code: '02054' }], plannedKcal: 40 })
  })

  test('one swapped in is planned instead: the sets still to do, in its own minutes per set', async () => {
    const app = await planned()
    await request(app).post('/api/exercises').send({ name: 'Push-ups', groupIds: [] }).expect(201)
    await request(app).put('/api/training-activities/3').send({ activityCode: '15537', minutesPerSet: 2 }).expect(200)
    await request(app).put('/api/days/2026-11-10/exercises/1').send({ setsDone: 1 }).expect(204)
    await request(app).put('/api/days/2026-11-10/exercises/1/instead/3').send({}).expect(204)
    const { body } = await request(app).get('/api/energy/2026-11-10').expect(200)
    expect(body.activities).toMatchObject([{ code: '02054', minutes: 3 }])
    // Bouldering's 60 minutes, and 3 of the 4–5 sets at 2 minutes.
    expect(body.planned).toMatchObject([{ code: '15537', minutes: 66, note: 'Bouldering, Push-ups' }])
    await request(app).delete('/api/days/2026-11-10/exercises/1/instead/3').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/energy/2026-11-10')).body.planned).toMatchObject([
      { code: '02054', minutes: 9 },
      { code: '15537', minutes: 60 },
    ])
  })

  test("without minutes the entry counts its sets × the exercise's minutes per set", async () => {
    const app = await planned({ minutes: null })
    expect((await request(app).get('/api/energy/2026-11-10')).body.planned[1]).toMatchObject({ code: '15537', minutes: 90, kcal: 576 })
  })
})
