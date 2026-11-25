import { setRange } from '../server/training/rules.ts'
import { detailsLabel, parseAmount, parseKg, recordGain, setLabel, suggestedSet } from './sets.ts'

test.each([
  ['4', { min: 4, max: 4 }],
  ['5–6', { min: 5, max: 6 }],
  ['3-4', { min: 3, max: 4 }],
  ['1', { min: 1, max: 1 }],
  ['', { min: 1, max: 1 }], // logged, but no longer planned
])('planned sets "%s" mean %o', (sets, range) => {
  expect(setRange(sets)).toEqual(range)
})

test('set details in short', () => {
  const set = (setNumber: number, reps: number | null, weightKg: number | null, easierReps: number | null = null) => ({
    setNumber,
    reps,
    weightKg,
    easierReps,
  })
  expect(detailsLabel([set(1, 12, 25), set(2, 12, 25), set(3, 10, 25)], 'reps')).toBe('12, 12, 10 × 25 kg')
  expect(detailsLabel([set(1, 8, 20), set(2, 6, 22.5)], 'reps')).toBe('8 × 20, 6 × 22.5 kg')
  expect(detailsLabel([set(1, 12, null), set(3, 10, null)], 'reps')).toBe('12, 10 reps')
  expect(detailsLabel([set(1, 30, null), set(2, 25, null)], 'seconds')).toBe('30, 25 s')
  expect(detailsLabel([set(1, 20, 10), set(2, null, 10)], 'seconds')).toBe('20 s, – × 10 kg')
  expect(detailsLabel([set(1, 8, null), set(2, 6, 5)], 'reps')).toBe('8, 6 × 5 kg')
  expect(detailsLabel([set(1, null, null)], 'reps')).toBe('')
  expect(detailsLabel([set(1, 4, null, 4), set(2, 4, null, 3), set(3, 3, null, null)], 'reps')).toBe('4 + 4, 4 + 3, 3 reps')
  expect(detailsLabel([set(1, 4, 5, 4)], 'reps')).toBe('4 + 4 × 5 kg')
})

test('reps and kg as typed: comma or point, empty is nothing, the rest is not (yet) a number', () => {
  expect(parseAmount(' 12 ')).toBe(12)
  expect(parseAmount('')).toBeNull()
  expect(parseAmount('12.5')).toBeUndefined()
  expect(parseKg('22,5')).toBe(22.5)
  expect(parseKg('22.25')).toBe(22.25)
  expect(parseKg('-10')).toBe(-10) // assisted
  expect(parseKg('')).toBeNull()
  expect(parseKg('22,')).toBeUndefined()
  expect(parseKg('1200')).toBeUndefined() // more than a set holds: the server would refuse it
})

test('the next set is suggested from the set before it, else last time, else the plan', () => {
  const previous = {
    date: '2026-11-10',
    details: [
      { setNumber: 1, reps: 10, weightKg: 20, easierReps: null },
      { setNumber: 2, reps: 8, weightKg: 22.5, easierReps: 3 },
    ],
  }
  const today = [{ setNumber: 1, reps: 9, weightKg: 25, easierReps: 4 }]
  expect(suggestedSet({ setsDone: 1, details: today, previous, reps: '8' })).toEqual({ reps: 9, weightKg: 25, easierReps: 4 })
  expect(suggestedSet({ setsDone: 1, details: [], previous, reps: '8' })).toEqual({ reps: 8, weightKg: 22.5, easierReps: 3 }) // set 2 last time
  expect(suggestedSet({ setsDone: 4, details: [], previous, reps: '8' })).toEqual({ reps: 8, weightKg: 22.5, easierReps: 3 }) // its last set
  expect(suggestedSet({ setsDone: 0, details: [], previous: null, reps: '12' })).toEqual({ reps: 12, weightKg: null, easierReps: null })
  expect(suggestedSet({ setsDone: 0, details: [], previous: null, reps: '8–12' })).toEqual({ reps: null, weightKg: null, easierReps: null })
})

test('a set with an easier variation reads "4 + 4"; its record gain counts pistols first', () => {
  expect(setLabel({ reps: 4, weightKg: null, easierReps: 4 }, 'reps')).toBe('4 + 4 reps')
  expect(setLabel({ reps: 4, weightKg: null }, 'reps')).toBe('4 reps') // a milestone
  expect(recordGain({ reps: 5, weightKg: null, easierReps: 2 }, { reps: 4, weightKg: null, easierReps: 4 }, 'reps')).toBe('+1 rep')
  expect(recordGain({ reps: 4, weightKg: null, easierReps: 6 }, { reps: 4, weightKg: null, easierReps: 4 }, 'reps')).toBe('+2 easier reps')
})
