import { percentOfBody, progressionHint, repRange } from './progression.ts'
import type { SetDetail } from './types.ts'

const sets = (...list: [number | null, number | null][]): SetDetail[] =>
  list.map(([reps, weightKg], i) => ({ setNumber: i + 1, reps, weightKg, easierReps: null, timedReps: null }))
const entry = (reps: string, details: SetDetail[], rpe: number | null = null) => ({
  reps,
  previous: { date: '2026-11-20', details, rpe },
})

test('reads the planned range from the start of the reps text', () => {
  expect(repRange('4–8')).toEqual({ min: 4, max: 8 })
  expect(repRange('8-12 per leg')).toEqual({ min: 8, max: 12 })
  expect(repRange('10 s, 3 min rest')).toEqual({ min: 10, max: 10 })
  expect(repRange('hold')).toBeNull()
  expect(repRange('~10 min, 10 s on / 20 s off')).toBeNull()
  expect(repRange('8–4')).toBeNull()
  expect(repRange('1–3')).toEqual({ min: 1, max: 3 })
  expect(repRange('0–5')).toBeNull()
})

test('every set at the top of the range: more weight, 2.5 kg (1 kg on light loads)', () => {
  expect(progressionHint(entry('5–8', sets([12, 38], [12, 38], [9, 38])), 'reps', 'weighted')).toEqual({
    kind: 'heavier',
    kg: 40.5,
    text: 'Every set reached 5–8 reps last time: go up to 40.5 kg.',
  })
  expect(progressionHint(entry('8–12', sets([12, 4])), 'reps', 'weighted')).toMatchObject({ kind: 'heavier', kg: 5 })
  expect(progressionHint(entry('8–12', sets([12, 38], [12, 40])), 'reps', 'weighted')).toMatchObject({ kind: 'heavier', kg: 42.5 }) // from the heaviest
  expect(progressionHint(entry('10 s', sets([10, 25], [11, 25])), 'seconds', 'weighted')).toMatchObject({
    kind: 'heavier',
    kg: 27.5,
    text: expect.stringContaining('10 s'),
  })
})

test('a set below the range: stay', () => {
  expect(progressionHint(entry('4–8', sets([3, 27], [3, 27])), 'reps', 'weighted')).toEqual({
    kind: 'stay',
    text: 'Below 4–8 reps last time (3 reps): stay at 27 kg until every set gets 4.',
  })
  expect(progressionHint(entry('10 s', sets([9, 25], [7, 25])), 'seconds', 'weighted')?.text).toBe(
    'Below 10 s last time (7 s): stay at 25 kg until every set gets 10.',
  )
  expect(progressionHint(entry('4–8', sets([3, 22.25])), 'reps', 'weighted')?.text).toBe(
    'Below 4–8 reps last time (3 reps): stay at 22.25 kg until every set gets 4.',
  )
  expect(progressionHint(entry('4–8', sets([3, null], [5, null])), 'reps', 'amount')).toEqual({
    kind: 'stay',
    text: 'Below 4–8 reps last time (3 reps): stay until every set gets 4.',
  })
})

test('in the range: one more rep', () => {
  expect(progressionHint(entry('4–8', sets([6, 20], [8, 20])), 'reps', 'weighted')).toEqual({
    kind: 'more',
    text: 'In 4–8 reps: aim for one more rep per set than last time.',
  })
})

test('without kg: a harder variation, and a nudge when far above the plan', () => {
  expect(progressionHint(entry('4–8', sets([8, null], [9, null])), 'reps', 'amount')?.text).toBe(
    'Every set reached 4–8 reps last time: add weight or a harder variation.',
  )
  expect(progressionHint(entry('4–8', sets([15, null], [13, null])), 'reps', 'amount')?.text).toContain('well above the plan')
  // A weighted exercise done without kg last time: the same.
  expect(progressionHint(entry('4–8', sets([8, null], [9, null])), 'reps', 'weighted')).toEqual({
    kind: 'harder',
    text: 'Every set reached 4–8 reps last time: add weight or a harder variation.',
  })
})

test('a hard last time (RPE 9+) repeats before going up', () => {
  expect(progressionHint(entry('5–8', sets([8, 38]), 9), 'reps', 'weighted')).toMatchObject({ kind: 'repeat' })
  expect(progressionHint(entry('5–8', sets([8, 38]), 8), 'reps', 'weighted')).toMatchObject({ kind: 'heavier' })
})

test('no hint without a range, a last time with reps, or for exercises that only count sets', () => {
  expect(progressionHint(entry('hold', sets([30, null])), 'seconds', 'amount')).toBeNull()
  expect(progressionHint(entry('4–8', sets([null, 20])), 'reps', 'weighted')).toBeNull()
  expect(progressionHint({ reps: '4–8', previous: null }, 'reps', 'weighted')).toBeNull()
  expect(progressionHint(entry('4–8', sets([8, null])), 'reps', 'sets')).toBeNull()
})

test('% of body weight: body plus kg over body', () => {
  expect(percentOfBody(25, 80)).toBe(131)
  expect(percentOfBody(-20, 80)).toBe(75) // assisted
  expect(percentOfBody(12.5, 75)).toBe(117) // 116.7
  expect(percentOfBody(null, 80)).toBeNull()
  expect(percentOfBody(25, null)).toBeNull()
})

describe('an exercise with a setting (pike push-ups: feet to hands, less is harder)', () => {
  const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const }
  const withSetting = (then: number | null, now: number | null, reps: number[]) => ({
    reps: '4–8',
    previous: { date: '2026-11-24', details: sets(...reps.map((n): [number, null] => [n, null])), rpe: null, setting: then },
    setting: now === null ? null : { value: now, since: now === then ? '2026-11-24' : '2026-12-08' },
  })

  test('the top of the range asks for a harder setting than last time', () => {
    expect(progressionHint(withSetting(60, 60, [8, 8]), 'reps', 'amount', feet)?.text).toBe(
      'Every set reached 4–8 reps last time: make it harder: feet to hands below 60 cm.',
    )
    expect(progressionHint(withSetting(null, null, [13, 12]), 'reps', 'amount', feet)?.text).toBe(
      'Every set reached 4–8 reps last time: make it harder (feet to hands: less is harder) (12+ reps, well above the plan: or update the plan).',
    )
    // With a step: the value to try, one step harder
    expect(progressionHint(withSetting(60, 60, [8, 8]), 'reps', 'amount', { ...feet, step: 5 })).toEqual({
      kind: 'setting',
      value: 55,
      text: 'Every set reached 4–8 reps last time: make it harder, try 55 cm.',
    })
    expect(progressionHint(withSetting(2, 2, [8, 8]), 'reps', 'amount', { name: 'Box', unit: '', harder: 'more', step: 0.5 })).toMatchObject({ value: 2.5 })
    // None noted last time: one step from today's; none at all: which way is harder
    expect(progressionHint(withSetting(null, 60, [8, 8]), 'reps', 'amount', { ...feet, step: 5 })).toMatchObject({ kind: 'setting', value: 55 })
    expect(progressionHint(withSetting(null, null, [8, 8]), 'reps', 'amount', { ...feet, step: 5 })).toEqual({
      kind: 'harder',
      text: 'Every set reached 4–8 reps last time: make it harder (feet to hands: less is harder).',
    })
  })

  test('a harder setting than last time starts the range again', () => {
    expect(progressionHint(withSetting(60, 55, [13, 12]), 'reps', 'amount', feet)).toEqual({
      kind: 'stay',
      text: 'Harder setting than last time (60 cm → 55 cm): fewer reps are fine, aim for 4–8 reps.',
    })
    // easier than last time, or no setting on the exercise: the usual hints
    expect(progressionHint(withSetting(55, 60, [6, 5]), 'reps', 'amount', feet)?.kind).toBe('more')
    expect(progressionHint(withSetting(60, 55, [6, 5]), 'reps', 'amount')?.kind).toBe('more')
  })
})
