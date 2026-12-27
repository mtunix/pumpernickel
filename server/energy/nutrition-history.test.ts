import request from 'supertest'
import { estimateEnding, type AdaptiveInput } from './adaptive.ts'
import { createApp } from '../app.ts'
import { send } from '../testing/requests.ts'
import { addDays } from '../../shared/dates.ts'
import { testApp } from '../testing/test-databases.ts'

const person = { validFrom: '2026-09-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
type App = ReturnType<typeof createApp>

/** Weigh-ins from..to, losing 0.05 kg a day from 85 kg on 2026-09-01. */
async function weighIns(app: App, from: string, to: string) {
  for (let date = from, i = 0; date <= to; date = addDays(date, 1), i++) {
    const day = Math.round((Date.parse(date) - Date.parse('2026-09-01')) / 864e5)
    await request(app)
      .put(`/api/weights/${date}`)
      .send({ kg: Math.round((85 - 0.05 * day) * 1000) / 1000 })
  }
}

/** A quick add of kcal (and protein) on each date from..to, marked complete unless said otherwise. */
async function logDays(app: App, from: string, to: string, kcal: number, options: { protein?: number; complete?: boolean } = {}) {
  for (let date = from; date <= to; date = addDays(date, 1)) {
    await request(app)
      .post(`/api/days/${date}/diary`)
      .send({ meal: 'lunch', quick: { name: 'Food', nutrients: { kcal, protein: options.protein ?? 100 } } })
    if (options.complete !== false) await request(app).put(`/api/days/${date}/status`).send({ complete: true })
  }
}

async function setup() {
  const app = (await testApp()).app
  await request(app).put('/api/profile').send(person)
  return app
}

describe('the window of the adaptive TDEE (estimateEnding)', () => {
  // Its thresholds (21 days, 80 % complete, 14 weight averages): energy.test.ts.
  /** One input per date from..to: 2,000 kcal logged and complete, no weight average, unless change says otherwise. */
  function inputs(from: string, to: string, change: (date: string) => Partial<AdaptiveInput> = () => ({})) {
    const list: AdaptiveInput[] = []
    for (let date = from; date <= to; date = addDays(date, 1))
      list.push({ date, intakeKcal: 2000, logged: true, complete: true, weightAvg: null, activityKcal: 0, ...change(date) })
    return list
  }
  const window = inputs('2026-10-20', '2026-11-16') // the 28 days up to 16 Nov

  test('says why there is no estimate yet: nothing logged by its end is no window at all', () => {
    expect(estimateEnding(window, '2026-11-16', null)).toEqual({
      from: null,
      to: '2026-11-16',
      tdee: null,
      reason: 'tooFewDays',
      meanIntake: null,
      kgPerWeek: null,
      meanActivityKcal: null,
      days: 0,
      completeDays: 0,
      weightDays: 0,
      rules: { minDays: 21, minCompleteShare: 0.8, minWeightDays: 14 },
    })
    expect(estimateEnding(window, '2026-11-16', '2026-11-17')).toMatchObject({ from: null, days: 0 }) // first logged after its end
  })

  test('starts with the first logged day, and is at most the 28 days up to its end', () => {
    expect(estimateEnding(window, '2026-11-16', '2026-11-08')).toMatchObject({ from: '2026-11-08', to: '2026-11-16', reason: 'tooFewDays', days: 9 })
    expect(estimateEnding(window, '2026-11-16', '2026-09-01')).toMatchObject({ from: '2026-10-20', days: 28 })
    expect(estimateEnding(inputs('2026-10-01', '2026-11-16'), '2026-11-16', '2026-09-01')).toMatchObject({ from: '2026-10-20', days: 28 })
  })

  test('counts the complete days and the days with a weight average in the window, and says which is too few', () => {
    const incomplete = inputs('2026-10-20', '2026-11-16', (date) => ({ complete: date >= '2026-11-01' }))
    expect(estimateEnding(incomplete, '2026-11-16', '2026-10-20')).toMatchObject({ reason: 'tooFewCompleteDays', days: 28, completeDays: 16 })
    const fewWeights = inputs('2026-10-20', '2026-11-16', (date) => ({ weightAvg: date >= '2026-11-05' ? 80 : null }))
    expect(estimateEnding(fewWeights, '2026-11-16', '2026-10-20')).toMatchObject({ reason: 'tooFewWeights', weightDays: 12 })
    // Days before the window's start are not counted.
    const early = inputs('2026-10-01', '2026-11-16', (date) => ({ weightAvg: date < '2026-10-20' ? 80 : null }))
    expect(estimateEnding(early, '2026-11-16', '2026-10-01')).toMatchObject({ weightDays: 0, days: 28 })
  })
})

describe('adaptive TDEE', () => {
  test('estimates from intake and weight trend, and is accepted as a new profile version', async () => {
    const app = await setup()
    await weighIns(app, '2026-10-05', '2026-11-17')
    await logDays(app, '2026-10-20', '2026-11-16', 2600)
    const { body } = await request(app).get('/api/adaptive-tdee/2026-11-17').expect(200)
    // 2,600 kcal eaten while losing 0.05 kg a day: TDEE = 2,600 + 0.05 × 7,700 = 2,985.
    expect(body.estimate).toMatchObject({ from: '2026-10-20', to: '2026-11-16', tdee: 2985, meanIntake: 2600, kgPerWeek: -0.35, days: 28, completeDays: 28 })
    expect(body.current).toMatchObject({ tdeeMode: 'formula', adaptiveBaseKcal: null })
    expect(body.current.base).toBe(body.current.formulaBase)
    expect(body.differs).toBe(true) // the formula gives about 2,450

    const accepted = (await request(app).post('/api/adaptive-tdee/2026-11-17/accept').set('X-Pumpernickel', '1').expect(200)).body
    expect(accepted).toMatchObject({ current: { tdeeMode: 'adaptive', base: 2985, adaptiveBaseKcal: 2985 }, differs: false })
    expect((await request(app).get('/api/profile/versions')).body.map((v: { validFrom: string }) => v.validFrom)).toEqual(['2026-09-01', '2026-11-17'])
    expect((await request(app).get('/api/energy/2026-11-17')).body).toMatchObject({ tdeeSource: 'adaptive', base: 2985 })
    expect((await request(app).get('/api/energy/2026-11-16')).body).toMatchObject({ tdeeSource: 'formula' }) // the past is unchanged

    const back = (await request(app).post('/api/adaptive-tdee/2026-11-17/formula').set('X-Pumpernickel', '1').expect(200)).body
    expect(back.current).toMatchObject({ tdeeMode: 'formula' })
    expect(back.current.base).toBe(back.current.formulaBase)
  })

  test('takes the usual activity in the estimate off the base, as the day adds its own activity on top', async () => {
    const app = await setup() // activity share 50 %
    await weighIns(app, '2026-10-05', '2026-11-17')
    await logDays(app, '2026-10-20', '2026-11-16', 2600)
    // 60 min of easy cycling (01015, 4.3 MET) every 4th day of the window at about 82 kg: about 270 kcal each.
    for (let date = '2026-10-20'; date <= '2026-11-16'; date = addDays(date, 4))
      await request(app).post(`/api/days/${date}/activities`).send({ code: '01015', minutes: 60 })
    const { body } = await request(app).get('/api/adaptive-tdee/2026-11-17').expect(200)
    const { tdee, meanActivityKcal } = body.estimate
    expect(tdee).toBe(2985) // the activities change the base, not the estimate
    expect(meanActivityKcal).toBeGreaterThan(60) // 7 × 270 / 28 ≈ 68
    expect(meanActivityKcal).toBeLessThan(75)
    expect(body.suggestedBase).toBe(Math.round(tdee - 0.5 * meanActivityKcal))

    const accepted = (await request(app).post('/api/adaptive-tdee/2026-11-17/accept').set('X-Pumpernickel', '1').expect(200)).body
    expect(accepted.current).toMatchObject({ tdeeMode: 'adaptive', adaptiveBaseKcal: 2985, adaptiveActivityKcal: meanActivityKcal, base: body.suggestedBase })
    expect(accepted.differs).toBe(false)
    const day = (await request(app).get('/api/energy/2026-11-17')).body
    expect(day).toMatchObject({ base: body.suggestedBase, usualActivityKcal: Math.round(0.5 * meanActivityKcal) })
  })

  test('suggests the estimate again when its base is far from the one in use', async () => {
    const app = await setup()
    await weighIns(app, '2026-10-05', '2026-11-17')
    await logDays(app, '2026-10-20', '2026-11-16', 2600)
    // Accepted without the usual activity (as before adaptive_activity_kcal), while 50 % of about 250 kcal of easy
    // cycling a day are credited on top.
    await request(app)
      .put('/api/profile')
      .send({ ...person, validFrom: '2026-11-01', tdeeMode: 'adaptive', adaptiveBaseKcal: 2985 })
    for (let date = '2026-10-20'; date <= '2026-11-16'; date = addDays(date, 1))
      await request(app).post(`/api/days/${date}/activities`).send({ code: '01015', minutes: 55 })
    const { body } = await request(app).get('/api/adaptive-tdee/2026-11-17').expect(200)
    expect(body.current.base).toBe(2985)
    expect(body.suggestedBase).toBeLessThan(2985 - 100)
    expect(body.differs).toBe(true)
  })

  test('cannot accept without an estimate or a profile', async () => {
    const app = await setup()
    expect((await request(app).post('/api/adaptive-tdee/2026-11-17/accept').set('X-Pumpernickel', '1').expect(400)).body.error).toBe(
      'There is no estimate yet.',
    )
    const empty = (await testApp()).app
    expect((await request(empty).post('/api/adaptive-tdee/2026-11-17/formula').set('X-Pumpernickel', '1').expect(400)).body.error).toBe(
      'Set up your profile first.',
    )
  })
})

describe('nutrition history', () => {
  async function seeded() {
    const app = await setup()
    await weighIns(app, '2026-10-20', '2026-11-17')
    await request(app)
      .put('/api/profile')
      .send({ ...person, validFrom: '2026-11-04', goal: 'maintain' })
    await request(app)
      .put('/api/profile')
      .send({ ...person, validFrom: '2026-11-11', goal: 'maintain', pal: 1.5 }) // same phase
    await logDays(app, '2026-11-02', '2026-11-06', 2000, { protein: 170 })
    await logDays(app, '2026-11-07', '2026-11-08', 3000, { protein: 90, complete: false })
    await logDays(app, '2026-11-10', '2026-11-14', 2200, { protein: 170 })
    return app
  }

  test('gives each day eaten vs the target of the profile version in force then', async () => {
    const app = await seeded()
    const { body } = await request(app).get('/api/nutrition-history?from=2026-11-02&to=2026-11-17').expect(200)
    expect(body.days).toHaveLength(16)
    const [cutDay, , , maintainDay] = body.days
    expect(cutDay).toMatchObject({ date: '2026-11-02', logged: true, complete: true, eaten: { kcal: 2000, protein: 170 }, proteinHit: true })
    // Cut on 2 Nov: the deficit is taken off; maintain from 4 Nov: target = base.
    expect(cutDay.targets.kcal).toBeLessThan(cutDay.base)
    expect(maintainDay.targets.kcal).toBe(maintainDay.base)
    expect(cutDay.targets).toMatchObject({ protein: expect.any(Number), fibre: 30, salt: 6 })
    expect(body.days[5]).toMatchObject({ date: '2026-11-07', logged: true, complete: false, proteinHit: false })
    expect(body.days[7]).toMatchObject({ date: '2026-11-09', logged: false, complete: false, proteinHit: null, eaten: { kcal: 0 } })
  })

  test('averages the logged days per week', async () => {
    const app = await seeded()
    const { body } = await request(app).get('/api/nutrition-history?from=2026-11-02&to=2026-11-17').expect(200)
    expect(body.weeks.map((w: { start: string }) => w.start)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16'])
    const [first, second, current] = body.weeks
    expect(first).toMatchObject({ days: 7, loggedDays: 7, completeDays: 5, proteinDaysHit: 5, eaten: { kcal: 2286, protein: 147 } })
    expect(second).toMatchObject({ days: 7, loggedDays: 5, completeDays: 5, proteinDaysHit: 5, eaten: { kcal: 2200, protein: 170 } })
    expect(second.targets.kcal).toBeGreaterThan(2000)
    expect(current).toMatchObject({ days: 2, loggedDays: 0, eaten: null, targets: null })
    // The estimate per week (too few days here) next to the formula base.
    expect(first.adaptive).toMatchObject({ to: '2026-11-08', tdee: null, reason: 'tooFewDays', days: 7 })
    expect(current.adaptive).toMatchObject({ to: '2026-11-16' })
    expect(second.formulaBase).toBeGreaterThan(first.formulaBase) // PAL 1.5 from 11 Nov
  })

  test('one day alone: the running week is estimated over all 28 days up to the day before', async () => {
    const app = await setup()
    await logDays(app, '2026-10-01', '2026-11-16', 2000)
    const { body } = await request(app).get('/api/nutrition-history?from=2026-11-17&to=2026-11-17').expect(200)
    expect(body.weeks[0].adaptive).toMatchObject({ from: '2026-10-20', to: '2026-11-16', days: 28, completeDays: 28 })
  })

  test('derives diet phases from the goal changes of the profile versions', async () => {
    const app = await seeded()
    const { body } = await request(app).get('/api/nutrition-history?from=2026-11-02&to=2026-11-17')
    expect(body.phases).toEqual([
      { from: '2026-09-01', to: '2026-11-03', goal: 'cut', goalMode: 'rate', ratePct: 0.5, fixedKcal: 500 },
      { from: '2026-11-04', to: null, goal: 'maintain', goalMode: 'rate', ratePct: 0.5, fixedKcal: 500 },
    ])
  })

  test('checks the range', async () => {
    const app = await setup()
    await request(app).get('/api/nutrition-history?from=2026-11-10&to=2026-11-02').expect(400)
    await request(app).get('/api/nutrition-history?from=2024-01-01&to=2026-11-02').expect(400)
  })
})

test('the weekly check-in sums up last week', async () => {
  const app = (await testApp()).app
  await request(app).put('/api/profile').send(person)
  await weighIns(app, '2026-10-20', '2026-11-17')
  await logDays(app, '2026-11-09', '2026-11-13', 2000, { protein: 170 })
  await logDays(app, '2026-11-14', '2026-11-14', 2500, { protein: 100, complete: false })
  const { body } = await request(app).get('/api/check-in/2026-11-16').expect(200)
  expect(body.week).toMatchObject({ start: '2026-11-09', end: '2026-11-15', loggedDays: 6, completeDays: 5, proteinDaysHit: 5, eaten: { kcal: 2083 } })
  // 7-day average on Sunday vs a week earlier: −0.35 kg; the goal is −0.5 % a week.
  expect(body.weight).toMatchObject({ asOf: '2026-11-15', changeKg: -0.35 })
  expect(body.weight.changePct).toBeCloseTo(-0.43, 2)
  expect(body.goal).toMatchObject({ goal: 'cut', pctPerWeek: -0.5 })
  expect(body.goal.kgPerWeek).toBeCloseTo(-0.41, 2)
  expect(body.adaptive.estimate).toMatchObject({ to: '2026-11-15', reason: 'tooFewDays', days: 7 })
  expect(body.training).toBeNull() // neither sets nor a plan
})

test("the check-in has last week's training", async () => {
  const { app } = await testApp()
  await send(app, 'post', '/api/groups', { name: 'Chest' })
  await send(app, 'post', '/api/exercises', { name: 'Dips', groupIds: [1] })
  await send(app, 'put', '/api/days/2026-11-09/exercises/1', { setsDone: 4 }) // its Monday
  await send(app, 'put', '/api/days/2026-11-15/exercises/1', { setsDone: 3 }) // its Sunday
  for (const date of ['2026-11-08', '2026-11-16']) await send(app, 'put', `/api/days/${date}/exercises/1`, { setsDone: 5 }) // the weeks around it
  const { body } = await send(app, 'get', '/api/check-in/2026-11-16')
  expect(body.training).toMatchObject({ days: { done: 2, planned: 0 }, groups: [{ name: 'Chest', setsDone: 7 }], bests: [], stalled: [] })
})
