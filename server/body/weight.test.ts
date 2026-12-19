// The weight log (weight.ts): weigh-ins, their 7-day averages, the current weight and its trend, worked out in memory
// from the rows. Without creatine (the water's own numbers: supplements/supplements.test.ts).
import type { WaterLog } from '../supplements/creatine.ts'
import { addDays } from '../../shared/dates.ts'
import { weightLogOf } from './weight.ts'

/** No water-holding supplement logged. */
const noWater: WaterLog = { tracked: false, waterOn: () => 0, settlesAt: () => 0, states: () => [], saturations: () => [] }

const logOf = (weighIns: [date: string, kg: number][]) =>
  weightLogOf(
    weighIns.map(([date, kg]) => ({ date, kg })).sort((a, b) => a.date.localeCompare(b.date)),
    noWater,
  )

test('the weigh-ins from..to, and the 7-day average on each date that has weigh-ins in its window', () => {
  const log = logOf([
    ['2026-11-01', 81],
    ['2026-11-03', 80],
  ])
  expect(log.weighIns('2026-11-02', '2026-11-09')).toEqual([{ date: '2026-11-03', kg: 80 }])
  expect(log.averages('2026-10-30', '2026-11-09')).toEqual([
    { date: '2026-11-01', kg: 81 },
    { date: '2026-11-02', kg: 81 },
    { date: '2026-11-03', kg: 80.5 },
    { date: '2026-11-04', kg: 80.5 },
    { date: '2026-11-05', kg: 80.5 },
    { date: '2026-11-06', kg: 80.5 },
    { date: '2026-11-07', kg: 80.5 },
    { date: '2026-11-08', kg: 80 }, // 1 Nov left the window
    { date: '2026-11-09', kg: 80 },
  ])
  expect([log.average('2026-11-03'), log.average('2026-10-31'), log.average('2026-11-10')]).toEqual([80.5, null, null])
})

describe('current weight', () => {
  test('is undefined before the first weigh-in', () => {
    expect(logOf([['2026-11-11', 80]]).current('2026-11-10')).toBeUndefined()
  })

  test('is the mean of the weigh-ins of the date and the 6 days before', () => {
    const log = logOf([
      ['2026-11-03', 90],
      ['2026-11-04', 81],
      ['2026-11-07', 80],
      ['2026-11-10', 79],
    ])
    expect(log.current('2026-11-10')).toEqual({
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

  test('marks fewer than 3 weigh-ins as few data points', () => {
    const log = logOf([
      ['2026-11-08', 80],
      ['2026-11-09', 81],
    ])
    expect(log.current('2026-11-10')).toMatchObject({ kg: 80.5, count: 2, fewDataPoints: true, weighIn: null, changeKg: null, changePct: null })
  })

  test('falls back to the last known 7-day average and says from when', () => {
    const log = logOf([
      ['2026-10-20', 82],
      ['2026-10-22', 81],
    ])
    expect(log.current('2026-11-10')).toMatchObject({ kg: 81.5, asOf: '2026-10-22', count: 2, fewDataPoints: true, weighIn: null })
  })

  test('compares with the 7-day average a week earlier', () => {
    const log = logOf(Array.from({ length: 14 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, i < 7 ? 80 : 79.6] as [string, number]))
    const current = log.current('2026-11-14')!
    expect(current.changeKg).toBeCloseTo(-0.4)
    expect(current.changePct).toBeCloseTo(-0.5)
  })
})

describe('trend', () => {
  /** Daily weigh-ins over the `days` days up to 17 Nov, falling 0.06 kg a day to 82 kg. */
  const falling = (days: number) =>
    logOf(Array.from({ length: days }, (_, i) => [addDays('2026-11-17', -i), Math.round((82 + 0.06 * i) * 100) / 100] as [string, number]))

  test('is the slope of the daily 7-day averages over 28 days, in kg per week', () => {
    // The averages fall 0.06 kg a day, as the weigh-ins do: 0.42 kg a week.
    expect(falling(34).trendKgPerWeek('2026-11-17')).toBeCloseTo(-0.42)
  })

  test('needs 14 days of 7-day averages', () => {
    expect(falling(13).trendKgPerWeek('2026-11-17')).toBeNull() // 13 averages
    expect(falling(14).trendKgPerWeek('2026-11-17')).not.toBeNull()
    expect(falling(8).trendKgPerWeek('2026-11-17')).toBeNull()
  })
})
