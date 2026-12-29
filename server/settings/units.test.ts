// Units: the conversions both ways, typed values that show as typed again after being stored metric, the − / + step of a
// load, the setting (GET/PUT /api/settings) and the server's messages in the units shown.
import request from 'supertest'
import { testApp } from '../testing/test-databases.ts'
import {
  amountUnits,
  cmToShown,
  feetAndInches,
  feetAndInchesToCm,
  formatAmount,
  formatHeight,
  formatLength,
  formatNumber,
  formatWeight,
  formatWeightPerWeek,
  gPerOz,
  heavierKg,
  lighterKg,
  heightLimits,
  kgToShown,
  lengthLimits,
  loadShown,
  loadStep,
  perKgToShown,
  shownToCm,
  shownToKg,
  shownToPerKg,
  weightLimits,
} from '../../shared/units.ts'

describe('conversions', () => {
  test('both ways, exact', () => {
    expect(shownToKg(1, 'imperial')).toBe(0.45359237)
    expect(kgToShown(0.45359237, 'imperial')).toBe(1)
    expect(shownToKg(80, 'metric')).toBe(80)
    expect(shownToCm(1, 'imperial')).toBe(2.54)
    expect(cmToShown(81, 'metric')).toBe(81)
    expect(feetAndInchesToCm(5, 11)).toBeCloseTo(180.34, 10)
    expect(perKgToShown(2, 'imperial')).toBeCloseTo(0.907, 3) // protein 2 g/kg ≈ 0.91 g/lb
    expect(shownToPerKg(perKgToShown(2, 'imperial'), 'imperial')).toBeCloseTo(2, 12)
  })

  test('a typed value shows as typed again once stored metric', () => {
    const kg = shownToKg(185, 'imperial')
    expect(kg).toBeCloseTo(83.91458845, 8) // not rounded to 83.9
    expect(formatWeight(kg, 'imperial')).toBe('185 lb')
    expect(formatWeight(kg, 'imperial', { fixed: true })).toBe('185.0 lb')
    expect(loadShown(kg, 'imperial')).toBe(185)

    const cm = feetAndInchesToCm(5, 11)
    expect(feetAndInches(cm)).toEqual({ feet: 5, inches: 11 })
    expect(formatHeight(cm, 'imperial')).toBe('5′ 11″')

    expect(formatLength(shownToCm(32.5, 'imperial'), 'imperial')).toBe('32.5 in')

    const [, oz] = amountUnits('g', 'imperial')
    const grams = 3 * oz.per
    expect(grams).toBeCloseTo(85.0486, 4)
    expect(formatAmount(grams, oz)).toBe('3 oz')
    expect(formatAmount(Math.round(grams * 100) / 100, oz)).toBe('3 oz') // as the API sends it, to 0.01 g
  })

  test('heights: whole inches when shown, carried into feet', () => {
    expect(formatHeight(175, 'imperial')).toBe('5′ 9″')
    expect(formatHeight(175, 'metric')).toBe('175 cm')
    expect(feetAndInches(182.8)).toEqual({ feet: 6, inches: 0 }) // 71.97 in
    expect(feetAndInches(181.5)).toEqual({ feet: 5, inches: 11.5 })
  })

  test('numbers with their unit', () => {
    expect(formatWeight(80.25, 'metric', { fixed: true })).toBe('80.3 kg')
    expect(formatWeight(-0.42, 'metric', { digits: 2, signed: true })).toBe('−0.42 kg')
    expect(formatWeight(0, 'metric', { fixed: true, signed: true })).toBe('±0.0 kg')
    expect(formatWeightPerWeek(-0.42, 'metric')).toBe('−0.42 kg/week')
    expect(formatWeightPerWeek(-0.5, 'imperial')).toBe('−1.10 lb/week')
    expect(formatNumber(22.5, { digits: 2 })).toBe('22.5')
    expect(amountUnits('ml', 'imperial').map((u) => u.label)).toEqual(['ml', 'fl oz'])
    expect(amountUnits('g', 'metric').map((u) => u.label)).toEqual(['g'])
    expect(gPerOz).toBe(28.349523125)
  })
})

test('the step of a load: 1 kg below 10 kg, else 2.5; 1 lb below 20 lb, else 5', () => {
  expect([0, 9.5, 10, 40].map((kg) => loadStep(kg, 'metric'))).toEqual([1, 1, 2.5, 2.5])
  expect([0, 19, 20, 185, -25].map((lb) => loadStep(lb, 'imperial'))).toEqual([1, 1, 5, 5, 5])
  expect(heavierKg(40, 'metric')).toBe(42.5)
  expect(heavierKg(8, 'metric')).toBe(9)
  expect(kgToShown(heavierKg(shownToKg(185, 'imperial'), 'imperial'), 'imperial')).toBeCloseTo(190, 10)
  expect(kgToShown(heavierKg(shownToKg(15, 'imperial'), 'imperial'), 'imperial')).toBeCloseTo(16, 10)
  // a lighter week: 90 % in whole steps down, one at least; none that takes off more than a quarter, nor of help
  expect([100, 41, 40, 12.5, 10, 5].map((kg) => lighterKg(kg, 'metric'))).toEqual([90, 36, 35, 10, 9, 4])
  expect(kgToShown(lighterKg(shownToKg(185, 'imperial'), 'imperial')!, 'imperial')).toBeCloseTo(165, 10)
  expect([4, 3, 1, 0, -20].map((kg) => lighterKg(kg, 'metric'))).toEqual([3, null, null, null, null])
  // … of kg added to 80 kg of body weight, 90 % of both; 0: without any added
  expect([60, 20, 12.5, 7, -20].map((kg) => lighterKg(kg, 'metric', 80))).toEqual([45, 10, 3.5, 0, -25])
  expect([5, 4, 2.5].map((kg) => lighterKg(kg, 'metric', 80))).toEqual([0, null, null]) // without it 5 % less, or not
  expect(lighterKg(0, 'metric', 80)).toBeNull()
  expect(kgToShown(lighterKg(shownToKg(45, 'imperial'), 'imperial', shownToKg(175, 'imperial'))!, 'imperial')).toBeCloseTo(25, 10)
})

test('limits in messages are rounded inwards, so the limit shown is allowed', () => {
  expect(weightLimits(20, 400, 'metric')).toBe('20 and 400 kg')
  expect(weightLimits(20, 400, 'imperial')).toBe('44.1 and 881.8 lb')
  expect(lengthLimits(30, 250, 'imperial')).toBe('11.9–98.4')
  expect(heightLimits(100, 250, 'imperial')).toBe('3′ 3.4″ and 8′ 2.4″')
})

/** GET/PUT /api/settings's answer with these units (the rest as on a new install). */
const settings = (units: string) => ({
  units,
  language: 'auto',
  theme: 'pumpernickel',
  restTimer: 'silent',
  secondarySets: 'full',
  equipment: null,
  waistEvery: 7,
})

describe('the setting', () => {
  test('metric until changed; only metric or imperial', async () => {
    const app = (await testApp()).app
    await request(app).get('/api/settings').expect(200, settings('metric'))
    await request(app).put('/api/settings').send({ units: 'stone' }).expect(400)
    await request(app).put('/api/settings').send({ units: 'imperial' }).expect(200, settings('imperial'))
    await request(app).get('/api/settings').expect(200, settings('imperial'))
    await request(app).put('/api/settings').send({}).expect(200, settings('imperial')) // nothing to change
    const exported = (await request(app).get('/api/export.json')).body.app_settings
    expect(exported).toContainEqual({ key: 'units', value: '"imperial"' })
  })

  test("the server's messages follow it; what is stored stays metric", async () => {
    const app = (await testApp()).app
    const error = async (url: string, body: object) => (await request(app).put(url).send(body).expect(400)).body.error
    expect(await error('/api/weights/2026-12-16', { kg: 10 })).toBe('Enter a weight between 20 and 400 kg.')
    expect(await error('/api/waist/2026-12-16', { cm: 10 })).toBe('Enter the waist in cm (30–250).')

    await request(app).put('/api/settings').send({ units: 'imperial' })
    expect(await error('/api/weights/2026-12-16', { kg: 10 })).toBe('Enter a weight between 44.1 and 881.8 lb.')
    expect(await error('/api/waist/2026-12-16', { cm: 10 })).toBe('Enter the waist in inches (11.9–98.4).')
    expect(await error('/api/waist/2026-12-16', { cm: 80, neckCm: 5 })).toBe('Enter the neck in inches (7.9–31.4), or leave it empty.')
    const profile = { validFrom: '2026-12-16', sex: 'male', birthDate: '1990-01-01', heightCm: 90 }
    expect(await error('/api/profile', profile)).toBe('The height must be between 3′ 3.4″ and 8′ 2.4″.')
    expect(await error('/api/profile', { ...profile, heightCm: 180, goalWeightKg: 10 })).toBe('The goal weight must be between 44.1 and 881.8 lb, or empty.')
    expect((await request(app).post('/api/supplements').send({ name: 'Creatine', dose: 5, unit: 'g', waterKg: 4 }).expect(400)).body.error).toBe(
      'The water held must be between 0 and 6.6 lb.',
    )

    // 185 lb arrives as its exact kg and is kept as it is
    const kg = 185 * 0.45359237
    await request(app).put('/api/weights/2026-12-16').send({ kg }).expect(200)
    expect((await request(app).get('/api/weights?from=2026-12-16&to=2026-12-16')).body.weighIns).toEqual([{ date: '2026-12-16', kg }])
  })
})
