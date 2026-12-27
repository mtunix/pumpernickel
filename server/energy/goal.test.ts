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
    expect(goalForecast(profile({ goalWeightKg: 83 }), kg, 0.35, today)!.trend!.date).toBeNull() // reached, gaining again
    // Maintaining never reaches a goal weight and plans no date, above or below.
    for (const goalWeightKg of [79, 85]) {
      expect(goalForecast(profile({ goal: 'maintain', goalWeightKg }), kg, -0.42, today)).toMatchObject({ reached: false, plan: { kgPerWeek: 0, date: null } })
    }
  })

  test('a gain: reached at or above the goal; the rate compounds upwards', () => {
    const gain = (goalWeightKg: number) => goalForecast(profile({ goal: 'gain', ratePct: 0.25, goalWeightKg }), kg, 0.3, today)!
    // 2.82 kg at 0.3 kg a week: 9.4 weeks, 66 days; ln(85 / 82.18) / ln(1.0025) = 13.51 weeks, 94.6 days.
    expect(gain(85)).toMatchObject({ reached: false, trend: { date: '2027-01-22' }, plan: { date: '2027-02-20' } })
    expect(gain(83).reached).toBe(false)
    expect(gain(82.18).reached).toBe(true)
    expect(gain(80).reached).toBe(true)
  })

  test('under a week away; over 5 years away is no date', () => {
    // 0.18 kg at 0.42 kg a week: 3 days; ln(82 / 82.18) / ln(0.995) = 0.44 weeks, 3.1 days.
    expect(goalForecast(profile({ goalWeightKg: 82 }), kg, -0.42, today)).toMatchObject({ trend: { date: '2026-11-20' }, plan: { date: '2026-11-20' } })
    // 3.18 kg in 259.9 weeks (1819 days) and in 260.1 weeks.
    expect(goalForecast(profile(), kg, -3.18 / 259.9, today)!.trend!.date).toBe('2031-11-10')
    expect(goalForecast(profile(), kg, -3.18 / 260.1, today)!.trend!.date).toBeNull()
    // ln(60 / 82.18) / ln(0.999) = 314 weeks; 50 kcal a day is 0.045 kg a week: 488 weeks.
    expect(goalForecast(profile({ goalWeightKg: 60, ratePct: 0.1 }), kg, null, today)!.plan.date).toBeNull()
    expect(goalForecast(profile({ goalWeightKg: 60, goalMode: 'kcal', fixedKcal: 50 }), kg, null, today)!.plan.date).toBeNull()
  })

  test('with creatine water still to come the dates start from the weight once it has settled', () => {
    // 1 kg still to come: from 83.18 kg, 4.18 kg at 0.42 kg a week (70 days), ln(79 / 83.18) / ln(0.995) (72 days).
    expect(goalForecast(profile(), kg, -0.42, today, 1)).toMatchObject({
      toGoKg: -3.18,
      trend: { date: '2027-01-26' },
      plan: { date: '2027-01-28' },
      waterToComeKg: 1,
    })
    // Reached on the scale: no dates, though the settled weight is above the goal.
    expect(goalForecast(profile({ goalWeightKg: 82.5 }), kg, -0.42, today, 1)).toMatchObject({ reached: true, trend: { date: null }, plan: { date: null } })
  })

  test('the water alone would settle past the goal: the dates count from the weight on the scale', () => {
    // A cut at 80.5 kg, 0.8 kg water to go: 0.5 kg at 0.42 kg a week (8 days), ln(80 / 80.5) / ln(0.995) (9 days).
    expect(goalForecast(profile({ goalWeightKg: 80 }), 80.5, -0.42, today, -0.8)).toMatchObject({
      reached: false,
      trend: { date: '2026-11-25' },
      plan: { date: '2026-11-26' },
      waterToComeKg: 0, // the dates allow for none
    })
    // A gain at 81.5 kg, 0.8 kg still to come: 0.5 kg at 0.2 kg a week (17.5 days), ln(82 / 81.5) / ln(1.0025) (17 days).
    const gain = profile({ goal: 'gain', ratePct: 0.25, goalWeightKg: 82 })
    expect(goalForecast(gain, 81.5, 0.2, today, 0.8)).toMatchObject({ trend: { date: '2026-12-05' }, plan: { date: '2026-12-04' } })
    // Away from the goal it is still no date.
    expect(goalForecast(profile({ goalWeightKg: 80 }), 80.5, 0.3, today, -0.8)!.trend!.date).toBeNull()
  })
})

test('the weekly check-in has the forecast as of last Sunday', async () => {
  const app = await setUp({ goalWeightKg: 79 })
  const checkIn = (await request(app).get(`/api/check-in/${today}`)).body
  expect(checkIn.goalWeight).toMatchObject({ goalKg: 79, reached: false })
  expect(checkIn.goalWeight.currentKg).toBeGreaterThan(82.18) // two days earlier
})
