import {
  beats,
  bestOf,
  detailsWithin,
  exerciseNameProblem,
  isDone,
  isKg,
  isReps,
  isSetting,
  isSettingValue,
  isTimer,
  newRecord,
  type Ranking,
  nextHarder,
  settingValueText,
  setValuesOf,
  withSetDetail,
} from './rules.ts'

const set = (setNumber: number, reps: number | null, weightKg: number | null = null, easierReps: number | null = null, timedReps: number | null = null) => ({
  setNumber,
  reps,
  weightKg,
  easierReps,
  timedReps,
})

test('noting a set replaces it, nothing noted removes it, sorted by set', () => {
  expect(withSetDetail([set(2, 10)], 3, set(1, 12))).toEqual([set(1, 12), set(2, 10)])
  expect(withSetDetail([set(1, 12), set(2, 10)], 3, set(2, 8, 20))).toEqual([set(1, 12), set(2, 8, 20)])
  expect(withSetDetail([set(1, 12), set(2, 10)], 3, set(1, null))).toEqual([set(2, 10)])
  expect(withSetDetail([], 3, set(1, null, null, 4))).toEqual([set(1, null, null, 4)]) // only the easier reps noted
  expect(withSetDetail([], 3, set(1, null, null, null, 12))).toEqual([set(1, null, null, null, 12)]) // only the reps in the time
})

test('a set with only its bands noted keeps them, like kg alone; an empty list is none', () => {
  const banded = { ...set(1, null), bands: [2, 5] }
  expect(withSetDetail([], 3, banded)).toEqual([banded])
  expect(withSetDetail([banded], 3, { ...set(1, null), bands: [] })).toEqual([])
  expect(withSetDetail([banded], 3, { ...set(1, null), bands: null })).toEqual([])
  expect(bestOf([set(1, null), banded])).toBe(banded)
})

test('the values of a set out of a larger row: what is missing is null, nothing else comes along', () => {
  const nothing = { reps: null, weightKg: null, easierReps: null, timedReps: null, bands: null }
  expect(setValuesOf({})).toStrictEqual(nothing)
  // as a day saved on the phone before sets had reps in the time and bands
  expect(setValuesOf({ setNumber: 2, date: '2026-11-20', reps: 0, weightKg: 20, easierReps: undefined } as object)).toStrictEqual({
    ...nothing,
    reps: 0,
    weightKg: 20,
  })
})

test('a set that is not done keeps no details (a late write after taking it back)', () => {
  expect(withSetDetail([set(1, 12)], 1, set(2, 10))).toEqual([set(1, 12)])
  expect(withSetDetail([], 0, set(0, 10))).toEqual([])
  expect(withSetDetail([], 3, set(3, 8))).toEqual([set(3, 8)]) // the last set done
})

test('taking sets back drops their details', () => {
  expect(detailsWithin([set(1, 12), set(2, 10), set(3, 8)], 1)).toEqual([set(1, 12)])
})

test('done at the lower end of the planned sets; what a set may hold', () => {
  expect(isDone(5, '5–6')).toBe(true)
  expect(isDone(4, '5–6')).toBe(false)
  expect(isDone(1, '')).toBe(true)
  expect(isDone(0, '')).toBe(false) // without a number one set counts
  expect([isReps(null), isReps(0), isReps(12), isReps(9999), isReps(12.5), isReps(-1), isReps(10000)]).toEqual([true, true, true, true, false, false, false])
  expect([isKg(null), isKg(-500), isKg(22.5), isKg(1000), isKg(-500.5), isKg(1000.5), isKg('5')]).toEqual([true, true, true, true, false, false, false])
})

test('records with bands: the stronger combination wins, then the higher upper ends, then reps; without the bands, as before', () => {
  const bands = [
    { id: 1, minKg: 7, maxKg: 16 }, // red: middle 11.5
    { id: 2, minKg: 11, maxKg: 23 }, // blue: middle 17
    { id: 3, minKg: 13, maxKg: 21 }, // green: middle 17, as blue, but a lower upper end
  ]
  const ranking: Ranking = { harder: null, order: 'strongest first', bands }
  const banded = (reps: number, ids: number[] | null, setting?: number) => ({ ...set(1, reps), bands: ids, setting })
  expect(beats(banded(5, [1, 2]), banded(12, [1, 1]), ranking)).toBe(true) // 28.5 beats 23
  expect(beats(banded(12, [1, 1]), banded(5, [1, 2]), ranking)).toBe(false)
  expect(beats(banded(8, [2]), banded(10, [3]), ranking)).toBe(true) // both 17: the upper end 23 beats 21
  expect(beats(banded(10, [1, 2]), banded(8, [2, 1]), ranking)).toBe(true) // the same: more reps
  expect(beats(banded(1, [1]), banded(20, null), ranking)).toBe(true) // none counts as 0
  expect(beats(banded(1, [9]), banded(2, null), ranking)).toBe(false) // a band not known counts as none
  expect(beats(banded(5, [1, 2], 50), banded(12, [1, 1], 40), { ...ranking, harder: 'less' })).toBe(false) // the harder setting first
  expect(beats(banded(5, [1, 2]), banded(12, [1, 1]))).toBe(false) // without the bands: by reps
  expect(bestOf([banded(12, [1]), banded(6, [1, 2]), banded(8, [1])], ranking)).toEqual(banded(6, [1, 2]))
  const day = [
    { ...banded(10, [1, 2]), setNumber: 1 },
    { ...banded(6, [2, 2]), setNumber: 2 },
  ]
  expect(newRecord(day, banded(15, [1, 2]), ranking)).toEqual(day[1]) // stronger than the record before
  expect(newRecord(day, banded(15, [1, 2]))).toBeNull() // without the bands: 10 reps don't beat 15
})

test('records of an assisted exercise: the least help wins, no band beats every combination, then reps', () => {
  const bands = [
    { id: 1, minKg: 7, maxKg: 16 }, // red: middle 11.5
    { id: 2, minKg: 11, maxKg: 23 }, // blue: middle 17
    { id: 3, minKg: 13, maxKg: 21 }, // green: middle 17, as blue, but a lower upper end
  ]
  const ranking: Ranking = { harder: null, order: 'least help first', bands }
  const banded = (reps: number, ids: number[] | null, setting?: number) => ({ ...set(1, reps), bands: ids, setting })
  const better = (a: ReturnType<typeof banded>, b: ReturnType<typeof banded>) => beats(a, b, ranking)
  expect(better(banded(4, [1]), banded(12, [2]))).toBe(true) // red helps less than blue
  expect(better(banded(12, [2]), banded(4, [1]))).toBe(false)
  expect(better(banded(1, null), banded(20, [1]))).toBe(true) // without a band
  expect(better(banded(1, []), banded(20, [1]))).toBe(true)
  expect(better(banded(20, [1]), banded(1, null))).toBe(false)
  expect(better(banded(4, [3]), banded(9, [2]))).toBe(true) // both 17: the lower upper end helps less
  expect(better(banded(9, [1]), banded(8, [1]))).toBe(true) // the same help: more reps
  expect(better(banded(9, null), banded(8, null))).toBe(true)
  expect(better(banded(9, [9]), banded(1, [1, 2]))).toBe(false) // a band not known never counts as no band
  expect(beats(banded(4, [2], 40), banded(4, null, 50), { ...ranking, harder: 'less' })).toBe(true) // the harder setting first
  expect(bestOf([banded(12, [2]), banded(5, [1]), banded(7, [1])], ranking)).toEqual(banded(7, [1]))
  const day = [banded(3, [1]), { ...banded(2, null), setNumber: 2 }]
  expect(newRecord(day, banded(15, [1]), ranking)).toEqual(day[1])
})

test('records of an assisted exercise: a negative kg is help, ranked among the bands by its amount; kg added change nothing', () => {
  const bands = [
    { id: 1, minKg: 7, maxKg: 16 }, // red: middle 11.5
    { id: 2, minKg: 11, maxKg: 23 }, // blue: middle 17
  ]
  const ranking: Ranking = { harder: null, order: 'least help first', bands }
  const helped = (reps: number, ids: number[] | null, weightKg: number | null = null) => ({ ...set(1, reps, weightKg), bands: ids })
  const better = (a: ReturnType<typeof helped>, b: ReturnType<typeof helped>) => beats(a, b, ranking)
  expect(better(helped(3, [2]), helped(8, null, -20))).toBe(true) // blue 17 helps less than 20 kg
  expect(better(helped(8, null, -20), helped(3, [2]))).toBe(false)
  expect(better(helped(1, null, -10), helped(8, [1]))).toBe(true)
  expect(better(helped(1, null), helped(8, null, -10))).toBe(true)
  expect(better(helped(1, null, 5), helped(2, null))).toBe(false) // without help both: more reps
  expect(better(helped(3, [1], 5), helped(2, [1]))).toBe(true)
  expect(better(helped(3, [1], -5), helped(2, [1]))).toBe(false)
})

test('records of an exercise with kg and bands: heavier wins, then the stronger bands, then more reps', () => {
  const bands = [
    { id: 1, minKg: 7, maxKg: 16 }, // red: middle 11.5
    { id: 2, minKg: 11, maxKg: 23 }, // blue: middle 17
  ]
  const ranking: Ranking = { harder: null, order: 'kg first', bands }
  const both = (reps: number, weightKg: number | null, ids: number[] | null) => ({ ...set(1, reps, weightKg), bands: ids })
  const better = (a: ReturnType<typeof both>, b: ReturnType<typeof both>) => beats(a, b, ranking)
  expect(better(both(3, 62.5, null), both(5, 60, [1, 2]))).toBe(true)
  expect(better(both(5, 60, [1, 2]), both(3, 62.5, null))).toBe(false)
  expect(better(both(3, 60, [2]), both(8, 60, [1]))).toBe(true)
  expect(better(both(6, 60, [1]), both(5, 60, [1]))).toBe(true)
  expect(bestOf([both(5, 60, [1]), both(4, 60, [2]), both(9, 40, [1, 2])], ranking)).toEqual(both(4, 60, [2]))
})

test('records: heavier beats more reps, no kg is bodyweight, the first of equals stays best', () => {
  expect(beats({ reps: 1, weightKg: 45, easierReps: null, timedReps: null }, { reps: 5, weightKg: 36, easierReps: null, timedReps: null })).toBe(true)
  expect(beats({ reps: 3, weightKg: 45, easierReps: null, timedReps: null }, { reps: 1, weightKg: 45, easierReps: null, timedReps: null })).toBe(true)
  expect(beats({ reps: 1, weightKg: 45, easierReps: null, timedReps: null }, { reps: 1, weightKg: 45, easierReps: null, timedReps: null })).toBe(false)
  expect(beats({ reps: 15, weightKg: null, easierReps: null, timedReps: null }, { reps: 12, weightKg: 0, easierReps: null, timedReps: null })).toBe(true)
  expect(beats({ reps: 20, weightKg: -10, easierReps: null, timedReps: null }, { reps: 3, weightKg: null, easierReps: null, timedReps: null })).toBe(false) // assisted
  // Pistols then box pistols: more pistols win, the box pistols only break a tie.
  expect(beats({ reps: 5, weightKg: null, easierReps: 2, timedReps: null }, { reps: 4, weightKg: null, easierReps: 4, timedReps: null })).toBe(true)
  expect(beats({ reps: 4, weightKg: null, easierReps: 5, timedReps: null }, { reps: 4, weightKg: null, easierReps: 4, timedReps: null })).toBe(true)
  expect(beats({ reps: 4, weightKg: null, easierReps: 4, timedReps: null }, { reps: 4, weightKg: null, easierReps: null, timedReps: null })).toBe(true)
  // Side plank hip dips: more dips in the time win, the seconds only break a tie.
  expect(beats({ reps: 30, weightKg: null, easierReps: null, timedReps: 12 }, { reps: 45, weightKg: null, easierReps: null, timedReps: 10 })).toBe(true)
  expect(beats({ reps: 50, weightKg: null, easierReps: null, timedReps: 10 }, { reps: 45, weightKg: null, easierReps: null, timedReps: 10 })).toBe(true)
  expect(beats({ reps: 60, weightKg: null, easierReps: null, timedReps: null }, { reps: 45, weightKg: null, easierReps: null, timedReps: 1 })).toBe(false)
  // Fewer at the same kg lose; one rep (or one in the time, or one easier rep) beats none noted.
  expect(beats(set(1, 3, 45), set(1, 5, 45))).toBe(false)
  expect(beats(set(1, 45, null, null, 10), set(1, 30, null, null, 12))).toBe(false)
  expect(beats(set(1, 4, null, 3), set(1, 4, null, 4))).toBe(false)
  expect(beats(set(1, 1, null, 4), set(1, null, null, 4))).toBe(true)
  expect(beats(set(1, null, null, 5), set(1, 1, null, 4))).toBe(false)
  expect(beats(set(1, 4, null, 1), set(1, 4))).toBe(true)
  expect(beats(set(1, 30, null, null, 1), set(1, 45))).toBe(true)
  const a = { setNumber: 1, reps: 3, weightKg: 27, easierReps: null, timedReps: null }
  const b = { setNumber: 2, reps: 3, weightKg: 27, easierReps: null, timedReps: null }
  expect(bestOf([{ setNumber: 3, reps: null, weightKg: null, easierReps: null, timedReps: null }, a, b])).toBe(a)
  expect(bestOf([])).toBeNull()
})

test('a new record is the best set of the day when it beats the best before; not on the first day', () => {
  const day = [
    { setNumber: 1, reps: 3, weightKg: 30, easierReps: null, timedReps: null },
    { setNumber: 2, reps: 1, weightKg: 40, easierReps: null, timedReps: null },
  ]
  expect(newRecord(day, { reps: 1, weightKg: 36, easierReps: null, timedReps: null })).toBe(day[1])
  expect(newRecord(day, { reps: 1, weightKg: 45, easierReps: null, timedReps: null })).toBeNull()
  expect(newRecord(day, null)).toBeNull()
})

test('a setting: a name of 1–40 and a unit of up to 12 characters (trimmed), which way is harder, a step above 0 up to 10,000', () => {
  const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' }
  const valid = [{}, { harder: 'more', unit: '' }, { step: null }, { step: 0.5 }, { step: 10_000 }, { name: 'A' }, { name: 'a'.repeat(40) }]
  for (const change of [...valid, { name: ` ${'a'.repeat(40)} ` }, { unit: ` ${'u'.repeat(12)} ` }])
    expect(isSetting({ ...feet, ...change }), JSON.stringify(change)).toBe(true)
  const invalid = [{ name: '  ' }, { name: 'a'.repeat(41) }, { unit: 'u'.repeat(13) }, { name: 5 }, { unit: null }, { harder: 'easier' }]
  for (const change of [...invalid, { step: 0 }, { step: 10_001 }, { step: '5' }]) expect(isSetting({ ...feet, ...change }), JSON.stringify(change)).toBe(false)
  expect(isSetting(null)).toBe(false)
  expect(isSetting('Feet to hands')).toBe(false)
})

test("a setting's next harder value is one step less or more (to 0.01, without float noise); none without a step", () => {
  const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const, step: 5 }
  const band = { name: 'Band', unit: 'kg', harder: 'more' as const, step: 0.1 }
  expect([nextHarder(60, feet), nextHarder(4.1, band), nextHarder(60, { ...feet, step: null })]).toEqual([55, 4.2, null]) // 4.1 + 0.1 = 4.199999999999999
  expect([nextHarder(5, feet), nextHarder(3, feet), nextHarder(0, feet), nextHarder(-5, feet)]).toEqual([0, null, null, -10]) // not below 0
})

test('a setting value in short: with its unit, else after its name', () => {
  expect(settingValueText(52.25, { name: 'Feet to hands', unit: 'cm', harder: 'less' })).toBe('52.25 cm')
  expect(settingValueText(3, { name: 'Level', unit: '', harder: 'more' })).toBe('Level 3')
})

test("a setting's value: a number up to ±100,000", () => {
  expect([55, -100_000, 100_000, 100_001, NaN, Infinity, '55'].map(isSettingValue)).toEqual([true, true, true, false, false, false, false])
})

test('a timer: whole seconds, a hang 1–3,600 (or none: counting up), 1–100 hangs a set, rests 0–3,600', () => {
  const repeaters = { work: 7, reps: 6, restRep: 3, restSet: 180 }
  for (const change of [{}, { work: null }, { work: 3600 }, { reps: 1, restRep: 0, restSet: 0 }, { reps: 100, restSet: 3600 }])
    expect(isTimer({ ...repeaters, ...change }), JSON.stringify(change)).toBe(true)
  const invalid = [
    { work: 0 },
    { work: 3601 },
    { work: 7.5 },
    { reps: 0 },
    { reps: 101 },
    { reps: 1.5 },
    { restRep: -1 },
    { restSet: 3601 },
    { restSet: '180' },
  ]
  for (const change of invalid) expect(isTimer({ ...repeaters, ...change }), JSON.stringify(change)).toBe(false)
  expect(isTimer(null)).toBe(false)
  expect(isTimer('fast')).toBe(false)
})

test.each([
  ['Dips', undefined],
  [` ${'N'.repeat(80)} `, undefined], // trimmed first
  ['N'.repeat(81), 'long'],
  ['', 'blank'],
  ['  ', 'blank'],
  [7, 'blank'], // no text
  [undefined, 'blank'],
])("an exercise's name %j: %s", (name, problem) => {
  expect(exerciseNameProblem(name)).toBe(problem)
})
