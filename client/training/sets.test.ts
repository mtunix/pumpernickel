import type { Band } from '../../shared/training/bands.ts'
import { setRange } from '../../shared/training/rules.ts'
import { detailsLabel, parseAmount, parseKg, recordGain, setLabel, stillToDo, suggestedBands, suggestedSet, swappedIn } from './sets.ts'
import type { DayEntry, SetDetail } from './types.ts'

test.each([
  ['4', { min: 4, max: 4 }],
  ['5–6', { min: 5, max: 6 }],
  ['3-4', { min: 3, max: 4 }],
  ['1', { min: 1, max: 1 }],
  ['4–2', { min: 4, max: 4 }],
  ['', { min: 1, max: 1 }], // logged, but no longer planned
])('planned sets "%s" mean %o', (sets, range) => {
  expect(setRange(sets)).toEqual(range)
})

test('what is still to do, in the order to do it: the plan’s, an extra before the optional ones', () => {
  const entry = (name: string, change: Partial<DayEntry> = {}) =>
    ({ name, sets: '4', setsDone: 0, optional: false, extra: false, skipped: false, ...change }) as DayEntry
  const extra = { sets: '', extra: true }
  const names = (...entries: DayEntry[]) => stillToDo(entries).map(({ name }) => name)
  const day = [entry('Squats'), entry('Calves', { optional: true }), entry('Dips'), entry('Rows', { setsDone: 4 }), entry('Curls', { skipped: true })]
  expect(names(...day)).toEqual(['Squats', 'Calves', 'Dips'])
  expect(names(...day, entry('Pike push-ups', extra), entry('Hangs', extra), entry('Bouldering', { ...extra, setsDone: 1 }))).toEqual([
    'Squats',
    'Pike push-ups',
    'Hangs',
    'Calves',
    'Dips',
  ])
  expect(names(entry('Squats'), entry('Hangs', extra))).toEqual(['Squats', 'Hangs'])
  // One swapped in keeps the place of the one it is done instead of.
  const swapped = [entry('Curls', { exerciseId: 5, skipped: true }), entry('Rows', { extra: true, insteadOf: 5 }), entry('Squats')]
  expect(names(...swapped, entry('Hangs', extra))).toEqual(['Rows', 'Squats', 'Hangs'])
})

test('a swap is undone as one while the exercise swapped in has no set and no boulder', () => {
  const skipped = { exerciseId: 1, skipped: true, setsDone: 0 } as DayEntry
  const instead = (change: Partial<DayEntry> = {}) => ({ exerciseId: 3, extra: true, insteadOf: 1, setsDone: 0, ...change }) as DayEntry
  expect(swappedIn(skipped, [skipped, instead()])).toBe(3)
  expect(swappedIn(skipped, [skipped, instead({ setsDone: 1 })])).toBeUndefined()
  expect(swappedIn(skipped, [skipped, instead({ climbs: [{ colourId: 1, flashes: 1, sends: 0, tries: 0 }] })])).toBeUndefined()
  expect(swappedIn(skipped, [skipped, instead({ insteadOf: 2 })])).toBeUndefined()
  expect(swappedIn(skipped, [skipped])).toBeUndefined()
})

test('set details in short', () => {
  const set = (setNumber: number, reps: number | null, weightKg: number | null, easierReps: number | null = null, timedReps: number | null = null) => ({
    setNumber,
    reps,
    weightKg,
    easierReps,
    timedReps,
  })
  expect(detailsLabel([set(1, 12, 25), set(2, 12, 25), set(3, 10, 25)], 'reps')).toBe('12, 12, 10 × 25 kg')
  expect(detailsLabel([set(1, 8, 20), set(2, 6, 22.5)], 'reps')).toBe('8 × 20, 6 × 22.5 kg')
  expect(detailsLabel([set(1, 12, null), set(3, 10, null)], 'reps')).toBe('12, 10 reps')
  expect(detailsLabel([set(1, 1, null)], 'reps')).toBe('1 rep')
  expect(detailsLabel([set(1, 1, null), set(2, 1, null)], 'reps')).toBe('1, 1 reps')
  expect(detailsLabel([set(1, 30, null), set(2, 25, null)], 'seconds')).toBe('30, 25 s')
  expect(detailsLabel([set(1, 20, 10), set(2, null, 10)], 'seconds')).toBe('20 s, – × 10 kg')
  expect(detailsLabel([set(1, 8, null), set(2, 6, 5)], 'reps')).toBe('8, 6 × 5 kg')
  expect(detailsLabel([set(1, null, null)], 'reps')).toBe('')
  expect(detailsLabel([set(1, 4, null, 4), set(2, 4, null, 3), set(3, 3, null, null)], 'reps')).toBe('4 + 4, 4 + 3, 3 reps')
  expect(detailsLabel([set(1, 4, 5, 4)], 'reps')).toBe('4 + 4 × 5 kg')
  // Held sets with the reps done in that time (side plank hip dips)
  expect(detailsLabel([set(1, 45, null, null, 12), set(2, 40, null, null, 10)], 'seconds')).toBe('12 in 45 s, 10 in 40 s')
  expect(detailsLabel([set(1, 45, null, null, 12), set(2, 40, null)], 'seconds')).toBe('12 in 45 s, 40 s')
  expect(detailsLabel([set(1, null, null, null, 12)], 'seconds')).toBe('12 reps')
  expect(detailsLabel([set(1, 45, 5, null, 12), set(2, 40, 5, null, 10)], 'seconds')).toBe('12 in 45 s, 10 in 40 s × 5 kg')
})

test('a held set with reps in the time reads "12 reps in 45 s"; its record gain counts the reps first', () => {
  expect(setLabel({ reps: 45, weightKg: null, easierReps: null, timedReps: 12 }, 'seconds')).toBe('12 reps in 45 s')
  expect(setLabel({ reps: null, weightKg: null, easierReps: null, timedReps: 1 }, 'seconds')).toBe('1 rep')
  expect(setLabel({ reps: 45, weightKg: 5, easierReps: null, timedReps: 12 }, 'seconds')).toBe('12 reps in 45 s × 5 kg')
  const before = { reps: 45, weightKg: null, easierReps: null, timedReps: 10 }
  expect(recordGain({ reps: 40, weightKg: null, easierReps: null, timedReps: 12 }, before, 'seconds')).toBe('+2 reps')
  expect(recordGain({ reps: 50, weightKg: null, easierReps: null, timedReps: 10 }, before, 'seconds')).toBe('+5 s')
  expect(detailsLabel([{ setNumber: 1, reps: 30, weightKg: null, easierReps: null } as never], 'seconds')).toBe('30 s') // cached before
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
      { setNumber: 1, reps: 10, weightKg: 20, easierReps: null, timedReps: null },
      { setNumber: 2, reps: 8, weightKg: 22.5, easierReps: 3, timedReps: null },
    ],
  }
  const today = [{ setNumber: 1, reps: 9, weightKg: 25, easierReps: 4, timedReps: null }]
  expect(suggestedSet({ setsDone: 1, details: today, previous, reps: '8' })).toEqual({ reps: 9, weightKg: 25, easierReps: 4, timedReps: null, bands: null })
  expect(suggestedSet({ setsDone: 1, details: [], previous, reps: '8' })).toEqual({ reps: 8, weightKg: 22.5, easierReps: 3, timedReps: null, bands: null }) // set 2 last time
  expect(suggestedSet({ setsDone: 4, details: [], previous, reps: '8' })).toEqual({ reps: 8, weightKg: 22.5, easierReps: 3, timedReps: null, bands: null }) // its last set
  expect(suggestedSet({ setsDone: 0, details: [], previous: null, reps: '12' })).toEqual({
    reps: 12,
    weightKg: null,
    easierReps: null,
    timedReps: null,
    bands: null,
  })
  expect(suggestedSet({ setsDone: 0, details: [], previous: null, reps: '8–12' })).toEqual({
    reps: null,
    weightKg: null,
    easierReps: null,
    timedReps: null,
    bands: null,
  })
})

const bands: Band[] = [
  { id: 1, name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2, archived: false },
  { id: 2, name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, owned: 1, archived: true }, // archived since: still named
]
const banded = (setNumber: number, reps: number | null, ids: number[] | null) => ({
  setNumber,
  reps,
  weightKg: null,
  easierReps: null,
  timedReps: null,
  bands: ids,
})

test('sets with bands read "12, 10 × Red + Blue" where kg would be; a band not known is "Band 9"; without the bands, as before', () => {
  expect(detailsLabel([banded(1, 12, [1, 2]), banded(2, 10, [1, 2])], 'reps', 'metric', bands)).toBe('12, 10 × Red + Blue')
  expect(detailsLabel([banded(1, 12, [1]), banded(2, 10, [1, 1])], 'reps', 'metric', bands)).toBe('12 × Red, 10 × Red + Red')
  expect(detailsLabel([banded(1, 12, [1]), banded(2, 10, null)], 'reps', 'metric', bands)).toBe('12 × Red, 10')
  expect(detailsLabel([banded(1, 30, [2]), banded(2, 25, [2])], 'seconds', 'metric', bands)).toBe('30 s, 25 s × Blue')
  expect(detailsLabel([banded(1, null, [1, 9])], 'reps', 'metric', bands)).toBe('– × Red + Band 9')
  expect(detailsLabel([banded(1, 12, null), banded(2, 10, null)], 'reps', 'metric', bands)).toBe('12, 10 reps')
  expect(detailsLabel([banded(1, 12, [1, 2])], 'reps', 'metric')).toBe('12 reps') // (History and Records don't show them yet)
  expect(setLabel(banded(1, 12, [1, 2]), 'reps', 'metric', bands)).toBe('12 × Red + Blue')
  expect(setLabel(banded(1, null, [1, 1]), 'reps', 'metric', bands)).toBe('Red + Red')
  expect(setLabel(banded(1, 45, [2]), 'seconds', 'metric', bands)).toBe('45 s × Blue')
  expect(setLabel(banded(1, 12, null), 'reps', 'metric', bands)).toBe('12 reps')
})

test('a record with other bands gained them: "Red + Red → Red + Blue"; with the same bands, reps as before', () => {
  const step = (reps: number, ids: number[] | null) => ({ reps, weightKg: null, easierReps: null, timedReps: null, bands: ids })
  expect(recordGain(step(6, [1, 2]), step(12, [1, 1]), 'reps', null, 'metric', bands)).toBe('Red + Red → Red + Blue')
  expect(recordGain(step(6, [1, 2]), step(12, null), 'reps', null, 'metric', bands)).toBe('Red + Blue')
  expect(recordGain(step(12, [1, 2]), step(10, [1, 2]), 'reps', null, 'metric', bands)).toBe('+2 reps')
})

test('the next set takes the bands of the set before it, else of last time', () => {
  const previous = { date: '2026-11-10', details: [banded(1, 12, [1]), banded(2, 10, [1, 2])] }
  expect(suggestedSet({ setsDone: 1, details: [banded(1, 11, [1, 1])], previous, reps: '8' })).toMatchObject({ reps: 11, bands: [1, 1] })
  expect(suggestedSet({ setsDone: 1, details: [], previous, reps: '8' })).toMatchObject({ reps: 10, bands: [1, 2] })
})

test('sets with kg and bands show both; a record gained kg before it gained bands', () => {
  const both = (setNumber: number, reps: number | null, weightKg: number | null, ids: number[] | null) => ({ ...banded(setNumber, reps, ids), weightKg })
  const label = (...sets: ReturnType<typeof both>[]) => detailsLabel(sets, 'reps', 'metric', bands)
  expect(label(both(1, 5, 60, [1]), both(2, 5, 60, [1]))).toBe('5, 5 × 60 kg + Red')
  expect(label(both(1, 5, 60, [1]), both(2, 4, 62.5, [1]), both(3, 5, 60, null))).toBe('5 × 60 kg + Red, 4 × 62.5 kg + Red, 5 × 60 kg')
  expect(setLabel(both(1, 5, 60, [1, 2]), 'reps', 'metric', bands)).toBe('5 × 60 kg + Red + Blue')
  expect(setLabel(both(1, null, 60, [1]), 'reps', 'metric', bands)).toBe('60 kg + Red')
  const gain = (now: ReturnType<typeof both>, then: ReturnType<typeof both>) => recordGain(now, then, 'reps', null, 'metric', bands, 'kg first')
  expect(gain(both(1, 3, 62.5, [1]), both(1, 5, 60, [1, 2]))).toBe('+2.5 kg')
  expect(gain(both(1, 3, 60, [1, 2]), both(1, 5, 60, [1]))).toBe('Red → Red + Blue')
  expect(gain(both(1, 6, 60, [1]), both(1, 5, 60, [1]))).toBe('+1 rep')
})

test('sets of an assisted exercise without a band say so, and a record that needed none', () => {
  const label = (...sets: ReturnType<typeof banded>[]) => detailsLabel(sets, 'reps', 'metric', bands, true)
  expect(label(banded(1, 8, [1]), banded(2, 5, null))).toBe('8 × Red, 5 × no band')
  expect(label(banded(1, 8, null), banded(2, 5, null))).toBe('8, 5 × no band')
  expect(setLabel(banded(1, 8, null), 'reps', 'metric', bands, true)).toBe('8 × no band')
  expect(setLabel(banded(1, 8, [1]), 'reps', 'metric', bands, true)).toBe('8 × Red')
  const gain = (now: SetDetail, then: SetDetail) => recordGain(now, then, 'reps', null, 'metric', bands, 'least help first')
  expect(gain(banded(1, 2, null), banded(1, 9, [1]))).toBe('Red → no band')
  expect(gain(banded(1, 4, null), banded(1, 2, null))).toBe('+2 reps')
  expect(gain(banded(1, 4, [1]), { ...banded(1, 8, null), weightKg: -20 })).toBe('−20 kg → Red')
  expect(gain({ ...banded(1, 4, null), weightKg: 5 }, banded(1, 2, null))).toBe('+2 reps') // (kg added count for nothing)
})

test("the bands of the next set before any are picked: the set's it is suggested from, while they can be; an assisted one has none only after one today did", () => {
  const [red, blue] = bands // blue is archived
  const from = (ids: number[] | null) => ({ setsDone: 0, details: [], previous: { date: '2026-11-10', details: [banded(1, 8, ids)] }, reps: '8' })
  const nothing = { setsDone: 0, details: [], previous: null, reps: '8' }
  expect([suggestedBands(from([1, 1]), [red], false), suggestedBands(from([1, 1]), [red], true)]).toEqual([
    [1, 1],
    [1, 1],
  ])
  // No longer to be picked, or no set before: resisted no bands, assisted not known, so it is asked for.
  for (const entry of [from([2]), nothing])
    expect([suggestedBands(entry, [red, blue], false), suggestedBands(entry, [red, blue], true)]).toEqual([null, undefined])
  // Last time without bands: noted before they helped, maybe, so an assisted set asks. After one today it doesn't.
  expect([suggestedBands(from(null), [red], false), suggestedBands(from(null), [red], true)]).toEqual([null, undefined])
  const today = (weightKg: number | null) => ({ ...from([1]), setsDone: 1, details: [{ ...banded(1, 5, null), weightKg }] })
  expect(suggestedBands(today(null), [red], true)).toBeNull()
  expect(suggestedBands(today(-20), [red], true)).toBeUndefined() // helped, though not by a band
})

test('a set with an easier variation reads "4 + 4"; its record gain counts pistols first', () => {
  expect(setLabel({ reps: 4, weightKg: null, easierReps: 4, timedReps: null }, 'reps')).toBe('4 + 4 reps')
  expect(setLabel({ reps: 4, weightKg: null }, 'reps')).toBe('4 reps') // a milestone
  expect(recordGain({ reps: 5, weightKg: null, easierReps: 2, timedReps: null }, { reps: 4, weightKg: null, easierReps: 4, timedReps: null }, 'reps')).toBe(
    '+1 rep',
  )
  expect(recordGain({ reps: 4, weightKg: null, easierReps: 6, timedReps: null }, { reps: 4, weightKg: null, easierReps: 4, timedReps: null }, 'reps')).toBe(
    '+2 easier reps',
  )
})
