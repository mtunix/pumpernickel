import request from 'supertest'
import { diaryTotals } from './diary/diary.ts'
import { firstUserEm, testApp, testDatabase } from './test-databases.ts'

const person = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

/** 80 kg all week before 10 Nov (a Tuesday); BMR 1,750, base 2,450, deficit 440, target without activities 2,010. */
async function seed(profile: object = {}) {
  const app = (await testApp()).app
  await request(app).put('/api/profile').send({ ...person, ...profile })
  for (let day = 3; day <= 10; day++) await request(app).put(`/api/weights/2026-11-${String(day).padStart(2, '0')}`).send({ kg: 80 })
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
      training: { sources: [], overrides: [], codes: {} },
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
    goalWeight: null, // none set (server/goal.test.ts)
    bmr: 1750,
    tdeeSource: 'formula',
    pal: 1.4,
    base: 2450,
    usualActivityKcal: 0,
    deficit: 440,
    activities: [expect.objectContaining({ source: 'training', code: '02054', minutes: 12, kcal: 40, note: 'Bench press' })],
    // What From training comes from, so the phone can work it out again offline (client/offline/writes.ts).
    training: {
      sources: [{ exerciseId: 1, name: 'Bench press', code: '02054', minutesPerSet: 3, setsDone: 4, skipped: false }],
      overrides: [],
      codes: { '02054': { description: expect.any(String), met: 3.5 } },
    },
    activityKcal: 40,
    activityShare: 0.5,
    creditedActivityKcal: 20,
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
  })
})

test('a past day keeps the target of the settings it had', async () => {
  const app = await seed()
  await request(app).put('/api/profile').send({ ...person, validFrom: '2026-11-12', goal: 'maintain' })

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

test('uses the accepted adaptive base in adaptive mode', async () => {
  const app = await seed({ tdeeMode: 'adaptive', adaptiveBaseKcal: 2600 })
  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({
    tdeeSource: 'adaptive',
    bmr: 1750,
    base: 2600,
    target: 2160,
  })
  // The credited share of the usual activity in the accepted TDEE comes off: 2,600 − 0.5 × 400.
  const active = await seed({ tdeeMode: 'adaptive', adaptiveBaseKcal: 2600, adaptiveActivityKcal: 400 })
  expect((await request(active).get('/api/energy/2026-11-10')).body).toMatchObject({ base: 2400, usualActivityKcal: 200, target: 1960 })
  await request(active).put('/api/profile').send({ ...person, tdeeMode: 'adaptive', adaptiveBaseKcal: 2600, adaptiveActivityKcal: 400, activityShare: 0 })
  expect((await request(active).get('/api/energy/2026-11-10')).body).toMatchObject({ base: 2600, usualActivityKcal: 0, target: 2160 })
  // Without an accepted value the formula stays.
  const formula = await seed({ tdeeMode: 'adaptive', adaptiveBaseKcal: null })
  expect((await request(formula).get('/api/energy/2026-11-10')).body).toMatchObject({ tdeeSource: 'formula', base: 2450 })
})

test('macros as a ratio of the target, and a fixed deficit', async () => {
  const app = await seed({ macroMode: 'ratio', proteinPct: 30, carbsPct: 40, fatPct: 30, goalMode: 'kcal', fixedKcal: 450 })
  expect((await request(app).get('/api/energy/2026-11-10')).body).toMatchObject({
    deficit: 450,
    target: 2000,
    macros: { proteinG: 150, carbsG: 200, fatG: 67, ratio: { protein: 30, carbs: 40, fat: 30 } },
  })
})

test('diaryTotals lists every date with zeros until the diary fills it', async () => {
  const days = await diaryTotals((await firstUserEm((await testDatabase()).orm)), '2026-11-09', '2026-11-11')
  expect(days.map((day) => day.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11'])
  expect(days[0]).toEqual({ date: '2026-11-09', kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, saturatedFat: 0, salt: 0 })
})
