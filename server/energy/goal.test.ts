import request from 'supertest'
import { createApp } from '../app.ts'
import { profileDefaults, type Profile } from '../body/profile.ts'
import { addDays } from '../../shared/dates.ts'
import { goalForecast } from './goal.ts'
import { testApp } from '../testing/test-databases.ts'

const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
const today = '2026-11-17'

/** An app with a cut at 0.5 %/week and daily weigh-ins over the last `days` days (28 + the 7-day lead-in), falling 0.06 kg a day to 82 kg. */
async function setUp(settings: Record<string, unknown>, days = 34) {
  const app = (await testApp()).app
  await request(app)
    .put('/api/profile')
    .send({ validFrom: '2026-10-01', ...person, ...settings })
    .expect(200)
  for (let i = 0; i < days; i++)
    await request(app)
      .put(`/api/weights/${addDays(today, -i)}`)
      .send({ kg: Math.round((82 + 0.06 * i) * 100) / 100 })
      .expect(200)
  return app
}

const goalOf = async (app: ReturnType<typeof createApp>, date = today) => (await request(app).get(`/api/energy/${date}`)).body.goalWeight

test('without a goal weight there is no forecast', async () => {
  expect(await goalOf(await setUp({}))).toBeNull()
})

test('the goal weight is optional and checked', async () => {
  const app = await setUp({})
  const res = await request(app)
    .put('/api/profile')
    .send({ validFrom: today, ...person, goalWeightKg: 10 })
    .expect(400)
  expect(res.body.error).toMatch(/goal weight/)
  await request(app)
    .put('/api/profile')
    .send({ validFrom: today, ...person, goalWeightKg: 'x' })
    .expect(400)
  const saved = await request(app)
    .put('/api/profile')
    .send({ validFrom: today, ...person, goalWeightKg: 79 })
    .expect(200)
  expect(saved.body.goalWeightKg).toBe(79)
})

describe('the forecast (goalForecast)', () => {
  /** A cut at 0.5 %/week to 79 kg; 7-day average today 82.18 kg. */
  const profile = (settings: Partial<Profile> = {}) => ({ validFrom: '2026-10-01', ...person, ...profileDefaults, goalWeightKg: 79, ...settings }) as Profile
  const kg = 82.18

  test('at the weight trend and at the planned pace', () => {
    const goal = goalForecast(profile(), kg, -0.42, today)
    expect(goal).toMatchObject({ goalKg: 79, currentKg: 82.18, toGoKg: -3.18, reached: false })
    // 3.18 kg at 0.42 kg a week: 7.57 weeks, 53 days.
    expect(goal!.trend).toEqual({ kgPerWeek: -0.42, date: '2027-01-09' })
    // 0.5 % of 82.18 kg a week, shrinking with the weight: ln(79 / 82.18) / ln(0.995) = 7.87 weeks, 55 days.
    expect(goal!.plan).toEqual({ kgPerWeek: -0.41, date: '2027-01-11' })
  })

  test('a fixed kcal deficit loses the same kg every week', () => {
    // 550 kcal × 7 / 7,700 = 0.5 kg a week: 3.18 kg in 6.36 weeks, 45 days.
    expect(goalForecast(profile({ goalMode: 'kcal', fixedKcal: 550 }), kg, -0.42, today)!.plan).toEqual({ kgPerWeek: -0.5, date: '2027-01-01' })
  })

  test('without a trend (too few weigh-ins: body/weight.test.ts) the planned pace still gives a date', () => {
    const goal = goalForecast(profile(), kg, null, today)!
    expect(goal.trend).toBeNull()
    expect(goal.plan.date).toBe('2027-01-11')
  })

  test('no date when the pace leads away from the goal or the goal is reached', () => {
    // Gaining towards a lower goal weight, and maintaining.
    expect(goalForecast(profile({ goal: 'gain' }), kg, -0.42, today)!.plan.date).toBeNull()
    expect(goalForecast(profile({ goal: 'maintain' }), kg, -0.42, today)!.plan).toEqual({ kgPerWeek: 0, date: null })
    // A trend upwards never reaches a lower goal.
    expect(goalForecast(profile(), kg, 0.35, today)!.trend).toEqual({ kgPerWeek: 0.35, date: null })
    // Reached: at or below the goal of a cut.
    expect(goalForecast(profile({ goalWeightKg: 83 }), kg, -0.42, today)).toMatchObject({ reached: true, trend: { date: null }, plan: { date: null } })
    expect(goalForecast(profile({ goalWeightKg: 82.18 }), kg, -0.42, today)).toMatchObject({ reached: true, toGoKg: 0 })
  })
})

test('the weekly check-in has the forecast as of last Sunday', async () => {
  const app = await setUp({ goalWeightKg: 79 })
  const checkIn = (await request(app).get(`/api/check-in/${today}`)).body
  expect(checkIn.goalWeight).toMatchObject({ goalKg: 79, reached: false })
  expect(checkIn.goalWeight.currentKg).toBeGreaterThan(82.18) // two days earlier
})
