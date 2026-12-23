import { expect, test } from 'vitest'
import { holidayOn } from './holidays.ts'

// The holiday 23 Dec – 3 Jan and the one in March.
const lanzarote = { id: 3, startsOn: '2026-12-23', endsOn: '2027-01-03' }
const march = { id: 4, startsOn: '2027-03-01', endsOn: '2027-03-07' }

test('the holiday a date lies in: its first and last day included', () => {
  for (const date of ['2026-12-23', '2026-12-30', '2027-01-03']) expect(holidayOn([lanzarote, march], date), date).toBe(lanzarote)
  for (const date of ['2026-12-22', '2027-01-04', '2027-02-28']) expect(holidayOn([lanzarote, march], date), date).toBeUndefined()
  expect(holidayOn([lanzarote, march], '2027-03-07')).toBe(march)
})

test('compared as the databases compare text (the server takes any text from a path): by code points', () => {
  // U+10000 comes after U+FFFF, though its first UTF-16 unit (U+D800) comes before.
  const holiday = { startsOn: '2026-12-23', endsOn: '2026-12-23\uffff' }
  expect(holidayOn([holiday], '2026-12-23\u{10000}')).toBeUndefined()
  expect(holidayOn([holiday], '2026-12-23\ufffe')).toBe(holiday)
})
