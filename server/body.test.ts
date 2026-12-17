import request from 'supertest'
import { profileDefaults } from './body.ts'
import { appWithoutLogin, testApp, testDatabases } from './test-databases.ts'

async function newApp() {
  return (await testApp()).app
}

const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

describe('profile', () => {
  test('is null until it is filled in', async () => {
    await request(await newApp()).get('/api/profile').expect(200, 'null')
  })

  test('takes the defaults for settings that are left out', async () => {
    const app = await newApp()
    const saved = await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person })
      .expect(200)
    expect(saved.body).toEqual({
      validFrom: '2026-11-01',
      ...person,
      pal: 1.4,
      goal: 'cut',
      goalMode: 'rate',
      ratePct: 0.5,
      fixedKcal: 500,
      macroMode: 'perKg',
      proteinPerKg: 2,
      fatPerKg: 0.8,
      proteinPct: 30,
      carbsPct: 40,
      fatPct: 30,
      activityShare: 0.5,
      fibreMinG: 30,
      saltMaxG: 6,
      sugarMaxPct: 10,
      saturatedFatMaxPct: 10,
      tdeeMode: 'formula',
      adaptiveBaseKcal: null,
      adaptiveActivityKcal: null,
      goalWeightKg: null,
    })
    expect((await request(app).get('/api/profile')).body).toEqual(saved.body)
    expect((await request(app).get('/api/profile/defaults')).body).toMatchObject({ pal: 1.4, proteinPerKg: 2 })
  })

  test('says in words which setting is out of range', async () => {
    const app = (await testApp()).app
    const put = (settings: object) => request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, ...settings }).expect(400)
    expect((await put({ goalMode: 'kcal', fixedKcal: 1600 })).body.error).toBe('The deficit or surplus must be between 0 and 1,500 kcal a day.')
    expect((await put({ ratePct: 2.5 })).body.error).toBe('The pace must be between 0 and 2 % body weight per week.')
    expect((await put({ macroMode: 'ratio', proteinPct: 40, carbsPct: 40, fatPct: 30 })).body.error).toBe('Protein, carbs and fat must add up to 100 %.')
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, goalMode: 'kcal', fixedKcal: 1500 }).expect(200)
  })

  test('keeps a version per start date, so a past day keeps its settings', async () => {
    const app = await newApp()
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, ratePct: 0.5 })
    await request(app).put('/api/profile').send({ validFrom: '2026-11-10', ...person, ratePct: 0.75 })

    expect((await request(app).get('/api/profile?date=2026-11-09')).body.ratePct).toBe(0.5)
    expect((await request(app).get('/api/profile?date=2026-11-10')).body.ratePct).toBe(0.75)
    expect((await request(app).get('/api/profile')).body.ratePct).toBe(0.75)
    // Days before the first version use the first one.
    expect((await request(app).get('/api/profile?date=2026-10-01')).body.ratePct).toBe(0.5)
    expect((await request(app).get('/api/profile/versions')).body.map((p: { validFrom: string }) => p.validFrom)).toEqual([
      '2026-11-01',
      '2026-11-10',
    ])
  })

  test('saving again on the same start date replaces that version', async () => {
    const app = await newApp()
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person })
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, pal: 1.6 })
    const versions = (await request(app).get('/api/profile/versions')).body
    expect(versions).toHaveLength(1)
    expect(versions[0].pal).toBe(1.6)
  })

  test('refuses invalid settings', async () => {
    const app = await newApp()
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, heightCm: 'tall' }).expect(400)
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, sex: 'other' }).expect(400)
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, proteinPct: 50 }).expect(400) // not 100 %
    await request(app).put('/api/profile').send({ validFrom: 'today', ...person }).expect(400)
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01' }).expect(400)
    await request(app).get('/api/profile').expect(200, 'null')
  })
})

// The weigh-ins on every database the ORM's tables are tested on (test-databases.ts).
describe.each(testDatabases)('$name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  async function newApp() {
    const { orm } = await database.open()
    return appWithoutLogin(orm)
  }

  describe('profile', () => {
    test('versions oldest first; ?date= compared as text, as SQLite did (not a date: after every version)', async () => {
      const app = await newApp()
      await request(app).put('/api/profile').send({ validFrom: '2026-11-10', ...person, pal: 1.6 }).expect(200)
      await request(app).put('/api/profile').send({ validFrom: '2026-10-01', ...person, goalWeightKg: 75.5 }).expect(200)
      const versions = (await request(app).get('/api/profile/versions')).body
      expect(versions.map((v: { validFrom: string }) => v.validFrom)).toEqual(['2026-10-01', '2026-11-10'])
      // Every setting, in the order the API has always sent them, nulls included; numbers, not strings.
      expect(Object.keys(versions[0])).toEqual(['validFrom', 'sex', 'birthDate', 'heightCm', ...Object.keys(profileDefaults)])
      expect(versions[0]).toMatchObject({ heightCm: 180, pal: 1.4, goalWeightKg: 75.5, adaptiveBaseKcal: null, adaptiveActivityKcal: null })
      const on = async (date: string) => (await request(app).get(`/api/profile?date=${date}`)).body.validFrom
      expect([await on('2026-09-01'), await on('2026-10-31'), await on('2026-11-10'), await on('abc'), await on('2026-13-45')]).toEqual([
        '2026-10-01',
        '2026-10-01',
        '2026-11-10',
        '2026-11-10',
        '2026-11-10',
      ])
      expect(await on('')).toBe('2026-10-01')
    })

    test("the table's checks answer 400 in the same words, and a refused version leaves the old one", async () => {
      const app = await newApp()
      await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person }).expect(200)
      const put = (settings: object) => request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person, ...settings })
      expect((await put({ sex: 'other', pal: 2 }).expect(400)).body).toEqual({ error: 'CHECK constraint failed: profile_sex_check' })
      expect((await put({ goal: null }).expect(400)).body).toEqual({ error: 'NOT NULL constraint failed: profile.goal' })
      // What node:sqlite could not bind stays a server error.
      await put({ macroMode: true }).expect(500)
      const versions = (await request(app).get('/api/profile/versions')).body
      expect(versions).toHaveLength(1)
      expect(versions[0]).toMatchObject({ sex: 'male', pal: 1.4, goal: 'cut', macroMode: 'perKg' })
    })
  })

  describe('weights', () => {
    test('one weigh-in per date: entering again replaces it, and it can be deleted', async () => {
      const app = await newApp()
      await request(app).put('/api/weights/2026-11-10').send({ kg: 80.4 }).expect(200, { date: '2026-11-10', kg: 80.4 })
      await request(app).put('/api/weights/2026-11-10').send({ kg: 80.1 })
      await request(app).put('/api/weights/2026-11-11').send({ kg: 79.9 })
      expect((await request(app).get('/api/weights?from=2026-11-10&to=2026-11-11')).body.weighIns).toEqual([
        { date: '2026-11-10', kg: 80.1 },
        { date: '2026-11-11', kg: 79.9 },
      ])

      await request(app).delete('/api/weights/2026-11-10').set('X-Pumpernickel', '1').expect(204)
      expect((await request(app).get('/api/weights?from=2026-11-10&to=2026-11-11')).body.weighIns).toEqual([
        { date: '2026-11-11', kg: 79.9 },
      ])
    })

    test('refuses a weight that is not a number', async () => {
      const app = await newApp()
      await request(app).put('/api/weights/2026-11-10').send({ kg: 'heavy' }).expect(400)
      await request(app).put('/api/weights/2026-11-10').send({ kg: 5 }).expect(400)
    })

    test('lists the 7-day average for each date that has weigh-ins in its window', async () => {
      const app = await newApp()
      await request(app).put('/api/weights/2026-11-01').send({ kg: 81 })
      await request(app).put('/api/weights/2026-11-03').send({ kg: 80 })
      const { body } = await request(app).get('/api/weights?from=2026-11-02&to=2026-11-09').expect(200)
      expect(body.weighIns).toEqual([{ date: '2026-11-03', kg: 80 }])
      expect(body.averages).toEqual([
        { date: '2026-11-02', kg: 81 },
        { date: '2026-11-03', kg: 80.5 },
        { date: '2026-11-04', kg: 80.5 },
        { date: '2026-11-05', kg: 80.5 },
        { date: '2026-11-06', kg: 80.5 },
        { date: '2026-11-07', kg: 80.5 },
        { date: '2026-11-08', kg: 80 }, // 1 Nov left the window
        { date: '2026-11-09', kg: 80 },
      ])
    })
  })

  describe('current weight', () => {
    test('is null before the first weigh-in', async () => {
      await request(await newApp()).get('/api/weight/2026-11-10').expect(200, 'null')
    })

    test('is the mean of the weigh-ins of the date and the 6 days before', async () => {
      const app = await newApp()
      for (const [date, kg] of [['2026-11-03', 90], ['2026-11-04', 81], ['2026-11-07', 80], ['2026-11-10', 79]] as const)
        await request(app).put(`/api/weights/${date}`).send({ kg })
      const { body } = await request(app).get('/api/weight/2026-11-10').expect(200)
      expect(body).toEqual({
        kg: 80, // 3 Nov is outside the window
        asOf: '2026-11-10',
        count: 3,
        fewDataPoints: false,
        weighIn: 79,
        changeKg: -10, // against the window 28 Oct–3 Nov
        changePct: expect.closeTo(-11.11),
        water: null, // no creatine logged
      })
    })

    test('marks fewer than 3 weigh-ins as few data points', async () => {
      const app = await newApp()
      await request(app).put('/api/weights/2026-11-08').send({ kg: 80 })
      await request(app).put('/api/weights/2026-11-09').send({ kg: 81 })
      const { body } = await request(app).get('/api/weight/2026-11-10')
      expect(body).toMatchObject({ kg: 80.5, count: 2, fewDataPoints: true, weighIn: null, changeKg: null, changePct: null })
    })

    test('falls back to the last known 7-day average and says from when', async () => {
      const app = await newApp()
      await request(app).put('/api/weights/2026-10-20').send({ kg: 82 })
      await request(app).put('/api/weights/2026-10-22').send({ kg: 81 })
      const { body } = await request(app).get('/api/weight/2026-11-10')
      expect(body).toMatchObject({ kg: 81.5, asOf: '2026-10-22', count: 2, fewDataPoints: true, weighIn: null })
    })

    test('compares with the 7-day average a week earlier', async () => {
      const app = await newApp()
      for (let day = 1; day <= 14; day++)
        await request(app)
          .put(`/api/weights/2026-11-${String(day).padStart(2, '0')}`)
          .send({ kg: day <= 7 ? 80 : 79.6 })
      const { body } = await request(app).get('/api/weight/2026-11-14')
      expect(body.changeKg).toBeCloseTo(-0.4)
      expect(body.changePct).toBeCloseTo(-0.5)
    })
  })

  test('a date that is not one deletes nothing and fails nothing, as before', async () => {
    const app = await newApp()
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 }).expect(200)
    await request(app).delete('/api/weights/today').set('X-Pumpernickel', '1').expect(204) // Postgres would take 'today' for a date
    await request(app).get('/api/weight/2026-11-10').expect(200).expect((res) => expect(res.body.weighIn).toBe(80))
  })
})

test('dates that are not real calendar dates are refused, and so are unbounded ranges', async () => {
  const app = await newApp()
  await request(app).put('/api/profile').send({ validFrom: '2026-02-30', ...person }).expect(400)
  await request(app).put('/api/weights/2026-02-30').send({ kg: 80 }).expect(400)
  await request(app).put('/api/weights/2026-11-10').send({ kg: 80 }).expect(200)
  await request(app).get('/api/weights').expect(400) // no from/to: used to loop over "undefined"
  await request(app).get('/api/weights?from=2000-01-01&to=9999-12-31').expect(400) // millions of days
  await request(app).get('/api/weights?from=2026-11-01&to=2026-11-30').expect(200)
  await request(app).get('/api/weight/someday').expect(400)
  await request(app).get('/api/energy/2026-13-01').expect(400)
  await request(app).post('/api/days/2026-02-30/activities').send({ code: '12150', minutes: 30 }).expect(400)
  await request(app).put('/api/days/2026-02-30/training-minutes/02054').send({ minutes: 10 }).expect(400)
  await request(app).put('/api/days/2026-11-10/training-minutes/nope').send({ minutes: 10 }).expect(400)
  await request(app).put('/api/profile').send({ validFrom: '2026-11-01', ...person }).expect(200)
  await request(app).post('/api/adaptive-tdee/2026-02-30/formula').set('X-Pumpernickel', '1').expect(400)
  expect((await request(app).get('/api/profile/versions')).body.map((v: { validFrom: string }) => v.validFrom)).toEqual(['2026-11-01'])
})
