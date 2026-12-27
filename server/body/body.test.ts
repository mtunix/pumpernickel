import request from 'supertest'
import { profileDefaults } from './profile.ts'
import { appWithoutLogin, describeDatabases, testApp, testDatabases } from '../testing/test-databases.ts'

async function newApp() {
  return (await testApp()).app
}

const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

describe('profile', () => {
  test('is null until it is filled in', async () => {
    await request(await newApp())
      .get('/api/profile')
      .expect(200, 'null')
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
    const put = (settings: object) =>
      request(app)
        .put('/api/profile')
        .send({ validFrom: '2026-11-01', ...person, ...settings })
        .expect(400)
    expect((await put({ goalMode: 'kcal', fixedKcal: 1600 })).body.error).toBe('The deficit or surplus must be between 0 and 1,500 kcal a day.')
    expect((await put({ ratePct: 2.5 })).body.error).toBe('The pace must be between 0 and 2 % body weight per week.')
    expect((await put({ macroMode: 'ratio', proteinPct: 40, carbsPct: 40, fatPct: 30 })).body.error).toBe('Protein, carbs and fat must add up to 100 %.')
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, goalMode: 'kcal', fixedKcal: 1500 })
      .expect(200)
  })

  test('refuses a birth date after the date the settings apply from (2990 typed for 1990)', async () => {
    const app = await newApp()
    const put = (birthDate: string) =>
      request(app)
        .put('/api/profile')
        .send({ ...person, validFrom: '2026-11-01', birthDate })
    await put('2990-01-01').expect(400, { error: "The birth date can't be after the date the settings apply from." })
    await put('2026-11-02').expect(400)
    await put('2026-11-01').expect(200)
  })

  test('keeps a version per start date, so a past day keeps its settings', async () => {
    const app = await newApp()
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, ratePct: 0.5 })
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-10', ...person, ratePct: 0.75 })

    expect((await request(app).get('/api/profile?date=2026-11-09')).body.ratePct).toBe(0.5)
    expect((await request(app).get('/api/profile?date=2026-11-10')).body.ratePct).toBe(0.75)
    expect((await request(app).get('/api/profile')).body.ratePct).toBe(0.75)
    // Days before the first version use the first one.
    expect((await request(app).get('/api/profile?date=2026-10-01')).body.ratePct).toBe(0.5)
    expect((await request(app).get('/api/profile/versions')).body.map((p: { validFrom: string }) => p.validFrom)).toEqual(['2026-11-01', '2026-11-10'])
  })

  test("without a date: today's settings, not those of a version planned for later", async () => {
    const app = await newApp()
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, goal: 'cut' })
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '9000-01-01', ...person, goal: 'maintain' })
    expect((await request(app).get('/api/profile')).body.goal).toBe('cut')
  })

  test('saving again on the same start date replaces that version', async () => {
    const app = await newApp()
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person })
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, pal: 1.6 })
    const versions = (await request(app).get('/api/profile/versions')).body
    expect(versions).toHaveLength(1)
    expect(versions[0].pal).toBe(1.6)
  })

  test('refuses invalid settings', async () => {
    const app = await newApp()
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, heightCm: 'tall' })
      .expect(400)
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, sex: 'other' })
      .expect(400)
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-11-01', ...person, proteinPct: 50 })
      .expect(400) // not 100 %
    await request(app)
      .put('/api/profile')
      .send({ validFrom: 'today', ...person })
      .expect(400)
    await request(app).put('/api/profile').send({ validFrom: '2026-11-01' }).expect(400)
    await request(app).get('/api/profile').expect(200, 'null')
  })
})

test('refuses a weight that is not a number, or not one a body can weigh', async () => {
  const app = await newApp()
  await request(app).put('/api/weights/2026-11-10').send({ kg: 'heavy' }).expect(400)
  await request(app).put('/api/weights/2026-11-10').send({ kg: 5 }).expect(400)
})

// What the averages and the current weight are: weight.test.ts (worked out in memory, the same on every database).

// The weigh-ins on every database the ORM's tables are tested on (test-databases.ts).
describeDatabases(testDatabases)('$name', (database) => {
  async function newApp() {
    const { orm } = await database.open()
    return appWithoutLogin(orm)
  }

  describe('profile', () => {
    test('versions oldest first; ?date= compared as text, as SQLite did (not a date: after every version)', async () => {
      const app = await newApp()
      await request(app)
        .put('/api/profile')
        .send({ validFrom: '2026-11-10', ...person, pal: 1.6 })
        .expect(200)
      await request(app)
        .put('/api/profile')
        .send({ validFrom: '2026-10-01', ...person, goalWeightKg: 75.5 })
        .expect(200)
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
      await request(app)
        .put('/api/profile')
        .send({ validFrom: '2026-11-01', ...person })
        .expect(200)
      const put = (settings: object) =>
        request(app)
          .put('/api/profile')
          .send({ validFrom: '2026-11-01', ...person, ...settings })
      expect((await put({ sex: 'other', pal: 2 }).expect(400)).body).toEqual({ error: 'The value of "sex" is not allowed.' })
      expect((await put({ goal: null }).expect(400)).body).toEqual({ error: '"goal" is missing.' })
      expect((await put({ proteinPerKg: -1 }).expect(400)).body).toEqual({ error: "Protein and fat per kg can't be less than 0." })
      expect((await put({ fatPerKg: -0.5 }).expect(400)).body).toEqual({ error: "Protein and fat per kg can't be less than 0." })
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
      const { body } = await request(app).get('/api/weights?from=2026-11-10&to=2026-11-11')
      expect(body.weighIns).toEqual([
        { date: '2026-11-10', kg: 80.1 },
        { date: '2026-11-11', kg: 79.9 },
      ])
      expect(body.averages).toEqual([
        { date: '2026-11-10', kg: 80.1 },
        { date: '2026-11-11', kg: 80 },
      ])

      await request(app).delete('/api/weights/2026-11-10').set('X-Pumpernickel', '1').expect(204)
      expect((await request(app).get('/api/weights?from=2026-11-10&to=2026-11-11')).body.weighIns).toEqual([{ date: '2026-11-11', kg: 79.9 }])
    })
  })

  test('a date that is not one deletes nothing and fails nothing, as before', async () => {
    const app = await newApp()
    await request(app).put('/api/weights/2026-11-10').send({ kg: 80 }).expect(200)
    await request(app).delete('/api/weights/today').set('X-Pumpernickel', '1').expect(204) // Postgres would take 'today' for a date
    await request(app)
      .get('/api/weight/2026-11-10')
      .expect(200)
      .expect((res) => expect(res.body.weighIn).toBe(80))
  })
})

test('dates that are not real calendar dates are refused, and so are unbounded ranges', async () => {
  const app = await newApp()
  await request(app)
    .put('/api/profile')
    .send({ validFrom: '2026-02-30', ...person })
    .expect(400)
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
  await request(app)
    .put('/api/profile')
    .send({ validFrom: '2026-11-01', ...person })
    .expect(200)
  await request(app).post('/api/adaptive-tdee/2026-02-30/formula').set('X-Pumpernickel', '1').expect(400)
  expect((await request(app).get('/api/profile/versions')).body.map((v: { validFrom: string }) => v.validFrom)).toEqual(['2026-11-01'])
})
