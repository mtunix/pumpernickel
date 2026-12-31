import { percentOfBody, progressionHint } from './progression.ts'
import { repRange } from '../../shared/training/rules.ts'
import { getT, setLanguage } from '../i18n/index.ts'
import type { Exercise, SetDetail } from './types.ts'
import type { Band } from '../../shared/training/bands.ts'
import type { DaySkill } from '../../shared/training/skills/standing.ts'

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

test('one rep is a rep, not reps', () => {
  const said = (reps: string, last: number) => progressionHint(entry(reps, sets([last, null])), { exercise: { measure: 'reps', track: 'amount' } })?.text
  expect(said('1', 1)).toBe('Every set reached 1 rep last time: add weight or a harder variation.')
  expect(said('1–2', 1)).toBe('In 1–2 reps: aim for one more rep per set than last time.')
  expect(said('2–3', 1)).toBe('Below 2–3 reps last time (1 rep): stay until every set gets 2.')
})

test('every set at the top of the range: more weight, 2.5 kg (1 kg on light loads)', () => {
  expect(progressionHint(entry('5–8', sets([12, 38], [12, 38], [9, 38])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({
    kind: 'heavier',
    kg: 40.5,
    text: 'Every set reached 5–8 reps last time: go up to 40.5 kg.',
  })
  expect(progressionHint(entry('8–12', sets([12, 4])), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'heavier', kg: 5 })
  expect(progressionHint(entry('8–12', sets([12, 38], [12, 40])), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({
    kind: 'heavier',
    kg: 42.5,
  }) // from the heaviest
  expect(progressionHint(entry('10 s', sets([10, 25], [11, 25])), { exercise: { measure: 'seconds', track: 'weighted' } })).toMatchObject({
    kind: 'heavier',
    kg: 27.5,
    text: expect.stringContaining('10 s'),
  })
})

test('a set below the range: stay', () => {
  expect(progressionHint(entry('4–8', sets([3, 27], [3, 27])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({
    kind: 'stay',
    text: 'Below 4–8 reps last time (3 reps): stay at 27 kg until every set gets 4.',
  })
  expect(progressionHint(entry('10 s', sets([9, 25], [7, 25])), { exercise: { measure: 'seconds', track: 'weighted' } })?.text).toBe(
    'Below 10 s last time (7 s): stay at 25 kg until every set gets 10.',
  )
  expect(progressionHint(entry('4–8', sets([3, 22.25])), { exercise: { measure: 'reps', track: 'weighted' } })?.text).toBe(
    'Below 4–8 reps last time (3 reps): stay at 22.25 kg until every set gets 4.',
  )
  expect(progressionHint(entry('4–8', sets([3, null], [5, null])), { exercise: { measure: 'reps', track: 'amount' } })).toEqual({
    kind: 'stay',
    text: 'Below 4–8 reps last time (3 reps): stay until every set gets 4.',
  })
})

test('in the range: one more rep', () => {
  expect(progressionHint(entry('4–8', sets([6, 20], [8, 20])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({
    kind: 'more',
    text: 'In 4–8 reps: aim for one more rep per set than last time.',
  })
})

test('the harder variation is named when there is one to name', () => {
  const hint = (reps: number, track: 'amount' | 'bands', assisted = false) =>
    progressionHint(entry('4–8', sets([reps, null])), { exercise: { measure: 'reps', track, assisted }, harder: 'Archer push-up' })?.text
  expect(hint(8, 'amount')).toBe('Every set reached 4–8 reps last time: add weight or a harder variation, such as Archer push-up.')
  expect(hint(12, 'amount')).toBe(
    'Every set reached 4–8 reps last time: add weight or a harder variation, such as Archer push-up (12+ reps, well above the plan: or update the plan).',
  )
  expect(hint(8, 'bands', true)).toBe('Every set reached 4–8 reps last time without a band: try a harder variation, such as Archer push-up.')
  expect(hint(6, 'amount')).toBe('In 4–8 reps: aim for one more rep per set than last time.')
})

test('without kg: a harder variation, and a nudge when far above the plan', () => {
  expect(progressionHint(entry('4–8', sets([8, null], [9, null])), { exercise: { measure: 'reps', track: 'amount' } })?.text).toBe(
    'Every set reached 4–8 reps last time: add weight or a harder variation.',
  )
  expect(progressionHint(entry('4–8', sets([15, null], [13, null])), { exercise: { measure: 'reps', track: 'amount' } })?.text).toContain('well above the plan')
  // A weighted exercise done without kg last time: the same.
  expect(progressionHint(entry('4–8', sets([8, null], [9, null])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({
    kind: 'harder',
    text: 'Every set reached 4–8 reps last time: add weight or a harder variation.',
  })
})

test('a hard last time (RPE 9+) repeats before going up', () => {
  expect(progressionHint(entry('5–8', sets([8, 38]), 9), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'repeat' })
  expect(progressionHint(entry('5–8', sets([8, 38]), 8), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'heavier' })
})

describe('in a stall (no progress in 4 sessions or more)', () => {
  const stalled = (reps: string, details: SetDetail[], hard: boolean, rpe: number | null = null) => ({
    ...entry(reps, details, rpe),
    stall: { sessions: 4, since: '2026-10-23', hard },
  })

  test('that was hard, with kg: a lighter week at 90 %, in whole steps down from the heaviest set', () => {
    expect(progressionHint(stalled('5–8', sets([6, 40], [6, 41]), true), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({
      kind: 'lighter',
      kg: 36,
      text: 'Lighter week at 36 kg: no progress in 4 sessions, and they were hard.',
    })
    expect(progressionHint(stalled('5–8', sets([3, 40]), true), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({
      kind: 'lighter',
      kg: 35,
    }) // below the range too
    const red: Band = { id: 1, name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 1, archived: false }
    const both = sets([6, 60]).map((set) => ({ ...set, bands: [1] }))
    expect(progressionHint(stalled('5–8', both, true), { exercise: { measure: 'reps', track: 'weighted_bands' }, bands: [red] })?.text).toContain(
      'Lighter week at 55 kg with the same bands: ',
    )
  })

  test('with kg added to body weight: 90 % of both, without any added once none is left', () => {
    const hint = (kg: number, bodyKg: number | null, reps = 6) =>
      progressionHint(stalled('5–8', sets([reps, kg]), true), { exercise: { measure: 'reps', track: 'weighted', bodyweight: true }, bodyKg })
    expect(hint(20, 80)).toMatchObject({ kind: 'lighter', kg: 10 })
    expect(hint(-20, 80)).toMatchObject({ kind: 'lighter', kg: -25 })
    expect(hint(5, 80)).toEqual({
      kind: 'lighter',
      kg: null,
      text: 'Lighter week without added weight: no progress in 4 sessions, and they were hard.',
    })
    expect(hint(20, null)).toEqual({
      kind: 'lighter',
      text: 'Lighter week with clearly less added weight: no progress in 4 sessions, and they were hard.',
    })
    expect(hint(-20, null)).toMatchObject({ kind: 'variation' })
    expect(hint(2.5, 80)).toMatchObject({ kind: 'variation' }) // without it only 3 % less
  })

  test('every set at the top: the lighter week after hard sessions, else up, not once more', () => {
    expect(progressionHint(stalled('5–8', sets([8, 40]), true, 9), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({
      kind: 'lighter',
      kg: 35,
    })
    expect(progressionHint(stalled('5–8', sets([8, 40]), false, 9), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({
      kind: 'heavier',
      kg: 42.5,
    })
    expect(progressionHint(stalled('5–8', sets([8, null]), true, 9), { exercise: { measure: 'reps', track: 'amount' } })).toMatchObject({ kind: 'harder' }) // no kg to take off
  })

  test('a variation names the next harder one, but not when a set was below the range', () => {
    const hint = (reps: number) =>
      progressionHint(stalled('5–8', sets([8, null], [reps, null]), false), { exercise: { measure: 'reps', track: 'amount' }, harder: 'Archer push-up' })?.text
    expect(hint(5)).toBe('Try a variation, such as Archer push-up: no progress in 4 sessions.')
    expect(hint(4)).toBe('Try a variation: no progress in 4 sessions.')
    setLanguage('de-DE')
    expect(hint(5)).toBe('Probiere eine Variante, etwa Archer push-up: kein Fortschritt in 4 Trainings.')
  })

  test('held while losing weight: staying is the aim, not a variation; a hard one, the top reached or no such goal change nothing', () => {
    const held = (details: SetDetail[], hard = false, holding = true) => {
      const entry = stalled('5–8', details, hard)
      return { ...entry, stall: { ...entry.stall, holding } }
    }
    const text = 'Stay at 40 kg: held for 4 sessions, the aim while you lose weight.'
    expect(progressionHint(held(sets([8, 40], [6, 40])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({ kind: 'stay', text })
    expect(progressionHint(held(sets([3, 40])), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual({ kind: 'stay', text }) // below the range too
    expect(progressionHint(held(sets([6, null])), { exercise: { measure: 'reps', track: 'amount' }, harder: 'Archer push-up' })?.text).toBe(
      'Stay there: held for 4 sessions, the aim while you lose weight.',
    )
    expect(progressionHint(held(sets([6, 40]), true), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'lighter' })
    expect(progressionHint(held(sets([6, null]), true), { exercise: { measure: 'reps', track: 'amount' } })).toMatchObject({ kind: 'variation' })
    expect(progressionHint(held(sets([8, 40])), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'heavier', kg: 42.5 })
    expect(progressionHint(held(sets([6, 40]), false, false), { exercise: { measure: 'reps', track: 'weighted' } })).toMatchObject({ kind: 'variation' })
    setLanguage('de-DE')
    expect(progressionHint(held(sets([6, 40])), { exercise: { measure: 'reps', track: 'weighted' } })?.text).toBe(
      'Bleib bei 40 kg: seit 4 Trainings gehalten, beim Abnehmen das Ziel.',
    )
  })

  test('otherwise a variation, in place of one more rep and of staying only', () => {
    const variation = { kind: 'variation', text: 'Try a variation: no progress in 4 sessions.' }
    expect(progressionHint(stalled('5–8', sets([6, 40]), false), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual(variation)
    expect(progressionHint(stalled('5–8', sets([3, 40]), false), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual(variation)
    expect(progressionHint(stalled('5–8', sets([6, null]), true), { exercise: { measure: 'reps', track: 'amount' } })).toEqual(variation) // no kg to take off
    expect(progressionHint(stalled('5–8', sets([6, -20]), true), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual(variation) // help, not weight
    expect(progressionHint(stalled('5–8', sets([6, 3]), true), { exercise: { measure: 'reps', track: 'weighted' } })).toEqual(variation) // one step down is a third
    // not at a harder setting than last time, which starts anew
    const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const }
    const harder = stalled('5–8', sets([6, null]), false)
    expect(
      progressionHint(
        { ...harder, previous: { ...harder.previous, setting: 60 }, setting: { value: 55, since: '2026-11-27' } },
        { exercise: { measure: 'reps', track: 'amount', setting: feet } },
      ),
    ).toMatchObject({ kind: 'stay' })
  })
})

test('the lighter week: stay at its load, then back to the kg before it', () => {
  const hint = (lighterWeek: { kg: number | null; over: boolean } | null, kg: number | null = 35) =>
    progressionHint({ ...entry('5–8', sets([8, kg]), 7), lighterWeek }, { exercise: { measure: 'reps', track: 'weighted' } })
  expect(hint({ kg: 35, over: false })).toEqual({ kind: 'lighter', kg: 35, text: 'Lighter week: stay at 35 kg.' })
  expect(hint({ kg: null, over: false }, null)).toEqual({ kind: 'lighter', kg: null, text: 'Lighter week: stay without added weight.' })
  expect(hint({ kg: 40, over: true })).toEqual({ kind: 'back', kg: 40, text: 'Last time was the lighter week: back to 40 kg.' })
  expect(hint(null)).toMatchObject({ kind: 'heavier', kg: 37.5 })
})

test('no hint without a range, a last time with reps, or for exercises that only count sets', () => {
  expect(progressionHint(entry('hold', sets([30, null])), { exercise: { measure: 'seconds', track: 'amount' } })).toBeNull()
  expect(progressionHint(entry('4–8', sets([null, 20])), { exercise: { measure: 'reps', track: 'weighted' } })).toBeNull()
  expect(progressionHint({ reps: '4–8', previous: null }, { exercise: { measure: 'reps', track: 'weighted' } })).toBeNull()
  expect(progressionHint(entry('4–8', sets([8, null])), { exercise: { measure: 'reps', track: 'sets' } })).toBeNull()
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
    expect(progressionHint(withSetting(60, 60, [8, 8]), { exercise: { measure: 'reps', track: 'amount', setting: feet } })?.text).toBe(
      'Every set reached 4–8 reps last time: make it harder: feet to hands below 60 cm.',
    )
    expect(progressionHint(withSetting(null, null, [13, 12]), { exercise: { measure: 'reps', track: 'amount', setting: feet } })?.text).toBe(
      'Every set reached 4–8 reps last time: make it harder (feet to hands: less is harder) (12+ reps, well above the plan: or update the plan).',
    )
    // With a step: the value to try, one step harder
    expect(progressionHint(withSetting(60, 60, [8, 8]), { exercise: { measure: 'reps', track: 'amount', setting: { ...feet, step: 5 } } })).toEqual({
      kind: 'setting',
      value: 55,
      text: 'Every set reached 4–8 reps last time: make it harder, try 55 cm.',
    })
    expect(
      progressionHint(withSetting(2, 2, [8, 8]), {
        exercise: { measure: 'reps', track: 'amount', setting: { name: 'Box', unit: '', harder: 'more', step: 0.5 } },
      }),
    ).toMatchObject({ value: 2.5 })
    // A step that would go below 0 is none
    expect(progressionHint(withSetting(3, 3, [8, 8]), { exercise: { measure: 'reps', track: 'amount', setting: { ...feet, step: 5 } } })).toEqual({
      kind: 'harder',
      text: 'Every set reached 4–8 reps last time: make it harder: feet to hands below 3 cm.',
    })
    // None noted last time: one step from today's; none at all: which way is harder
    expect(progressionHint(withSetting(null, 60, [8, 8]), { exercise: { measure: 'reps', track: 'amount', setting: { ...feet, step: 5 } } })).toMatchObject({
      kind: 'setting',
      value: 55,
    })
    expect(progressionHint(withSetting(null, null, [8, 8]), { exercise: { measure: 'reps', track: 'amount', setting: { ...feet, step: 5 } } })).toEqual({
      kind: 'harder',
      text: 'Every set reached 4–8 reps last time: make it harder (feet to hands: less is harder).',
    })
  })

  test('a harder setting than last time starts the range again', () => {
    expect(progressionHint(withSetting(60, 55, [13, 12]), { exercise: { measure: 'reps', track: 'amount', setting: feet } })).toEqual({
      kind: 'stay',
      text: 'Harder setting than last time (60 cm → 55 cm): fewer reps are fine, aim for 4–8 reps.',
    })
    // easier than last time, or no setting on the exercise: the usual hints
    expect(progressionHint(withSetting(55, 60, [6, 5]), { exercise: { measure: 'reps', track: 'amount', setting: feet } })?.kind).toBe('more')
    expect(progressionHint(withSetting(60, 55, [6, 5]), { exercise: { measure: 'reps', track: 'amount' } })?.kind).toBe('more')
  })
})

describe('an exercise with bands', () => {
  const band = (id: number, name: string, minKg: number, maxKg: number, owned = 1, archived = false): Band => ({
    id,
    name,
    colour: 'red',
    minKg,
    maxKg,
    owned,
    archived,
  })
  // red 7–16 (middle 11.5, two of it), blue 11–23 (17), black 30 (archived): Red, Blue, Red + Red, Red + Blue, Red + Red + Blue
  const bands = [band(1, 'Red', 7, 16, 2), band(2, 'Blue', 11, 23), band(3, 'Black', 30, 30, 1, true)]
  const banded = (...list: [number | null, number[] | null][]): SetDetail[] =>
    list.map(([reps, ids], i) => ({ setNumber: i + 1, reps, weightKg: null, easierReps: null, timedReps: null, bands: ids }))
  const hint = (reps: string, details: SetDetail[], rpe: number | null = null, setting: Exercise['setting'] = null) =>
    progressionHint(entry(reps, details, rpe), { exercise: { measure: 'reps', track: 'bands', setting }, bands })

  test('every set at the top: go up to the next combination from the strongest last time, with its range', () => {
    expect(hint('8–12', banded([12, [1]], [12, [1, 1]]))).toEqual({
      kind: 'bands',
      bands: [1, 2],
      text: 'Every set reached 8–12 reps last time: go up to Red + Blue (18–39 kg).',
    })
    expect(progressionHint(entry('8–12', banded([12, [1, 1]])), { exercise: { measure: 'reps', track: 'bands' }, bands, units: 'imperial' })?.text).toBe(
      'Every set reached 8–12 reps last time: go up to Red + Blue (39.7–86 lb).',
    )
    expect(hint('8–12', banded([12, [3]]))).toMatchObject({ kind: 'bands', bands: [1, 1, 2] }) // black (archived) 30: up to 40
  })

  test('at the strongest bands they have: a harder variation, or the setting when the exercise has one', () => {
    expect(hint('8–12', banded([12, [1, 1, 2]]))).toEqual({
      kind: 'harder',
      text: 'Every set reached 8–12 reps last time with your strongest bands: try a harder variation.',
    })
    const feet = { name: 'Feet to hands', unit: 'cm', harder: 'less' as const }
    expect(hint('8–12', banded([12, [1, 1, 2]]), null, feet)?.text).toBe(
      'Every set reached 8–12 reps last time: make it harder (feet to hands: less is harder).',
    )
    expect(hint('8–12', banded([12, [1]]), null, feet)).toMatchObject({ kind: 'bands', bands: [2] }) // bands first, like kg
  })

  test('below the range: stay at those bands; in the range: one more rep; RPE 9+: repeat; none noted: as without kg', () => {
    expect(hint('8–12', banded([9, [1, 2]], [6, [1, 2]]))).toEqual({
      kind: 'stay',
      text: 'Below 8–12 reps last time (6 reps): stay at Red + Blue until every set gets 8.',
    })
    expect(hint('8–12', banded([10, [1, 2]]))).toMatchObject({ kind: 'more' })
    expect(hint('8–12', banded([12, [1, 2]]), 9)).toMatchObject({ kind: 'repeat' })
    expect(hint('8–12', banded([12, null]))?.text).toBe('Every set reached 8–12 reps last time: add weight or a harder variation.')
    expect(progressionHint(entry('8–12', banded([12, [1]])), { exercise: { measure: 'reps', track: 'bands' } })?.kind).toBe('harder') // bands not loaded: not known
  })

  const assisted = (details: SetDetail[], rpe: number | null = null, setting: Exercise['setting'] = null) =>
    progressionHint(entry('4–8', details, rpe), { exercise: { measure: 'reps', track: 'bands', setting, assisted: true }, bands })

  test('assisted, every set at the top: go down to the next weaker bands from the least help last time, at last to none', () => {
    expect(assisted(banded([8, [1, 2]], [8, [1, 1]]))).toEqual({
      kind: 'bands',
      bands: [2],
      text: 'Every set reached 4–8 reps last time: less help, go down to Blue (11–23 kg).',
    })
    expect(assisted(banded([8, [1]]))).toEqual({ kind: 'bands', bands: [], text: 'Every set reached 4–8 reps last time: less help, do it without a band.' })
  })

  test('assisted, without a band at the top: a harder variation, or the setting when the exercise has one', () => {
    expect(assisted(banded([8, [1]], [8, null]))).toEqual({
      kind: 'harder',
      text: 'Every set reached 4–8 reps last time without a band: try a harder variation.',
    })
    const box = { name: 'Box', unit: 'cm', harder: 'less' as const }
    expect(assisted(banded([8, null]), null, box)?.text).toBe('Every set reached 4–8 reps last time: make it harder (box: less is harder).')
  })

  test('assisted, from a set helped by a negative kg: the strongest bands with less help; without any, no band', () => {
    const noted = (reps: number, weightKg: number) => [{ ...banded([reps, null])[0], weightKg }]
    expect(assisted(noted(8, -20))).toMatchObject({ kind: 'bands', bands: [2] }) // blue 17, below 20
    expect(assisted(noted(8, -5))).toMatchObject({ kind: 'bands', bands: [] })
    expect(assisted(noted(3, -20))?.text).toBe('Below 4–8 reps last time (3 reps): stay at −20 kg until every set gets 4.')
  })

  test('assisted, below the range: stay at those bands; in the range: one more rep; RPE 9+: repeat', () => {
    expect(assisted(banded([6, [1, 2]], [3, [1]]))?.text).toBe('Below 4–8 reps last time (3 reps): stay at Red until every set gets 4.')
    expect(assisted(banded([3, null]))?.text).toBe('Below 4–8 reps last time (3 reps): stay until every set gets 4.')
    expect(assisted(banded([6, [1]]))).toMatchObject({ kind: 'more' })
    expect(assisted(banded([8, [1]]), 9)).toMatchObject({ kind: 'repeat' })
  })
})

describe('an exercise with kg and bands', () => {
  const red: Band = { id: 1, name: 'Red', colour: 'red', minKg: 7, maxKg: 16, owned: 2, archived: false }
  const both = (...list: [number, number | null, number[] | null][]): SetDetail[] =>
    list.map(([reps, weightKg, bands], i) => ({ setNumber: i + 1, reps, weightKg, easierReps: null, timedReps: null, bands }))
  const hint = (details: SetDetail[]) => progressionHint(entry('4–6', details), { exercise: { measure: 'reps', track: 'weighted_bands' }, bands: [red] })

  test('every set at the top: more kg with the same bands, never other bands', () => {
    expect(hint(both([6, 57.5, [1]], [6, 60, [1]]))).toEqual({
      kind: 'heavier',
      kg: 62.5,
      text: 'Every set reached 4–6 reps last time: go up to 62.5 kg with the same bands.',
    })
    expect(hint(both([6, 60, null]))?.text).toBe('Every set reached 4–6 reps last time: go up to 62.5 kg.')
    expect(hint(both([6, null, [1]]))).toMatchObject({ kind: 'harder' }) // no kg to go up from
  })

  test('below the range: stay at the kg, with the same bands', () => {
    expect(hint(both([5, 60, [1]], [3, 60, [1]]))?.text).toBe('Below 4–6 reps last time (3 reps): stay at 60 kg with the same bands until every set gets 4.')
  })
})

describe('a step of a skill followed (tuck front lever, 3 × 15 s)', () => {
  const skill = (standing: DaySkill['standing'], upTo = 15): DaySkill => ({
    id: 'front-lever',
    standing,
    to: standing === 'back' ? ['tuck-front-lever'] : standing ? ['advanced-tuck-front-lever'] : [],
    upTo,
    goalReached: false,
    next: [],
  })
  type Entry = Parameters<typeof progressionHint>[0]
  const held = (reps: string, seconds: number[], step: DaySkill | undefined, more: Partial<Entry> = {}, rpe: number | null = null): Entry => ({
    ...entry(reps, sets(...seconds.map((s): [number, null] => [s, null])), rpe),
    skill: step,
    ...more,
  })
  /** On 27 November, a week after last time. */
  const hint = (day: Entry, setting: Exercise['setting'] = null, exercise = 'tuck-front-lever', date = '2026-11-27') =>
    progressionHint(day, { exercise: { measure: 'seconds', track: 'amount', setting, libraryId: exercise }, date, harder: 'Straddle front lever' })
  const stall = { sessions: 4, since: '2026-11-01', hard: false }
  const height = { name: 'Feet height', unit: 'cm', harder: 'less' as const, step: 5 }
  const nextStep = {
    kind: 'nextStep',
    skill: 'front-lever',
    to: ['advanced-tuck-front-lever'],
    text: 'Ready for the next step: Advanced tuck front lever. You reached the target twice in a row.',
  }
  const stepBack = {
    kind: 'stepBack',
    skill: 'front-lever',
    to: ['tuck-front-lever'],
    text: 'Maybe a step back: Tuck front lever. The last two sessions were far from the target.',
  }

  test('ready: the next step, two to choose from by both names; back: the step before', () => {
    expect(hint(held('9–15 s', [15, 15, 15], skill('ready')))).toEqual(nextStep)
    expect(hint(held('9–15 s', [3, 3], skill('back')))).toEqual(stepBack)
    const two = { ...skill('ready'), to: ['one-leg-front-lever', 'straddle-front-lever'] }
    expect(hint(held('8–12 s', [12], two))?.text).toContain('One-leg front lever or Straddle front lever')
  })

  test('without a planned range (an extra) too; nothing else is said there', () => {
    for (const reps of ['', 'hold']) {
      expect(hint(held(reps, [15, 15, 15], skill('ready')))).toEqual(nextStep)
      expect(hint(held(reps, [3, 3], skill('back')))).toEqual(stepBack)
      expect(hint(held(reps, [15, 15, 15], skill('once')))).toBeNull()
      expect(hint(held(reps, [15, 15, 15], skill(null)))).toBeNull()
    }
  })

  test('before a stall, a set below the range, a hard last time and a harder setting to try', () => {
    for (const [standing, expected] of [
      ['ready', nextStep],
      ['back', stepBack],
    ] as const) {
      expect(hint(held('9–15 s', [15, 9], skill(standing), { stall }))).toEqual(expected)
      expect(hint(held('9–15 s', [15, 3], skill(standing)))).toEqual(expected)
      expect(hint(held('9–15 s', [15, 15], skill(standing), {}, 9))).toEqual(expected)
      expect(hint(held('9–15 s', [15, 15], skill(standing), { setting: { value: 60, since: '2026-11-01' } }), height)).toEqual(expected)
    }
  })

  test('after a harder setting than last time and the lighter week', () => {
    const harderSet = { previous: { date: '2026-11-20', details: sets([15, null]), setting: 60 }, setting: { value: 55, since: '2026-11-27' } }
    expect(hint(held('9–15 s', [15], skill('ready'), harderSet), height)).toMatchObject({ kind: 'stay', text: expect.stringContaining('Harder setting') })
    expect(hint(held('', [15], skill('ready'), harderSet), height)).toBeNull()

    const lighter = (over: boolean) => held('9–15 s', [15], skill('ready'), { lighterWeek: { kg: 5, over } })
    expect(progressionHint(lighter(false), { exercise: { measure: 'seconds', track: 'weighted' } })).toMatchObject({ kind: 'lighter' })
    expect(progressionHint(lighter(true), { exercise: { measure: 'seconds', track: 'weighted' } })).toMatchObject({ kind: 'back', kg: 5 })
    expect(progressionHint({ ...lighter(false), reps: '' }, { exercise: { measure: 'seconds', track: 'weighted' } })).toBeNull()
    // Without kg there is no lighter week.
    expect(hint(lighter(false))).toEqual(nextStep)
  })

  test('the top of the plan below the target: up to the target first, instead of a harder variation', () => {
    const upTo = { kind: 'more', text: 'Every set reached 5–8 s last time: now go up to 15\u00a0s, the target of this step.' }
    expect(hint(held('5–8 s', [8, 8, 9], skill(null)))).toEqual(upTo)
  })

  test('more is asked than the target (a wider plan, or the next step was too hard before): up to that, not called the target', () => {
    const upTo = { kind: 'more', text: 'Every set reached 9–15 s last time: now go up to 18\u00a0s before the next step.' }
    expect(hint(held('9–15 s', [15, 15, 15], skill(null, 18)))).toEqual(upTo)
  })

  test('at the target with no next step due (it is planned, or was left again): to stay with it, never a harder variation', () => {
    const stay = { kind: 'stay', text: 'This step’s target is 3\u00a0×\u00a015\u00a0s: stay with it.' }
    for (const seconds of [
      [15, 15, 15],
      [20, 19, 19],
      [15], // too few sets to have reached it
    ]) {
      expect(hint(held('9–15 s', seconds, skill(null)))).toEqual(stay)
      expect(hint(held('9–15 s', seconds, skill(null), { stall }))).toEqual(stay)
    }
    // The way of its own setting stays.
    expect(hint(held('9–15 s', [15, 15, 15], skill(null), { setting: { value: 60, since: '2026-11-01' } }), height)).toMatchObject({
      kind: 'setting',
      value: 55,
    })
    expect(hint(held('9–15 s', [15, 15, 15], skill(null)), height)?.text).toBe(
      'Every set reached 9–15 s last time: make it harder (feet height: less is harder).',
    )
  })

  test('at the target three weeks ago or longer: to see whether it still goes', () => {
    const longAgo = { kind: 'repeat', text: 'You reached the target, but three weeks ago or more: see if you can still do it.' }
    const day = held('9–15 s', [15, 15, 15], skill(null)) // (on 20 November)
    expect(hint(day, null, 'tuck-front-lever', '2026-12-11')).toEqual(longAgo)
    expect(hint(day, null, 'tuck-front-lever', '2026-12-10')).toMatchObject({ kind: 'stay' })
    // Not reached with too few sets, or with help.
    expect(hint(held('9–15 s', [15], skill(null)), null, 'tuck-front-lever', '2026-12-11')).toMatchObject({ kind: 'stay' })
    const helped = { ...day, previous: { ...day.previous!, details: sets([15, -10], [15, -10], [15, -10]) } }
    expect(hint(helped, null, 'tuck-front-lever', '2026-12-11')).toMatchObject({ kind: 'stay' })
  })

  test('at the goal: that it is reached, also after a break; with too few sets its target', () => {
    const reached = { kind: 'stay', text: 'Goal reached: Front lever. Keep it up.' }
    expect(hint(held('3–5 s', [5], skill(null, 5)), null, 'front-lever')).toEqual(reached)
    expect(hint(held('3–5 s', [6], skill(null, 5)), null, 'front-lever', '2027-01-20')).toEqual(reached)
    const pushUp = { ...skill(null, 5), id: 'one-arm-push-up' }
    const last = (sets: number) =>
      progressionHint(held('3–5', Array(sets).fill(5), pushUp), {
        exercise: { measure: 'reps', track: 'amount', libraryId: 'one-arm-push-up' },
        date: '2026-11-27',
      })
    expect(last(3)?.text).toBe('Goal reached: One-arm push-up. Keep it up.')
    expect(last(1)?.text).toBe('This step’s target is 3\u00a0×\u00a05 per side: stay with it.')
  })

  test('at a goal: those that build on it and are not reached yet are next, as the server says', () => {
    const atGoal = (next: string[] | undefined, amounts = [8, 8, 8]) => {
      const { next: _, ...step } = skill(null, 8)
      const day = held('5–8', amounts, { ...step, id: 'pull-up', ...(next && { next }) } as DaySkill)
      return progressionHint(day, { exercise: { measure: 'reps', track: 'amount', libraryId: 'pull-up' }, date: '2026-11-27' })
    }
    expect(atGoal(['one-arm-pull-up', 'muscle-up', 'front-lever'])).toEqual({
      kind: 'stay',
      text: 'Goal reached: Pull-up. Next, for example: One-arm pull-up or Bar muscle-up.',
    })
    expect(atGoal(['front-lever'])?.text).toBe('Goal reached: Pull-up. Next: Front lever.')
    expect(atGoal([])?.text).toBe('Goal reached: Pull-up. Keep it up.')
    expect(atGoal(undefined)?.text).toBe('Goal reached: Pull-up. Keep it up.') // a day saved on the phone before the server said so
    expect(atGoal([], [8])?.text).toBe('This step’s target is 3\u00a0×\u00a08: stay with it.')
    const texts = (language: 'en-GB' | 'de-DE') => {
      setLanguage(language)
      const { goalReached } = getT().sets.hint
      return [goalReached('A', '', false), goalReached('A', 'B', false), goalReached('A', 'B or C', true)]
    }
    expect(texts('en-GB')).toEqual(['Goal reached: A. Keep it up.', 'Goal reached: A. Next: B.', 'Goal reached: A. Next, for example: B or C.'])
    expect(texts('de-DE')).toEqual([
      'Ziel erreicht: A. Bleib dran.',
      'Ziel erreicht: A. Als Nächstes: B.',
      'Ziel erreicht: A. Als Nächstes zum Beispiel: B or C.',
    ])
    setLanguage('en-GB')
  })

  /** Three weeks of push-ups or so, planned as said. */
  const inReps = (exercise: string, id: string, planned: [sets: string, reps: string], amounts: number[], more: Partial<DaySkill> = {}) => {
    const top = Number(planned[1].split('–').at(-1))
    const day = { ...held(planned[1], amounts, { ...skill(null, Math.max(8, top)), id, ...more }), sets: planned[0] }
    return progressionHint(day, { exercise: { measure: 'reps', track: 'amount', libraryId: exercise }, date: '2026-11-27', harder: 'Negative pull-up' })?.text
  }

  test('reached by the sets planned, as the page has it: two of 10–20 push-ups are the goal of 3 × 8', () => {
    const pushUps = (sets: string, amounts: number[]) => inReps('push-up', 'push-up', [sets, '10–20'], amounts)
    const [reached, stay] = ['Goal reached: Push-up. Keep it up.', 'This step’s target is 3\u00a0×\u00a08: stay with it.']
    expect([pushUps('2', [20, 20]), pushUps('2–3', [20, 20]), pushUps('3', [20, 20]), pushUps('3', [20, 20, 20])]).toEqual([reached, reached, stay, reached])
    expect(pushUps('1', [20])).toBe(stay) // never fewer than two
  })

  test('a goal reached lately is not led back: an easier step has the hint of any exercise, the goal says it is reached', () => {
    const warmUp = (goalReached: boolean) => inReps('scapular-pull-up', 'pull-up', ['3', '3–5'], [5, 5, 5], { goalReached })
    expect(warmUp(false)).toBe('Every set reached 3–5 reps last time: now go up to 8, the target of this step.')
    expect(warmUp(true)).toBe('Every set reached 3–5 reps last time: add weight or a harder variation, such as Negative pull-up.')
    // Pull-ups 3 × 3–5 beside weighted ones that reached the goal.
    const pullUps = (goalReached: boolean) => inReps('pull-up', 'pull-up', ['3', '3–5'], [5, 5, 5], { goalReached })
    expect(pullUps(false)).toBe('Every set reached 3–5 reps last time: now go up to 8, the target of this step.')
    expect(pullUps(true)).toBe('Goal reached: Pull-up. Keep it up.')
    // Too hard since: back, as the server says.
    const back = { goalReached: true, standing: 'back', to: ['negative-pull-up'] } as const
    expect(inReps('pull-up', 'pull-up', ['3', '3–5'], [1, 1], { ...back, to: [...back.to] })).toMatch(/^Maybe a step back: Negative pull-up\./)
  })

  test('the target reached once: once more, also with one more set that wasn’t', () => {
    const once = { kind: 'repeat', text: 'Target reached: do that once more, then the next step is yours.' }
    expect(hint(held('9–15 s', [15, 15, 15], skill('once')))).toEqual(once)
    expect(hint(held('5–8 s', [15, 15, 15, 9], skill('once')))).toEqual(once)
  })

  test('a step done with bands: weaker ones first, and with the weakest at the target the next step, not “no band”', () => {
    const ladder: Band[] = [
      { id: 1, name: 'Red', colour: 'red', minKg: 7, maxKg: 16, archived: false, owned: 1 },
      { id: 2, name: 'Blue', colour: 'blue', minKg: 11, maxKg: 23, archived: false, owned: 1 },
    ]
    const day = (standing: DaySkill['standing'], reps: number, band: number | null, rpe: number | null = null, upTo = 8): Entry => {
      const details = [1, 2, 3].map((setNumber) => ({ setNumber, reps, weightKg: null, easierReps: null, timedReps: null, bands: band ? [band] : null }))
      return { ...entry('5–8', details, rpe), skill: { ...skill(standing, upTo), id: 'pull-up', to: standing ? ['pull-up'] : [] } }
    }
    const said = (...args: Parameters<typeof day>) =>
      progressionHint(day(...args), {
        exercise: { measure: 'reps', track: 'bands', assisted: true, libraryId: 'band-assisted-pull-up' },
        date: '2026-11-27',
        bands: ladder,
      })
    expect(said('once', 8, 2)).toMatchObject({ kind: 'bands', bands: [1] })
    expect(said('ready', 8, 2)).toMatchObject({ kind: 'bands', bands: [1] })
    expect(said('ready', 8, 2, 9)).toMatchObject({ kind: 'repeat' }) // as without a skill
    expect(said('once', 8, 1)).toMatchObject({ kind: 'repeat', text: 'Target reached: do that once more, then the next step is yours.' })
    expect(said('ready', 8, 1)).toMatchObject({ kind: 'nextStep', to: ['pull-up'] })
    expect(said('ready', 8, null)).toMatchObject({ kind: 'nextStep' })
    expect(said(null, 8, 1, null, 10)).toMatchObject({ kind: 'more' }) // back from the pull-up: 10 are asked now
    expect(said(null, 8, 1)?.text).toBe('This step’s target is 3\u00a0×\u00a08: stay with it.') // the pull-up is planned already
    // Bands that help an exercise that isn't done with them by itself: without them is the way on, as ever.
    const helped = progressionHint(day(null, 8, 1), {
      exercise: { measure: 'reps', track: 'bands', assisted: true, libraryId: 'pull-up' },
      date: '2026-11-27',
      bands: ladder,
    })
    expect(helped).toMatchObject({ kind: 'bands', bands: [] })
  })

  test('up to the target and once more come after everything as without a skill', () => {
    for (const step of [skill('once'), skill(null)]) {
      const plain = (day: Entry, setting: Exercise['setting'] = null) => {
        const { skill: _, ...without } = day
        expect(hint(day, setting)).toEqual(hint(without, setting))
        return hint(day, setting)?.kind
      }
      expect(plain(held('5–8 s', [8, 4], step))).toBe('stay')
      expect(plain(held('5–8 s', [8, 7], step))).toBe('more')
      expect(plain(held('5–8 s', [8, 7], step, { stall }))).toBe('variation')
      expect(plain(held('5–8 s', [8, 8], step, {}, 9))).toBe('repeat')
      expect(plain(held('5–8 s', [8, 8], step, { setting: { value: 60, since: '2026-11-01' } }), height)).toBe('setting')
      const withKg = { ...held('5–8 s', [], step), previous: { date: '2026-11-20', details: sets([8, 5]) } }
      expect(progressionHint(withKg, { exercise: { measure: 'seconds', track: 'weighted' } })).toMatchObject({ kind: 'heavier', kg: 6 })
      // A setting that goes no further asks for a harder variation in other words: the target comes first there too.
      expect(hint(held('5–8 s', [8, 8], step), { ...height, step: null })?.kind).toBe(step.standing === 'once' ? 'repeat' : 'more')
    }
  })

  test('in German', () => {
    setLanguage('de-DE')
    expect(hint(held('9–15 s', [15], skill('ready')))?.text).toBe(
      'Bereit für den nächsten Schritt: Advanced Tuck Front Lever. Du hast den Zielwert zweimal hintereinander erreicht.',
    )
    expect(hint(held('5–8 s', [8], skill(null)))?.text).toBe(
      'Letztes Mal hat jeder Satz 5–8 s geschafft: steigere dich auf 15\u00a0s, den Zielwert dieses Schritts.',
    )
    expect(hint(held('5–8 s', [8], skill(null, 18)))?.text).toBe(
      'Letztes Mal hat jeder Satz 5–8 s geschafft: steigere dich vor dem nächsten Schritt noch auf 18\u00a0s.',
    )
    expect(hint(held('9–15 s', [15, 15, 15], skill('once')))?.text).toBe('Zielwert erreicht: Schaff das noch einmal, dann ist der nächste Schritt dran.')
    expect(hint(held('9–15 s', [15, 15, 15], skill(null)))?.text).toBe('Der Zielwert dieses Schritts ist 3\u00a0×\u00a015\u00a0s: Bleib dabei.')
    expect(hint(held('3–5 s', [5], skill(null, 5)), null, 'front-lever')?.text).toBe('Ziel erreicht: Front Lever. Bleib dran.')
  })
})
