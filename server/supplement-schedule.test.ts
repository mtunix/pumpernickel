import { isDue, weekdayBits, weekdaysOf } from './supplement-schedule.ts'

// 16 Nov 2026 is a Monday.
const monday = '2026-11-16'
const wednesday = '2026-11-18'
const sunday = '2026-11-22'

test('weekdays are stored as bits, 1 = Monday … 64 = Sunday', () => {
  expect(weekdayBits([1, 3, 5])).toBe(21)
  expect(weekdayBits([7])).toBe(64)
  expect(weekdayBits([1, 2, 3, 4, 5, 6, 7])).toBe(127)
  expect(weekdaysOf(21)).toEqual([1, 3, 5])
  expect(weekdaysOf(64)).toEqual([7])
})

test('a supplement is due every day, never as needed, on training days, or on its weekdays', () => {
  expect(isDue({ schedule: 'daily', weekdays: null }, monday, false)).toBe(true)
  expect(isDue({ schedule: 'optional', weekdays: null }, monday, true)).toBe(false)
  expect(isDue({ schedule: 'training', weekdays: null }, monday, true)).toBe(true)
  expect(isDue({ schedule: 'training', weekdays: null }, monday, false)).toBe(false)
  const monWedFri = { schedule: 'weekdays', weekdays: [1, 3, 5] } as const
  expect([monday, wednesday, sunday].map((date) => isDue(monWedFri, date, false))).toEqual([true, true, false])
  expect(isDue({ schedule: 'weekdays', weekdays: [7] }, sunday, false)).toBe(true)
})
