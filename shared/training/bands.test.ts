import { setLimits } from './rules.ts'
import {
  bandColours,
  bandIdsOf,
  bandLadder,
  bandLimits,
  bandOrderOf,
  combinationRange,
  combinationStrength,
  compareStrength,
  fitsBands,
  isBand,
  isBandIds,
  nextCombination,
  helpOf,
  nextLessHelp,
} from './bands.ts'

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

const owned = [
  { id: 3, name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2, archived: false },
  { id: 5, name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1, archived: false },
  { id: 8, name: 'Black', colour: 'black', minKg: 30, maxKg: 30, owned: 1, archived: true },
] as const

test("a set's bands: none (null or an empty list), or 1 to 3 band ids, each a whole number above 0, in any order", () => {
  for (const value of [null, undefined, [], [3], [5, 3], [3, 3, 5]]) expect(isBandIds(value), JSON.stringify(value)).toBe(true)
  for (const value of [[3, 3, 5, 5], [0], [-1], [1.5], ['3'], [null], '3,5', 3, {}]) expect(isBandIds(value), JSON.stringify(value)).toBe(false)
})

test("a set's bands as stored and sent: sorted ascending, an empty list none", () => {
  expect(bandIdsOf([5, 3, 3])).toEqual([3, 3, 5])
  expect(bandIdsOf([3])).toEqual([3])
  expect(bandIdsOf([])).toBeNull()
  expect(bandIdsOf(null)).toBeNull()
  expect(bandIdsOf(undefined)).toBeNull()
})

test("a set's bands are the person's, each used at most as often as they have it; archived ones too", () => {
  expect(fitsBands([3, 3, 5], owned)).toBe(true) // two reds, one blue
  expect(fitsBands([8], owned)).toBe(true) // archived meanwhile: a set noted offline is kept
  expect(fitsBands([], owned)).toBe(true)
  expect(fitsBands([5, 5], owned)).toBe(false) // one blue only
  expect(fitsBands([3, 3, 3], owned)).toBe(false)
  expect(fitsBands([4], owned)).toBe(false) // no band of theirs
})

test("a combination's range is the sums of its bands' ends", () => {
  expect(combinationRange([3, 5], owned)).toEqual({ minKg: 18, maxKg: 39 }) // red 7–16 + blue 11–23
  expect(combinationRange([3, 3], owned)).toEqual({ minKg: 14, maxKg: 32 }) // two reds
  expect(combinationRange([8], owned)).toEqual({ minKg: 30, maxKg: 30 })
  expect(combinationRange([3, 4], owned)).toBeNull() // a band not known (yet): no range
  expect(combinationRange([], owned)).toBeNull()
})

test("a combination's strength is the sum of its bands' middles, with the sum of their upper ends to break ties", () => {
  expect(combinationStrength([3, 5], owned)).toEqual({ strength: 28.5, maxKg: 39 }) // red 11.5 + blue 17
  expect(combinationStrength([3, 3], owned)).toEqual({ strength: 23, maxKg: 32 }) // two reds
  expect(combinationStrength([], owned)).toEqual({ strength: 0, maxKg: 0 }) // none: like no kg
  expect(combinationStrength(null, owned)).toEqual({ strength: 0, maxKg: 0 })
  expect(combinationStrength([3, 4], owned)).toEqual({ strength: 0, maxKg: 0 }) // a band not known: counts as none
})

test("a band's kg go up to a set's", () => {
  expect(bandLimits.maxKg).toBe(setLimits.maxKg)
})

const band = (id: number, minKg: number, maxKg: number, owned = 1, archived = false) => ({
  id,
  name: `Band ${id}`,
  colour: 'red' as const,
  minKg,
  maxKg,
  owned,
  archived,
})
// yellow 3–7 (middle 5), red 7–16 (11.5, two of it), blue 11–23 (17), black 30 (archived)
const [yellow, red2, blue, black] = [band(1, 3, 7), band(2, 7, 16, 2), band(3, 11, 23), band(4, 30, 30, 1, true)]

test('the ladder: every combination of 1 to 3 bands not archived, as many of each as owned, weakest first', () => {
  expect(bandLadder([yellow, red2, blue, black])).toEqual([
    [1], // 5
    [2], // 11.5
    [1, 2], // 16.5
    [3], // 17
    [1, 3], // 22
    [2, 2], // 23
    [1, 2, 2], // 28
    [2, 3], // 28.5
    [1, 2, 3], // 33.5
    [2, 2, 3], // 40
  ])
  expect(bandLadder([yellow, red2, blue], 2)).toEqual([[1], [2], [1, 2], [3], [1, 3], [2, 2], [2, 3]])
  expect(bandLadder([black])).toEqual([])
})

test('ties on the ladder: the higher upper ends above, then fewer bands, then by id', () => {
  // green 9–14 and red 7–16: both 11.5, red's upper end higher
  expect(bandLadder([band(1, 7, 16), band(2, 9, 14)])).toEqual([[2], [1], [1, 2]])
  // 10 kg twice is as strong as 20 kg once: the single band first
  expect(bandLadder([band(1, 10, 10, 2), band(2, 20, 20)])).toEqual([[1], [2], [1, 1], [1, 2], [1, 1, 2]])
})

test('the next combination is the first one stronger; a tie is no step up; none at the top', () => {
  const bands = [yellow, red2, blue, black]
  expect(nextCombination([2], bands)).toEqual([1, 2]) // red 11.5 → yellow + red 16.5
  expect(nextCombination([1, 2], bands)).toEqual([3]) // 16.5 → blue 17
  expect(nextCombination([2, 3], bands)).toEqual([1, 2, 3]) // 28.5 → 33.5
  expect(nextCombination([2, 2, 3], bands)).toBeNull() // the strongest they have
  expect(nextCombination([4], bands)).toEqual([1, 2, 3]) // black (archived) 30: ranked, never stepped onto
  expect(nextCombination([1, 1], [band(1, 10, 10, 2), band(2, 20, 20)])).toEqual([1, 2]) // 20 → 30, not the single 20
  expect(nextCombination([2], [])).toBeNull()
})

const helped = (bands: number[] | null, weightKg: number | null = null) => ({ bands, weightKg })

test('assisted, the next combination is the strongest one weaker, down to no band; none after that', () => {
  const bands = [yellow, red2, blue, black]
  expect(nextLessHelp(helped([2, 3]), bands)).toEqual([1, 2, 2]) // red + blue 28.5 → yellow + red + red 28
  expect(nextLessHelp(helped([3]), bands)).toEqual([1, 2]) // blue 17 → yellow + red 16.5
  expect(nextLessHelp(helped([2]), bands)).toEqual([1]) // red 11.5 → yellow 5
  expect(nextLessHelp(helped([1]), bands)).toEqual([]) // the weakest band: then without one
  expect(nextLessHelp(helped([]), bands)).toBeNull()
  expect(nextLessHelp(helped([4]), bands)).toEqual([2, 3]) // black (archived) 30: ranked, never stepped onto
  expect(nextLessHelp(helped([1, 2]), [band(1, 10, 10, 2), band(2, 20, 20)])).toEqual([2]) // 30 → 20: one band rather than two of 10
  expect(nextLessHelp(helped([1, 1]), [band(1, 10, 10, 2), band(2, 20, 20)])).toEqual([1]) // a tie (20) is no step
  expect(nextLessHelp(helped([4]), [black])).toEqual([])
})

test('the help of a set: its bands and the amount of a negative kg, which is how help was noted without them', () => {
  const bands = [yellow, red2, blue]
  expect(helpOf(helped([2]), bands)).toEqual({ minKg: 7, maxKg: 16 })
  expect(helpOf(helped(null, -20), bands)).toEqual({ minKg: 20, maxKg: 20 })
  expect(helpOf(helped([2], -5), bands)).toEqual({ minKg: 12, maxKg: 21 })
  expect(helpOf(helped(null, 5), bands)).toEqual({ minKg: 0, maxKg: 0 }) // kg added help nothing
  expect(helpOf(helped([]), bands)).toEqual({ minKg: 0, maxKg: 0 })
  expect(helpOf(helped([9]), bands)).toBeNull() // a band not known
  expect(nextLessHelp(helped(null, -20), bands)).toEqual([3]) // blue 17, below 20
  expect(nextLessHelp(helped(null, -4), bands)).toEqual([]) // none helps less: without one
  expect(nextLessHelp(helped(null, 5), bands)).toBeNull()
})

test("how an exercise's bands rank its sets: they help only where it tracks bands and is assisted", () => {
  expect(bandOrderOf({ track: 'bands', assisted: true })).toBe('least help first')
  expect(bandOrderOf({ track: 'bands', assisted: false })).toBe('strongest first')
  expect(bandOrderOf({ track: 'bands' })).toBe('strongest first') // an exercise saved on the phone before
})

test('with kg and bands the kg rank first, and the bands never help; so with neither or kg alone, whose sets may have both from before', () => {
  expect(bandOrderOf({ track: 'weighted_bands' })).toBe('kg first')
  expect(bandOrderOf({ track: 'weighted_bands', assisted: true })).toBe('kg first')
  expect(bandOrderOf({ track: 'weighted' })).toBe('kg first')
  expect(bandOrderOf({ track: 'amount', assisted: true })).toBe('kg first')
  expect(bandOrderOf({ track: 'sets' })).toBe('kg first')
})

test('a tie stays a tie with ranges typed in lb (kept as the exact kg)', () => {
  const lb = 0.45359237
  // 5 lb + 5–20 lb is as strong as 10–25 lb (middle 17.5 lb, upper ends 25 lb), however the kg add up
  const bands = [band(1, 5 * lb, 5 * lb), band(2, 5 * lb, 20 * lb), band(3, 10 * lb, 25 * lb)]
  expect(compareStrength([1, 2], [3], bands)).toBe(0)
  expect(nextCombination([3], bands)).toEqual([1, 3]) // [1, 2] ties with [3]: no step up
  expect(bandLadder(bands).slice(2, 4)).toEqual([[3], [1, 2]]) // equally strong: fewer bands first
})
