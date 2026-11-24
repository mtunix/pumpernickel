import { beats, bestOf, detailsWithin, isDone, isKg, isReps, newRecord, withSetDetail } from './rules.ts'

const set = (setNumber: number, reps: number | null, weightKg: number | null = null) => ({ setNumber, reps, weightKg })

test('noting a set replaces it, nothing noted removes it, sorted by set', () => {
  expect(withSetDetail([set(2, 10)], 3, set(1, 12))).toEqual([set(1, 12), set(2, 10)])
  expect(withSetDetail([set(1, 12), set(2, 10)], 3, set(2, 8, 20))).toEqual([set(1, 12), set(2, 8, 20)])
  expect(withSetDetail([set(1, 12), set(2, 10)], 3, set(1, null))).toEqual([set(2, 10)])
})

test('a set that is not done keeps no details (a late write after taking it back)', () => {
  expect(withSetDetail([set(1, 12)], 1, set(2, 10))).toEqual([set(1, 12)])
  expect(withSetDetail([], 0, set(0, 10))).toEqual([])
})

test('taking sets back drops their details', () => {
  expect(detailsWithin([set(1, 12), set(2, 10), set(3, 8)], 1)).toEqual([set(1, 12)])
})

test('done at the lower end of the planned sets; what a set may hold', () => {
  expect(isDone(5, '5–6')).toBe(true)
  expect(isDone(4, '5–6')).toBe(false)
  expect(isDone(1, '')).toBe(true)
  expect([isReps(null), isReps(12), isReps(12.5), isReps(-1), isReps(10000)]).toEqual([true, true, false, false, false])
  expect([isKg(null), isKg(-500), isKg(22.5), isKg(1000.5), isKg('5')]).toEqual([true, true, true, false, false])
})

test('records: heavier beats more reps, no kg is bodyweight, the first of equals stays best', () => {
  expect(beats({ reps: 1, weightKg: 45 }, { reps: 5, weightKg: 36 })).toBe(true)
  expect(beats({ reps: 3, weightKg: 45 }, { reps: 1, weightKg: 45 })).toBe(true)
  expect(beats({ reps: 1, weightKg: 45 }, { reps: 1, weightKg: 45 })).toBe(false)
  expect(beats({ reps: 15, weightKg: null }, { reps: 12, weightKg: 0 })).toBe(true)
  expect(beats({ reps: 20, weightKg: -10 }, { reps: 3, weightKg: null })).toBe(false) // assisted
  const a = { setNumber: 1, reps: 3, weightKg: 27 }
  const b = { setNumber: 2, reps: 3, weightKg: 27 }
  expect(bestOf([{ setNumber: 3, reps: null, weightKg: null }, a, b])).toBe(a)
  expect(bestOf([])).toBeNull()
})

test('a new record is the best set of the day when it beats the best before; not on the first day', () => {
  const day = [
    { setNumber: 1, reps: 3, weightKg: 30 },
    { setNumber: 2, reps: 1, weightKg: 40 },
  ]
  expect(newRecord(day, { reps: 1, weightKg: 36 })).toBe(day[1])
  expect(newRecord(day, { reps: 1, weightKg: 45 })).toBeNull()
  expect(newRecord(day, null)).toBeNull()
})
