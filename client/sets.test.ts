import { setRange } from './sets.ts'

test.each([
  ['4', { min: 4, max: 4 }],
  ['5–6', { min: 5, max: 6 }],
  ['3-4', { min: 3, max: 4 }],
  ['1', { min: 1, max: 1 }],
  ['', { min: 1, max: 1 }], // logged, but no longer planned
])('planned sets "%s" mean %o', (sets, range) => {
  expect(setRange(sets)).toEqual(range)
})
