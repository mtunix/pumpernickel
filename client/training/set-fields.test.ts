import type { SetValues } from '../../shared/training/rules.ts'
import { followed, sameValues, setFields, type SetFields, typedOf, valuesOf } from './set-fields.ts'

const set = (values: Partial<SetValues> = {}): SetValues => ({ reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null, ...values })
const typed = { reps: '', easier: '', timed: '', kg: '', bands: null }
const none: SetFields = { seconds: false, easier: null, timed: false, kg: false, bands: false, assisted: false }

test.each([
  ['nothing per set (Details offer reps and kg)', { track: 'sets' }, { kg: true }],
  ['reps', { track: 'amount' }, {}],
  ['reps + kg', { track: 'weighted' }, { kg: true }],
  ['reps + bands', { track: 'bands' }, { bands: true }],
  ['reps + bands that help', { track: 'bands', assisted: true }, { bands: true, assisted: true }],
  ['reps + kg, though it was assisted before', { track: 'weighted', assisted: true }, { kg: true }],
  ['reps + kg + bands', { track: 'weighted_bands' }, { kg: true, bands: true }],
  ['reps + kg + bands, though they helped before', { track: 'weighted_bands', assisted: true }, { kg: true, bands: true }],
  ['reps, then an easier variation', { track: 'amount', easier: 'Box pistols' }, { easier: 'Box pistols' }],
  ['seconds + reps in that time', { track: 'amount', measure: 'seconds', countsReps: true }, { seconds: true, timed: true }],
  ['reps, though it counted reps in the time before', { track: 'amount', measure: 'reps', countsReps: true }, {}],
] as const)('an exercise that notes %s: its fields', (_name, exercise, fields) => {
  expect(setFields({ measure: 'reps', easier: null, countsReps: false, ...exercise })).toEqual({ ...none, ...fields })
})

test('an exercise not loaded yet has reps and kg', () => {
  expect(setFields(undefined)).toEqual({ ...none, kg: true })
})

const all: SetFields = { seconds: true, easier: 'Box pistols', timed: true, kg: true, bands: true, assisted: false }

test('the fields show the values of a set and give them back', () => {
  const values = set({ reps: 12, easierReps: 4, timedReps: 9, weightKg: 22.5, bands: [1, 2] })
  expect(typedOf(values, 'metric')).toEqual({ reps: '12', easier: '4', timed: '9', kg: '22.5', bands: [1, 2] })
  expect(valuesOf(typedOf(values, 'metric'), all, 'metric')).toEqual(values)
  expect(typedOf(set(), 'metric')).toEqual(typed)
  expect(valuesOf(typed, all, 'metric')).toEqual(set())
})

test('a set of a day saved on the phone before reps in the time and bands: those fields are empty, and it has values', () => {
  const cached = { reps: 30, weightKg: null, easierReps: null } as SetValues
  expect(typedOf(cached, 'metric')).toEqual({ ...typed, reps: '30' })
  expect(valuesOf(typedOf(cached, 'metric'), all, 'metric')).toEqual(set({ reps: 30 }))
})

test('kg are typed in the unit shown and kept as kg', () => {
  expect(valuesOf({ ...typed, kg: '185' }, all, 'imperial')?.weightKg).toBeCloseTo(83.9146, 4)
})

test('kg not typed stay exactly as they were, though lb show them rounded: noted in kg, or the ones suggested', () => {
  const stored = set({ reps: 8, weightKg: 84 })
  const shown = typedOf(stored, 'imperial')
  expect(shown.kg).toBe('185.19') // 84.00077 kg
  expect(valuesOf({ ...shown, reps: '9' }, all, 'imperial', stored)).toEqual({ ...stored, reps: 9 })
  expect(valuesOf({ ...shown, reps: '9' }, all, 'imperial', undefined, [60, 84])).toEqual({ ...stored, reps: 9 }) // the next set
  expect(valuesOf({ ...shown, kg: '185,19' }, all, 'imperial', stored)).toEqual(stored) // the same, typed with a comma
  expect(valuesOf({ ...shown, kg: '185' }, all, 'imperial', stored)?.weightKg).toBeCloseTo(83.9146, 4)
  expect(valuesOf({ ...shown, kg: '' }, all, 'imperial', stored)?.weightKg).toBeNull()
})

test.each([
  ['reps', { reps: '12x' }],
  ['the easier reps', { easier: '4.5' }],
  ['the reps in the time', { timed: '-1' }],
  ['kg still being typed', { kg: '22,' }],
  ['kg no set can hold', { kg: '1200' }],
])('%s that are no number: the set has no values, whatever the other fields hold', (_name, wrong) => {
  expect(valuesOf({ ...typed, reps: '12', bands: [1], ...wrong }, all, 'metric')).toBeUndefined()
})

test('an assisted set has values once its bands, or none, are picked', () => {
  const pullUps: SetFields = { ...none, bands: true, assisted: true }
  expect(valuesOf({ ...typed, reps: '5', bands: undefined }, pullUps, 'metric')).toBeUndefined()
  expect(valuesOf({ ...typed, reps: '5', bands: null }, pullUps, 'metric')).toEqual(set({ reps: 5 }))
  expect(valuesOf({ ...typed, reps: '5', bands: [1] }, pullUps, 'metric')).toEqual(set({ reps: 5, bands: [1] }))
})

test('what the exercise has no field for is not read: nothing for a new set, as it was for one stored', () => {
  const reps = { ...none }
  const left = { reps: '10', easier: 'x', timed: 'x', kg: 'x', bands: [1] }
  expect(valuesOf(left, reps, 'metric')).toEqual(set({ reps: 10 }))
  const stored = set({ reps: 8, easierReps: 3, timedReps: 5, weightKg: 20, bands: [2] })
  expect(valuesOf(left, reps, 'metric', stored)).toEqual({ ...stored, reps: 10 })
})

test('values changed elsewhere show in their fields; the others keep what is typed', () => {
  const before = set({ reps: 12, weightKg: 20, bands: [1] })
  const typing = { ...typedOf(before, 'metric'), kg: '22,' }
  expect(followed(typing, before, set({ reps: 10, weightKg: 20, bands: [1, 2] }), 'metric')).toEqual({ ...typing, reps: '10', bands: [1, 2] })
  expect(followed(typing, before, { ...before, bands: [1] }, 'metric')).toEqual(typing) // the same bands, a new list
  expect(followed(typing, before, { ...before, weightKg: 25 }, 'metric').kg).toBe('25')
})

test('no bands and an empty list are the same', () => {
  expect(sameValues(set({ reps: 5, bands: [] }), set({ reps: 5 }))).toBe(true)
  expect(sameValues(set({ bands: [1] }), set({ bands: [1, 1] }))).toBe(false)
})
