import { bandColours, isBand } from './bands.ts'

const red = { name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1 }

test('a band has a name, one of the colours, a range of kg above 0 (one value printed: min = max) and 1 to 4 owned', () => {
  expect(bandColours).toEqual(['yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey'])
  const valid = [
    {},
    { minKg: 11, maxKg: 11 }, // one value printed on it
    { minKg: 0.5, maxKg: 1000 },
    { minKg: 6.80388555, maxKg: 15.87573295 }, // 15–35 lb as typed
    { owned: 4 },
    { colour: 'grey' },
    { name: 'a'.repeat(40) },
    { name: ' Red (long) ' },
    { archived: true },
    { archived: false },
  ]
  for (const change of valid) expect(isBand({ ...red, ...change }), JSON.stringify(change)).toBe(true)
  for (const colour of bandColours) expect(isBand({ ...red, colour }), colour).toBe(true)
})

test('a band refuses a missing name or colour, a range that is none, and owning none or more than 4', () => {
  const invalid = [
    { name: '' },
    { name: '   ' },
    { name: 'a'.repeat(41) },
    { name: 5 },
    { name: undefined },
    { colour: 'pink' },
    { colour: 'Red' },
    { colour: undefined },
    { minKg: 0 },
    { minKg: -1 },
    { minKg: 17 }, // above max
    { maxKg: 1000.5 },
    { minKg: '7' },
    { maxKg: null },
    { maxKg: undefined },
    { minKg: Number.NaN },
    { maxKg: Infinity },
    { owned: 0 },
    { owned: 5 },
    { owned: 1.5 },
    { owned: '2' },
    { owned: undefined },
    { archived: 1 },
    { archived: null },
  ]
  for (const change of invalid) expect(isBand({ ...red, ...change }), JSON.stringify(change)).toBe(false)
  expect(isBand(null)).toBe(false)
  expect(isBand('Red')).toBe(false)
})
