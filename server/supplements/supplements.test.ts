import request from 'supertest'
import { creatineRules, daysUntil, nextSaturation, waterLog } from './creatine.ts'
import { addDays } from '../../shared/dates.ts'
import type { Orm } from '../platform/orm.ts'
import { Supplement, SupplementIntake } from './entities.ts'
import { dueSlotReminders } from './slots.ts'
import { addSupplement, changeSupplement, removeSupplement, supplementAdherence, type SupplementFields } from './supplements.ts'
import { send } from '../testing/requests.ts'
import { appWithoutLogin, describeDatabases, firstUserEm, testApp, testDatabases } from '../testing/test-databases.ts'
import { trainingDates } from '../training/index.ts'

const newApp = async () => (await testApp()).app
const person = { sex: 'male', birthDate: '1990-01-01', heightCm: 180 }
const today = '2026-11-17'
const creatine = { name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 }

describe('creatine model', () => {
  test('loading fills the stores in 5 days, 5 g a day in 17 days, 3 g a day in 4 weeks (Hultman 1996)', () => {
    let s = 0
    for (let day = 0; day < 5; day++) s = nextSaturation(s, 20)
    expect(s).toBeGreaterThan(0.95)
    expect(daysUntil(0, 20, creatineRules.full)).toBe(5)
    expect(daysUntil(0, 5, creatineRules.full)).toBe(17)
    s = 0
    for (let day = 0; day < 28; day++) s = nextSaturation(s, 3)
    expect(s).toBeCloseTo(0.95, 2)
  })

  test('stopping brings them back to baseline in about 5 weeks', () => {
    expect(daysUntil(1, 0, creatineRules.empty)).toBe(36)
    expect(daysUntil(0.5, 0, 0.6)).toBe(0) // already below
  })
})

describe('supplements', () => {
  test('are added, changed and checked', async () => {
    const app = await newApp()
    const created = await request(app).post('/api/supplements').send(creatine).expect(201)
    expect(created.body).toEqual({ id: 1, ...creatine, step: null, slot: 'any', schedule: 'daily', weekdays: null, archived: false, position: 1 })
    await request(app).post('/api/supplements').send({ name: 'Vitamin D3', dose: 1000, unit: 'IU' }).expect(201)
    const list = (await request(app).get(`/api/supplements?date=${today}`)).body
    expect(list.map((s: { name: string }) => s.name)).toEqual(['Creatine', 'Vitamin D3'])
    expect(list[1]).toMatchObject({ waterKg: null, days28: 0, lastTaken: null, logged: 0 })

    const error = async (body: object, status = 400) => (await request(app).post('/api/supplements').send(body).expect(status)).body.error
    expect(await error({ ...creatine })).toBe('There is already a supplement with this name.')
    expect(await error({ name: ' ', dose: 1, unit: 'g' })).toBe('Enter a name.')
    expect(await error({ name: 'X', dose: 0, unit: 'g' })).toMatch(/dose/)
    expect(await error({ name: 'X', dose: 1, unit: 'pinch' })).toMatch(/unit must be one of/)
    expect(await error({ name: 'X', dose: 5, unit: 'mg', waterKg: 1 })).toBe('Creatine is counted in grams: set the unit to g.')
    expect(await error({ name: 'X', dose: 5, unit: 'g', waterKg: 4 })).toMatch(/between 0 and 3 kg/)

    const changed = await request(app).put('/api/supplements/1').send({ dose: 3, waterKg: 1.5 }).expect(200)
    expect(changed.body).toMatchObject({ name: 'Creatine', dose: 3, unit: 'g', waterKg: 1.5 })
    await request(app).put('/api/supplements/1').send({ unit: 'mg' }).expect(400)
    await request(app).put('/api/supplements/2').send({ name: 'Creatine' }).expect(400, { error: 'There is already a supplement with this name.' })
    await request(app).put('/api/supplements/9').send({ dose: 3 }).expect(404)
  })

  test('a name has at most 60 characters', async () => {
    const app = await newApp()
    const add = (length: number) =>
      request(app)
        .post('/api/supplements')
        .send({ name: 'x'.repeat(length), dose: 1, unit: 'g' })
    await add(60).expect(201)
    await add(61).expect(400, { error: 'The name can be at most 60 characters long.' })
  })

  test('creatine in steps: until the whole dose is ticked, the state stays as the day began', async () => {
    const app = await newApp()
    await request(app)
      .post('/api/supplements')
      .send({ ...creatine, step: 2.5 })
      .expect(201)
    const take = (date: string, amount: number) => request(app).put(`/api/supplements/1/intake/${date}`).send({ amount }).expect(200)
    const state = async () => (await request(app).get(`/api/supplements/day/${today}`)).body.creatine[0]
    for (let back = 1; back <= 3; back++) await take(addDays(today, -back), 5)

    const before = await state()
    expect(before).toMatchObject({ dose: 5, daysTo: { full: 14 } })
    await take(today, 2.5)
    expect(await state()).toEqual(before)
    await take(today, 5)
    expect(await state()).toMatchObject({ dose: 5, daysTo: { full: 13 } })
  })

  test('deleting answers { archived: true } when the supplement is archived instead, else 204', async () => {
    const app = await newApp()
    await request(app).post('/api/supplements').send(creatine)
    await request(app).post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg' })
    await request(app).put(`/api/supplements/1/intake/${today}`).send({}).expect(200)
    expect((await request(app).delete('/api/supplements/1').set('X-Pumpernickel', '1').expect(200)).body).toEqual({ archived: true })
    await request(app).delete('/api/supplements/2').set('X-Pumpernickel', '1').expect(204)
    expect((await request(app).get('/api/supplements')).body).toEqual([])
    expect((await request(app).get('/api/supplements?archived=1')).body.map((s: { id: number }) => s.id)).toEqual([1])
  })

  test('are ticked per date with the usual dose or another amount', async () => {
    const app = await newApp()
    await request(app).post('/api/supplements').send(creatine)
    await request(app).post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule' })
    expect((await request(app).put(`/api/supplements/1/intake/${today}`).send({}).expect(200)).body).toEqual({ supplementId: 1, date: today, amount: 5 })
    await request(app).put(`/api/supplements/2/intake/${today}`).send({ amount: 1 }).expect(200)
    await request(app).put(`/api/supplements/2/intake/${today}`).send({ amount: -1 }).expect(400)
    let day = (await request(app).get(`/api/supplements/day/${today}`).expect(200)).body
    expect(day.items.map((i: { name: string; amount: number | null }) => [i.name, i.amount])).toEqual([
      ['Creatine', 5],
      ['Omega-3', 1],
    ])
    expect(day.creatine).toEqual([
      // One 5 g day: 1 − e^(−5/28) = 16 % of full, 0.2 kg of the 1 kg.
      { supplementId: 1, name: 'Creatine', saturationPct: 16, waterKg: 0.2, maxWaterKg: 1, taking: true, dose: 5, daysTo: { full: 16 } },
    ])

    await request(app).delete(`/api/supplements/2/intake/${today}`).set('X-Pumpernickel', '1').expect(204)
    await request(app).put('/api/supplements/1').send({ archived: true })
    day = (await request(app).get(`/api/supplements/day/${today}`)).body
    // Archived but taken that day: still listed there; not on other days.
    expect(day.items.map((i: { name: string; amount: number | null }) => [i.name, i.amount])).toEqual([
      ['Creatine', 5],
      ['Omega-3', null],
    ])
    expect((await request(app).get(`/api/supplements/day/${addDays(today, 1)}`)).body.items.map((i: { name: string }) => i.name)).toEqual(['Omega-3'])
    // Stopped: the stores run down.
    const later = (await request(app).get(`/api/supplements/day/${addDays(today, 5)}`)).body.creatine[0]
    expect(later).toMatchObject({ taking: false, saturationPct: 12, daysTo: { baseline: 11 } }) // as the day began
  })

  test('a period is filled in (or cleared) at once', async () => {
    const app = await newApp()
    await request(app).post('/api/supplements').send(creatine)
    const filled = await request(app).post('/api/supplements/1/period').send({ from: '2026-10-01', to: '2026-10-31' }).expect(200)
    expect(filled.body).toEqual({ supplementId: 1, from: '2026-10-01', to: '2026-10-31', amount: 5, days: 31 })
    await request(app).post('/api/supplements/1/period').send({ from: '2026-10-01', to: '2026-10-05', amount: 20 }).expect(200)
    await request(app).post('/api/supplements/1/period').send({ from: '2026-10-20', to: '2026-10-21', amount: null }).expect(200)
    const intake = (await request(app).get('/api/supplements/1/intake?from=2026-10-01&to=2026-10-31')).body
    expect(intake.days).toHaveLength(29)
    expect(intake.days.slice(4, 6)).toEqual([
      { date: '2026-10-05', amount: 20 },
      { date: '2026-10-06', amount: 5 },
    ])
    // After 5 loading days the stores are 97 % full, 0.97 kg of water.
    expect(intake.water[4]).toEqual({ date: '2026-10-05', saturationPct: 97, waterKg: 0.97 })
    expect((await request(app).get(`/api/supplements?date=2026-10-31`)).body[0]).toMatchObject({ days28: 26, lastTaken: '2026-10-31' })

    const error = async (body: object) => (await request(app).post('/api/supplements/1/period').send(body).expect(400)).body.error
    expect(await error({ from: '2026-10-05', to: '2026-10-01' })).toMatch(/start date/)
    expect(await error({ from: '2025-01-01', to: '2026-10-01' })).toBe('At most 400 days at a time.')
  })
})

describe('adding, changing and removing', () => {
  const fields: SupplementFields = {
    name: 'Creatine',
    dose: 5,
    unit: 'g',
    waterKg: 1,
    archived: false,
    step: null,
    slot: 'any',
    schedule: 'daily',
    weekdays: null,
  }
  const newEm = async () => firstUserEm((await testApp()).orm)

  test('one taken and still active is archived, its days kept; one never taken is deleted', async () => {
    const em = await newEm()
    const creatine = await addSupplement(em, fields)
    const zinc = await addSupplement(em, { ...fields, name: 'Zinc' })
    await em.insert(SupplementIntake, { supplementId: creatine, date: today, amount: 5 })
    expect(await removeSupplement(em, { id: creatine, archived: false })).toBe('archived')
    expect(await removeSupplement(em, { id: zinc, archived: false })).toBe('deleted')
    expect((await em.find(Supplement, {})).map((s) => [s.id, s.archived])).toEqual([[creatine, 1]])
    expect(await em.count(SupplementIntake, { supplementId: creatine })).toBe(1)
  })

  test('one archived is deleted for good, with its days', async () => {
    const em = await newEm()
    const creatine = await addSupplement(em, { ...fields, archived: true })
    await em.insert(SupplementIntake, { supplementId: creatine, date: today, amount: 5 })
    expect(await removeSupplement(em, { id: creatine, archived: true })).toBe('deleted')
    expect(await em.count(Supplement, {})).toBe(0)
    expect(await em.count(SupplementIntake, {})).toBe(0)
  })

  test('a new supplement comes last, also after an archived one; the weekdays are stored as bits', async () => {
    const em = await newEm()
    await addSupplement(em, fields)
    const zinc = await addSupplement(em, { ...fields, name: 'Zinc' })
    await changeSupplement(em, zinc, { ...fields, name: 'Zinc', archived: true })
    await addSupplement(em, { ...fields, name: 'Iron', schedule: 'weekdays', weekdays: [1, 3, 5] })
    const rows = await em.find(Supplement, {}, { orderBy: { position: 'asc' } })
    expect(rows.map((s) => [s.name, s.position, s.archived, s.weekdays])).toEqual([
      ['Creatine', 1, 0, null],
      ['Zinc', 2, 1, null],
      ['Iron', 3, 0, 21], // Monday 1 + Wednesday 4 + Friday 16
    ])
  })
})

describe('creatine water in the weight numbers', () => {
  /** The scale stays at 80 kg for 42 days while 5 g creatine a day fills the stores (from 28 days ago): fat is lost under the water. */
  async function setUp() {
    const app = await newApp()
    await request(app)
      .put('/api/profile')
      .send({ validFrom: '2026-10-01', ...person, goalWeightKg: 78 })
      .expect(200)
    for (let i = 0; i < 42; i++)
      await request(app)
        .put(`/api/weights/${addDays(today, -i)}`)
        .send({ kg: 80 })
    await request(app).post('/api/supplements').send(creatine)
    await request(app)
      .post('/api/supplements/1/period')
      .send({ from: addDays(today, -28), to: today })
      .expect(200)
    return app
  }

  test('the 7-day average stays the scale; without the water is shown next to it', async () => {
    const app = await setUp()
    const weight = (await request(app).get(`/api/weight/${today}`)).body
    expect(weight).toMatchObject({ kg: 80, changeKg: 0 })
    expect(weight.water.kg).toBeCloseTo(0.99, 2) // mean of the 7 mornings, 4 weeks in
    expect(weight.water.withoutKg).toBeCloseTo(80 - weight.water.kg, 10)
    expect(weight.water.changeKg).toBeLessThan(-0.02) // the last of the filling up, 4 weeks in
    const weights = (await request(app).get(`/api/weights?from=${addDays(today, -41)}&to=${today}`)).body
    expect(weights.averages.at(-1).kg).toBe(80)
    expect(weights.withoutWater.at(-1).kg).toBeCloseTo(weight.water.withoutKg, 10)
    expect(weights.withoutWater[0].kg).toBe(80) // before the first dose
  })

  test('the trend (and the goal forecast) is the weight without the water; the dates allow for water still to come', async () => {
    const app = await setUp()
    const energy = (await request(app).get(`/api/energy/${today}`)).body
    expect(energy.weight.kg).toBe(80)
    expect(energy.target).toBe((await request(app).get(`/api/energy/${today}`)).body.target) // targets unchanged (scale weight)
    const goal = energy.goalWeight
    expect(goal.toGoKg).toBe(-2)
    expect(goal.trend.kgPerWeek).toBeLessThan(-0.15) // flat on the scale, falling without the water
    expect(goal.trend.date).not.toBeNull()
    expect(goal.waterToComeKg).toBeGreaterThan(0)
    expect(goal.waterToComeKg).toBeLessThan(0.1)
  })

  test('without creatine nothing changes', async () => {
    const app = await newApp()
    for (let i = 0; i < 10; i++)
      await request(app)
        .put(`/api/weights/${addDays(today, -i)}`)
        .send({ kg: 80 })
    await request(app).post('/api/supplements').send({ name: 'Magnesium', dose: 300, unit: 'mg' })
    await request(app).put(`/api/supplements/1/intake/${today}`).send({})
    expect((await request(app).get(`/api/weight/${today}`)).body.water).toBeNull()
    expect((await request(app).get(`/api/weights?from=${addDays(today, -9)}&to=${today}`)).body.withoutWater).toBeUndefined()
  })
})

describe('times of day', () => {
  test('a supplement has a time of day (any time unless set); the day lists them in the order of the day, the meals named as renamed', async () => {
    const app = await newApp()
    const post = async (body: object) => (await request(app).post('/api/supplements').send(body).expect(201)).body
    expect((await post({ name: 'Creatine', dose: 5, unit: 'g' })).slot).toBe('any')
    await post({ name: 'Magnesium', dose: 300, unit: 'mg', slot: 'bed' })
    await post({ name: 'Omega-3', dose: 1, unit: 'capsule', slot: 'lunch' })
    await post({ name: 'Zinc', dose: 10, unit: 'mg', slot: 'waking' })
    await post({ name: 'Vitamin D3', dose: 1000, unit: 'IU', slot: 'lunch' })
    expect((await request(app).post('/api/supplements').send({ name: 'Iron', dose: 14, unit: 'mg', slot: 'noon' }).expect(400)).body.error).toBe(
      'The time must be one of waking, breakfast, lunch, dinner, bed, any.',
    )
    expect((await request(app).put('/api/supplements/1').send({ slot: 'breakfast' }).expect(200)).body.slot).toBe('breakfast')
    await request(app)
      .put('/api/meals')
      .send([{ key: 'lunch', name: 'Mittag' }])
      .expect(200)

    const slots = [
      { key: 'waking', name: 'On waking', remindBy: null },
      { key: 'breakfast', name: 'Breakfast', remindBy: null },
      { key: 'lunch', name: 'Mittag', remindBy: null },
      { key: 'dinner', name: 'Dinner', remindBy: null },
      { key: 'bed', name: 'Before bed', remindBy: null },
      { key: 'any', name: 'Any time', remindBy: null },
    ]
    expect((await request(app).get('/api/supplements/slots').expect(200)).body).toEqual(slots)
    const day = (await request(app).get(`/api/supplements/day/${today}`)).body
    expect(day.slots).toEqual(slots.map((slot) => ({ ...slot, loggedAt: null })))
    expect(day.items.map((s: { name: string }) => s.name)).toEqual(['Zinc', 'Creatine', 'Omega-3', 'Vitamin D3', 'Magnesium'])
  })
})

describe('reminder times', () => {
  test('each time of day has a Remind by, none unless set; what is refused', async () => {
    const app = await newApp()
    expect((await request(app).get('/api/supplements/slots')).body.map((s: { remindBy: string | null }) => s.remindBy)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
    ])
    const saved = (await request(app).put('/api/supplements/slots/lunch').send({ remindBy: '14:00' }).expect(200)).body
    expect(saved[2]).toEqual({ key: 'lunch', name: 'Lunch', remindBy: '14:00' })
    expect((await request(app).put('/api/supplements/slots/lunch').send({ remindBy: '2pm' }).expect(400)).body.error).toBe('Times are HH:MM, e.g. 14:00.')
    await request(app).put('/api/supplements/slots/noon').send({ remindBy: '12:00' }).expect(404)
    expect((await request(app).put('/api/supplements/slots/lunch').send({ remindBy: null }).expect(200)).body[2].remindBy).toBeNull()
  })
})

describe('how often', () => {
  test('every day unless set; as needed, training days or chosen weekdays; what is refused', async () => {
    const app = await newApp()
    const post = (body: object) => request(app).post('/api/supplements').send(body)
    expect((await post({ name: 'Omega-3', dose: 1, unit: 'capsule' }).expect(201)).body).toMatchObject({ schedule: 'daily', weekdays: null })
    expect((await post({ name: 'Iron', dose: 14, unit: 'mg', schedule: 'weekdays', weekdays: [5, 1, 3] }).expect(201)).body).toMatchObject({
      schedule: 'weekdays',
      weekdays: [1, 3, 5],
    })
    expect((await post({ name: 'X', dose: 1, unit: 'g', schedule: 'sometimes' }).expect(400)).body.error).toBe(
      'How often must be one of daily, optional, training, weekdays.',
    )
    for (const weekdays of [[], [0], [8], [1.5], 'Mon', undefined])
      expect((await post({ name: 'X', dose: 1, unit: 'g', schedule: 'weekdays', weekdays }).expect(400)).body.error).toBe(
        'Pick at least one weekday (1 = Monday … 7 = Sunday).',
      )
    // Weekdays belong to "on weekdays" only: another schedule drops them.
    expect((await request(app).put('/api/supplements/2').send({ schedule: 'optional' }).expect(200)).body).toMatchObject({
      schedule: 'optional',
      weekdays: null,
    })
  })

  test('due by the plan and the sets logged: in the day, the 28 days, the check-in and the dots', async () => {
    const app = await newApp()
    await request(app).post('/api/exercises').send({ name: 'Squat', groupIds: [] }).expect(201)
    await request(app).post('/api/exercises').send({ name: 'Stretching', groupIds: [] }).expect(201)
    await request(app).put('/api/plans/1').send({ startsOn: '2026-11-02' }).expect(200)
    const entry = { sets: '3', reps: '5', notes: '' }
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 1, exerciseId: 1 })
      .expect(201) // Mondays
    await request(app)
      .post('/api/plan')
      .send({ ...entry, weekday: 2, exerciseId: 2, optional: true })
      .expect(201) // optional: no training day
    await request(app).put('/api/days/2026-11-13/exercises/1').send({ setsDone: 2 }).expect(204) // an extra session on Friday 13
    const post = async (body: object) => (await request(app).post('/api/supplements').send(body).expect(201)).body.id
    const creatine = await post({ name: 'Creatine', dose: 5, unit: 'g', schedule: 'training' })
    const magnesium = await post({ name: 'Magnesium', dose: 300, unit: 'mg', schedule: 'optional' })
    await post({ name: 'Zinc', dose: 10, unit: 'mg', schedule: 'weekdays', weekdays: [6, 7] })
    await post({ name: 'Omega-3', dose: 1, unit: 'capsule' })

    const due = async (date: string) =>
      Object.fromEntries((await request(app).get(`/api/supplements/day/${date}`)).body.items.map((s: { name: string; due: boolean }) => [s.name, s.due]))
    expect(await due('2026-11-09')).toEqual({ Creatine: true, Magnesium: false, Zinc: false, 'Omega-3': true }) // Monday
    expect(await due('2026-11-10')).toEqual({ Creatine: false, Magnesium: false, Zinc: false, 'Omega-3': true }) // only optional planned
    expect(await due('2026-11-13')).toEqual({ Creatine: true, Magnesium: false, Zinc: false, 'Omega-3': true }) // sets logged
    expect(await due('2026-11-15')).toEqual({ Creatine: false, Magnesium: false, Zinc: true, 'Omega-3': true }) // Sunday

    // Week 9–15 Nov: training on Monday and Friday.
    expect((await request(app).get('/api/check-in/2026-11-17')).body.supplements[0]).toMatchObject({ name: 'Creatine', due: 2 })
    // 28 days to 15 Nov (19 Oct–15 Nov): the four Mondays (the first plan also applies before it starts) and Friday 13.
    expect((await request(app).get('/api/supplements?date=2026-11-15')).body[0]).toMatchObject({ name: 'Creatine', due28: 5 })
    const dots = (await request(app).get(`/api/supplements/${creatine}/intake?from=2026-11-09&to=2026-11-15`)).body
    expect(dots.notDue).toEqual(['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-14', '2026-11-15'])
    expect((await request(app).get(`/api/supplements/${magnesium}/intake?from=2026-11-14&to=2026-11-15`)).body.notDue).toEqual(['2026-11-14', '2026-11-15'])
  })
})

describe('doses in steps', () => {
  test('a step is checked, the same as the dose means none', async () => {
    const app = await newApp()
    const omega = await request(app).post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1 }).expect(201)
    expect(omega.body).toMatchObject({ step: 1 })
    expect((await request(app).put('/api/supplements/1').send({ step: 2 })).body.step).toBeNull()
    expect((await request(app).put('/api/supplements/1').send({ step: 3 }).expect(400)).body.error).toBe('The amount per tap can be at most the dose.')
    expect((await request(app).put('/api/supplements/1').send({ step: 1 })).body).toMatchObject({ step: 1 })
  })

  test('a dose reached but for a rounding error is not reminded of', async () => {
    const { app, orm } = await testApp()
    await send(app, 'post', '/api/supplements', { name: 'Iodine', dose: 0.8, unit: 'mg', slot: 'lunch' })
    await send(app, 'put', '/api/supplements/slots/lunch', { remindBy: '14:00' })
    const open = async (amount: number) => {
      await send(app, 'put', `/api/supplements/1/intake/${today}`, { amount })
      const slots = await dueSlotReminders(await firstUserEm(orm), today, '14:00', new Date(`${today}T13:00:00Z`), trainingDates)
      return slots.flatMap((slot) => slot.supplements.map((s) => s.name))
    }
    expect(await open(0.7)).toEqual(['Iodine'])
    expect(await open(0.7 + 0.1)).toEqual([]) // 0.7999999999999999
  })

  test('the check-in counts last week per supplement', async () => {
    const app = await newApp()
    await request(app).post('/api/supplements').send({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1 })
    await request(app).post('/api/supplements').send({ name: 'Zinc', dose: 10, unit: 'mg' })
    await request(app).post('/api/supplements/1/period').send({ from: '2026-11-09', to: '2026-11-13' }) // Mon–Fri full
    await request(app).put('/api/supplements/1/intake/2026-11-14').send({ amount: 1 }) // Sat half
    await request(app).put('/api/supplements/1/intake/2026-11-16').send({}) // this week: not counted
    const checkIn = (await request(app).get('/api/check-in/2026-11-17')).body
    expect(checkIn.supplements).toEqual([
      { id: 1, name: 'Omega-3', dose: 2, unit: 'capsule', full: 5, partial: 1, due: 7 },
      { id: 2, name: 'Zinc', dose: 10, unit: 'mg', full: 0, partial: 0, due: 7 },
    ])
  })

  test('the check-in leaves out an archived supplement unless it was taken on a day it was due', async () => {
    const { app, orm } = await testApp()
    const weekend = { dose: 10, unit: 'mg', schedule: 'weekdays', weekdays: [6, 7], archived: true }
    await request(app)
      .post('/api/supplements')
      .send({ name: 'Zinc', ...weekend })
      .expect(201)
    await request(app)
      .post('/api/supplements')
      .send({ name: 'Iron', ...weekend })
      .expect(201)
    await request(app).put('/api/supplements/1/intake/2026-11-10').send({}).expect(200) // Tuesday: not due
    await request(app).put('/api/supplements/2/intake/2026-11-14').send({}).expect(200) // Saturday
    expect(await supplementAdherence(await firstUserEm(orm), '2026-11-09', '2026-11-15', trainingDates)).toEqual([
      { id: 2, name: 'Iron', dose: 10, unit: 'mg', full: 1, partial: 0, due: 2 },
    ])
  })
})

/** Supplements with intakes of every kind, through the routes; then what the routes and the reminders read back. */
async function supplementAnswers(opened: { orm: Orm }) {
  const app = appWithoutLogin(opened.orm)
  const post = async (body: object) => (await request(app).post('/api/supplements').send(body).expect(201)).body.id as number
  const creatineId = await post({ name: 'Creatine', dose: 5, unit: 'g', waterKg: 1 })
  const omega = await post({ name: 'Omega-3', dose: 2, unit: 'capsule', step: 1, slot: 'dinner' })
  const vitaminD = await post({ name: 'Vitamin D', dose: 1000, unit: 'IU', slot: 'waking' })
  await request(app).put('/api/supplements/slots/dinner').send({ remindBy: '20:00' }).expect(200)
  await request(app).put('/api/supplements/slots/waking').send({ remindBy: '08:00' }).expect(200)
  const zinc = await post({ name: 'Zinc', dose: 10, unit: 'mg' })
  for (let date = '2026-11-01'; date <= '2026-11-17'; date = addDays(date, 1)) {
    await send(app, 'put', `/api/supplements/${creatineId}/intake/${date}`, { amount: date < '2026-11-06' ? 20 : 5 })
    if (date.endsWith('2') || date.endsWith('7')) await send(app, 'put', `/api/supplements/${omega}/intake/${date}`, { amount: 1 })
    else if (date < '2026-11-15') await send(app, 'put', `/api/supplements/${omega}/intake/${date}`, {})
  }
  await request(app).post(`/api/supplements/${vitaminD}/period`).send({ from: '2026-10-20', to: '2026-11-16' }).expect(200)
  await request(app).post(`/api/supplements/${vitaminD}/period`).send({ from: '2026-11-01', to: '2026-11-03', amount: null }).expect(200)
  await request(app).delete(`/api/supplements/${creatineId}/intake/2026-11-10`).set('X-Pumpernickel', '1').expect(204)
  await request(app).put(`/api/supplements/${zinc}/intake/2026-11-05`).send({ amount: 5 }).expect(200)
  await request(app).delete(`/api/supplements/${zinc}`).set('X-Pumpernickel', '1').expect(200, { archived: true }) // taken once: archived
  await request(app).put(`/api/supplements/${omega}`).send({ name: 'Omega-3 EPA' }).expect(200)
  const texts = []
  for (const [method, path, body, status] of [
    ['post', '/api/supplements', { name: 'Vitamin D', dose: 1, unit: 'IU' }, 400], // the name is taken
    ['put', `/api/supplements/${omega}`, { name: 'Creatine' }, 400],
    ['get', '/api/supplements?date=2026-11-17'],
    ['get', '/api/supplements?date=2026-11-03'],
    ['get', '/api/supplements?archived=1&date=2026-11-17'],
    ['get', '/api/supplements/day/2026-11-05'],
    ['get', '/api/supplements/day/2026-11-17'],
    ['get', `/api/supplements/${creatineId}/intake?from=2026-10-25&to=2026-11-20`],
    ['get', `/api/supplements/${vitaminD}/intake?from=2026-10-25&to=2026-11-20`],
    ['get', '/api/supplements/abc/intake', undefined, 404],
    ['get', '/api/supplements/99999999999/intake', undefined, 404],
    ['delete', '/api/supplements/abc/intake/2026-11-01'], // (no such row: nothing to delete)
    ['delete', `/api/supplements/${creatineId}/intake/someday`],
  ] as const) {
    const answer = await send(app, method, path, body, { status })
    texts.push(`${method} ${path} ${answer.status} ${answer.text}`)
  }
  const em = await firstUserEm(opened.orm)
  texts.push(JSON.stringify(await supplementAdherence(em, '2026-11-09', '2026-11-15', trainingDates)))
  texts.push(JSON.stringify(await dueSlotReminders(em, '2026-11-17', '21:00', new Date('2026-11-17T20:00:00Z'), trainingDates)))
  texts.push(JSON.stringify((await waterLog(em)).states('2026-11-17')))
  return texts
}

describeDatabases(testDatabases.slice(1))('on $name', (database) => {
  test('the supplement routes answer byte for byte as on SQLite in memory', async () => {
    const reference = await supplementAnswers(await testDatabases[0].open())
    expect(await supplementAnswers(await database.open())).toEqual(reference)
  }, 60_000) // ~3 s alone on PGlite, more under the whole suite's load
})
