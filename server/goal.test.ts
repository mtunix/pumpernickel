import request from 'supertest'
import { createApp } from './app.ts'
import { addDays } from './dates.ts'
import { openDatabase } from './db.ts'

const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
const today = '2026-11-17'

/** An app with a cut at 0.5 %/week and daily weigh-ins over the last `days` days (28 + the 7-day lead-in), falling 0.06 kg a day to 82 kg. */
async function setUp(settings: Record<string, unknown>, days = 34) {
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/profile').send({ validFrom: '2026-10-01', ...person, ...settings }).expect(200)
  for (let i = 0; i < days; i++)
    await request(app).put(`/api/weights/${addDays(today, -i)}`).send({ kg: Math.round((82 + 0.06 * i) * 100) / 100 }).expect(200)
  return app
}

const goalOf = async (app: ReturnType<typeof createApp>, date = today) => (await request(app).get(`/api/energy/${date}`)).body.goalWeight

test('without a goal weight there is no forecast', async () => {
  expect(await goalOf(await setUp({}))).toBeNull()
})

test('the goal weight is optional and checked', async () => {
  const app = await setUp({})
  const res = await request(app).put('/api/profile').send({ validFrom: today, ...person, goalWeightKg: 10 }).expect(400)
  expect(res.body.error).toMatch(/goal weight/)
  await request(app).put('/api/profile').send({ validFrom: today, ...person, goalWeightKg: 'x' }).expect(400)
  const saved = await request(app).put('/api/profile').send({ validFrom: today, ...person, goalWeightKg: 79 }).expect(200)
  expect(saved.body.goalWeightKg).toBe(79)
})

test('forecasts the goal at the weight trend and at the planned pace', async () => {
  const goal = await goalOf(await setUp({ goalWeightKg: 79 }))
  // 7-day average today: 82 + 0.06 × 3 = 82.18; the averages fall 0.06 kg a day = 0.42 kg a week.
  expect(goal).toMatchObject({ goalKg: 79, currentKg: 82.18, toGoKg: -3.18, reached: false })
  expect(goal.trend).toEqual({ kgPerWeek: -0.42, date: addDays(today, Math.round((3.18 / 0.42) * 7)) })
  // 0.5 % of 82.18 kg a week, shrinking with the weight: ln(79 / 82.18) / ln(0.995) = 7.88 weeks.
  expect(goal.plan.kgPerWeek).toBe(-0.41)
  expect(goal.plan.date).toBe(addDays(today, Math.round((Math.log(79 / 82.18) / Math.log(0.995)) * 7)))
})

test('a fixed kcal deficit loses the same kg every week', async () => {
  const goal = await goalOf(await setUp({ goalWeightKg: 79, goalMode: 'kcal', fixedKcal: 550 }))
  expect(goal.plan).toEqual({ kgPerWeek: -0.5, date: addDays(today, Math.round((3.18 / 0.5) * 7)) })
})

test('the trend needs 14 days of 7-day averages', async () => {
  const goal = await goalOf(await setUp({ goalWeightKg: 79 }, 8))
  expect(goal.trend).toBeNull()
  expect(goal.plan.date).not.toBeNull()
})

test('no date when the pace leads away from the goal or the goal is reached', async () => {
  // Gaining towards a lower goal weight, and maintaining.
  expect((await goalOf(await setUp({ goalWeightKg: 79, goal: 'gain' }))).plan.date).toBeNull()
  expect((await goalOf(await setUp({ goalWeightKg: 79, goal: 'maintain' }))).plan).toEqual({ kgPerWeek: 0, date: null })
  // The weight rises over time here (oldest first), so a trend upwards never reaches a lower goal.
  const app = createApp(openDatabase(':memory:'))
  await request(app).put('/api/profile').send({ validFrom: '2026-10-01', ...person, goalWeightKg: 79 })
  for (let i = 0; i < 20; i++) await request(app).put(`/api/weights/${addDays(today, -i)}`).send({ kg: 82 - 0.05 * i })
  expect((await goalOf(app)).trend).toMatchObject({ date: null })

  const reached = await goalOf(await setUp({ goalWeightKg: 83 }))
  expect(reached).toMatchObject({ reached: true, trend: { date: null }, plan: { date: null } })
})

test('the weekly check-in has the forecast as of last Sunday', async () => {
  const app = await setUp({ goalWeightKg: 79 })
  const checkIn = (await request(app).get(`/api/check-in/${today}`)).body
  expect(checkIn.goalWeight).toMatchObject({ goalKg: 79, reached: false })
  expect(checkIn.goalWeight.currentKg).toBeGreaterThan(82.18) // two days earlier
})
