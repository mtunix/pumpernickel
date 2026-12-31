import { doseStatus, isAboveDose, isWaterKg } from './supplements.ts'

// 0.7 + 0.1 = 0.7999999999999999 and 0.1 + 0.2 = 0.30000000000000004: amounts added up, a last bit off the dose.
const justBelow = 0.7 + 0.1 // of a dose of 0.8
const justAbove = 0.1 + 0.2 // of a dose of 0.3

test('a day is complete at the dose or above, partial below it, none with nothing taken', () => {
  expect([null, undefined, 0, 1, 1.999, 2, 3].map((amount) => doseStatus(amount, 2))).toEqual([
    'none',
    'none',
    'none',
    'partial',
    'partial',
    'complete',
    'complete',
  ])
})

test('an amount a rounding error off the dose is the dose: complete, and not above it', () => {
  expect(justBelow).toBeLessThan(0.8)
  expect(doseStatus(justBelow, 0.8)).toBe('complete')
  expect(justAbove).toBeGreaterThan(0.3)
  expect(isAboveDose(justAbove, 0.3)).toBe(false)
  expect([1.9, 2, 2.001, 3].map((amount) => isAboveDose(amount, 2))).toEqual([false, false, true, true])
})

test('the water held is a number from 0 to 3 kg', () => {
  expect([0, 0.5, 3].map(isWaterKg)).toEqual([true, true, true])
  expect([-0.1, 3.1, NaN, '1', null].map(isWaterKg)).toEqual([false, false, false, false, false])
})
