import request from 'supertest'
import { energyDay, energyDays } from './day-energy.ts'
import { firstUserEm, testApp, testDatabase } from '../testing/test-databases.ts'

const person = { validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }

test('a range gives the same days as asking for each date alone', async () => {
  const { app, orm } = await testApp()
  const em = await firstUserEm(orm)
  // Before the profile, a new version mid-range, sparse weigh-ins (gap → fallback to the last 7-day average), food.
  await request(app)
    .put('/api/profile')
    .send({ ...person, validFrom: '2026-11-05', goalWeightKg: 76 })
  await request(app)
    .put('/api/profile')
    .send({ ...person, validFrom: '2026-11-12', goal: 'gain', goalMode: 'kcal', fixedKcal: 300 })
  for (const [date, kg] of [
    ['2026-10-20', 82],
    ['2026-10-27', 81.4],
    ['2026-11-03', 80.6],
    ['2026-11-04', 80.2],
    ['2026-11-15', 79.8],
  ] as const)
    await request(app).put(`/api/weights/${date}`).send({ kg })
  await request(app)
    .post('/api/days/2026-11-06/diary')
    .send({ meal: 'lunch', quick: { name: 'Soup', nutrients: { kcal: 420, protein: 18.4 } } })
    .expect(201)

  const range = await energyDays(em, '2026-11-01', '2026-11-20')
  expect(range.map((day) => day.date)[0]).toBe('2026-11-01')
  expect(range).toHaveLength(20)
  const alone = []
  for (const day of range) alone.push(await energyDay(em, day.date))
  expect(range).toEqual(alone)
  expect(range[0]).toMatchObject({ ready: true, profile: { validFrom: '2026-11-05' } }) // before the first version: the first one
  expect(range[5]).toMatchObject({ eaten: { kcal: 420, protein: 18 }, weight: { asOf: '2026-11-06', count: 2 } })
  // The default cut, 0.5 % a week of 80.4 kg (the average of 80.6 and 80.2): 0.402 kg, shown to 2 decimals.
  expect(range[5]).toMatchObject({ pace: { kgPerWeek: -0.4, pctPerWeek: -0.5 }, goalWeight: { goalKg: 76, waterToComeKg: 0 } })
  const { target, left } = range[5] as { target: number; left: number }
  expect(left).toBe(target - 420) // the target minus what was eaten
  expect(range[11]).toMatchObject({ weight: { asOf: '2026-11-04', weighIn: null } }) // empty window: the last average
  expect(range[12]).toMatchObject({ pace: { kgPerWeek: 0.27 }, deficit: -300 })
})

test('not ready: says what is missing and still lists what was eaten', async () => {
  const em = await firstUserEm((await testDatabase()).orm)
  expect(await energyDay(em, '2026-11-10')).toMatchObject({ ready: false, missing: ['profile', 'weight'], eaten: { kcal: 0 } })
  const { app, orm } = await testApp()
  await request(app).put('/api/profile').send(person).expect(200)
  expect(await energyDay(await firstUserEm(orm), '2026-11-10')).toMatchObject({ ready: false, missing: ['weight'] })
})
