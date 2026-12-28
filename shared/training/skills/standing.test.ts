// What the Training day says of a step of a skill one follows: ready for the next, once more, better a step back, or
// nothing (docs/reference/how-it-counts.md, "Skills"; its worked examples are here).
import type { SetValues } from '../rules.ts'
import type { StallSession } from '../stall.ts'
import { daySkill, plannedReps } from './standing.ts'

const set = (reps: number | null, more: Partial<SetValues> = {}): SetValues => ({
  reps,
  weightKg: null,
  easierReps: null,
  timedReps: null,
  bands: null,
  ...more,
})
type Given = { date?: string; sets: SetValues[]; setting?: number; cutShort?: boolean }
/** Sessions on 5, 8, 12 and 15 October 2026, unless a date is given: amounts, or sets with more to them. */
const dates = ['2026-10-05', '2026-10-08', '2026-10-12', '2026-10-15']
const sessions = (...list: (number[] | Given)[]): StallSession[] =>
  list.map((given, i) => {
    const { date = dates[i], sets, setting = null, cutShort = false } = Array.isArray(given) ? { sets: given.map((n) => set(n)) } : given
    return { date, sets, setting, rpe: null, bodyKg: null, cutShort }
  })
const at = (date: string, ...amounts: number[]): Given => ({ date, sets: amounts.map((n) => set(n)) })

const seconds = { id: 1, track: 'amount', measure: 'seconds' }
const reps = { id: 1, track: 'amount', measure: 'reps' }
type Day = { sets?: string; reps?: string; date?: string; planned?: string[]; doneOn?: Record<string, string[]>; exercise?: object }

/** What the day says of a step, planned 3 × 9–15 s on 19 October unless said otherwise. */
function step(libraryId: string, list: StallSession[], day: Day = {}, exercise = seconds) {
  const { sets = '3', reps = '9–15 s', date = '2026-10-19', planned = [libraryId], doneOn = {} } = day
  const followed = ['front-lever', 'handstand-push-up', 'wall-handstand']
  return daySkill({ ...exercise, libraryId, ...day.exercise }, { date, sets, reps, sessions: list, followed, planned, doneOn: (id) => doneOn[id] ?? [] })
}
const tuck = (list: StallSession[], day?: Day) => step('tuck-front-lever', list, day)
const advanced = (list: StallSession[], day?: Day) => step('advanced-tuck-front-lever', list, day)
const full = [15, 15, 15]

test('ready: the target in two sessions in a row, with the next step to go to', () => {
  expect(tuck(sessions(full, [16, 15, 15]))).toEqual({ id: 'front-lever', standing: 'ready', to: ['advanced-tuck-front-lever'], upTo: 15 })
  expect(tuck(sessions([12, 12, 12], full))).toEqual({ id: 'front-lever', standing: 'once', to: ['advanced-tuck-front-lever'], upTo: 15 })
  expect(tuck(sessions(full, [15, 15, 12]))).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15 })
  expect(tuck([])).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15 })
})

test('of two steps to choose from, both; from either of them the full one', () => {
  const twelve = [12, 12, 12]
  expect(advanced(sessions(twelve, twelve), { reps: '8–12 s' })).toMatchObject({
    standing: 'ready',
    to: ['one-leg-front-lever', 'straddle-front-lever'],
    upTo: 12,
  })
  const ten = sessions([10, 10, 10], [10, 10, 10])
  for (const id of ['one-leg-front-lever', 'straddle-front-lever'])
    expect(step(id, ten, { reps: '6–10 s' })).toMatchObject({ standing: 'ready', to: ['front-lever'], upTo: 10 })
})

test.each<[string, number[], string, 'ready' | null]>([
  ['two sets, two planned', [15, 15], '2', 'ready'],
  ['two sets, two or three planned', [15, 15], '2–3', 'ready'],
  ['two sets, three planned', [15, 15], '3', null],
  ['one set, one planned', [15], '1', null],
  ['two sets, not planned (an extra)', [15, 15], '', 'ready'],
  ['a third that misses, two planned', [15, 15, 12], '2', null],
  ['a fourth that misses', [15, 15, 15, 9], '4', 'ready'],
  ['a first one that misses, then three', [9, 15, 15, 15], '3', 'ready'],
])('the sets that have to reach it: %s', (_, amounts, sets, standing) => {
  expect(tuck(sessions(amounts, amounts), { sets, reps: sets && '9–15 s' })?.standing).toBe(standing)
})

test('what has to be reached: the target, or the top of the planned range when that is higher', () => {
  const eight = [8, 8, 8]
  expect(tuck(sessions(eight, eight), { reps: '5–8 s' })).toMatchObject({ standing: null, upTo: 15 })
  expect(tuck(sessions(full, full), { reps: '12–20 s' })).toMatchObject({ standing: null, upTo: 20 })
  expect(tuck(sessions([20, 20, 20], [20, 20, 20]), { reps: '12–20 s' })).toMatchObject({ standing: 'ready', upTo: 20 })
  expect(tuck(sessions(full, full), { reps: 'hold' })).toMatchObject({ standing: 'ready', upTo: 15 })
})

test('fewer than 21 days between the two, and since the last', () => {
  const second = (date: string, on: string) => tuck(sessions(at('2026-10-01', ...full), at(date, ...full)), { date: on })?.standing
  expect(second('2026-10-21', '2026-10-23')).toBe('ready') // 20 days between them
  expect(second('2026-10-22', '2026-10-23')).toBe('once') // 21
  expect(second('2026-10-05', '2026-10-25')).toBe('ready') // 20 days ago
  expect(second('2026-10-05', '2026-10-26')).toBeNull() // 21
  expect(tuck(sessions(at('2026-10-05', ...full)), { date: '2026-10-25' })?.standing).toBe('once')
  expect(tuck(sessions(at('2026-10-05', ...full)), { date: '2026-10-26' })?.standing).toBeNull()
})

test('help never reaches it: bands that help, a negative kg; bands that resist and kg added are no help', () => {
  const twice = (more: Partial<SetValues>, exercise: object) => {
    const sets = full.map((n) => set(n, more))
    return tuck(sessions({ sets }, { sets }), { exercise })?.standing
  }
  expect(twice({ bands: [1] }, { track: 'bands', assisted: true })).toBeNull()
  expect(twice({ bands: [1] }, { track: 'amount', assisted: true })).toBeNull() // from when it logged bands
  expect(twice({ bands: [1] }, { track: 'bands', assisted: false })).toBe('ready')
  expect(twice({ bands: [1] }, { track: 'weighted_bands', assisted: true })).toBe('ready') // (there it counts for nothing)
  expect(twice({ weightKg: -10 }, { track: 'weighted' })).toBeNull()
  expect(twice({ weightKg: 2.5 }, { track: 'weighted' })).toBe('ready')
  const lastHelped = { sets: [set(15), set(15), set(15, { weightKg: -10 })] }
  expect(tuck(sessions(lastHelped, lastHelped), { sets: '2', exercise: { track: 'weighted' } })?.standing).toBeNull() // three sets done, two reach
})

test('a session cut short is passed over, unless it reached the target', () => {
  const short = (...amounts: number[]) => ({ ...at('2026-10-08', ...amounts), cutShort: true })
  const last = at('2026-10-12', ...full)
  expect(tuck(sessions(full, short(10), last))?.standing).toBe('ready')
  expect(tuck(sessions(full, at('2026-10-08', 10), last))?.standing).toBe('once') // a whole one that missed
  expect(tuck(sessions(full, short(15, 15, 15)))?.standing).toBe('ready')
  expect(tuck(sessions(full, short(15)))?.standing).toBe('once') // the first session's
})

test('a set without its seconds says nothing, nor does a session of such sets', () => {
  const kgOnly = { sets: [set(null, { weightKg: 5 })] }
  expect(tuck(sessions(full, kgOnly, full))?.standing).toBe('ready')
})

test('with a setting, the second session at the same or a harder one', () => {
  const exercise = { ...reps, setting: { name: 'Feet to hands', unit: 'cm', harder: 'less' } }
  const pike = (first: number | undefined, second: number | undefined) => {
    const eight = [set(8), set(8), set(8)]
    return step('pike-push-up', sessions({ sets: eight, setting: first }, { sets: eight, setting: second }), { reps: '5–8', exercise })?.standing
  }
  expect(pike(60, 60)).toBe('ready')
  expect(pike(60, 55)).toBe('ready')
  expect(pike(undefined, 60)).toBe('ready') // (none noted counts as the easiest)
  expect(pike(55, 60)).toBe('once')
})

describe('back', () => {
  test.each<[string, string, number[], number[], 'back' | null]>([
    ['advanced-tuck-front-lever', '8–12 s', [3, 3], [3, 2], 'back'],
    ['advanced-tuck-front-lever', '8–12 s', [3, 3], [4, 2], null], // a third is enough
    ['advanced-tuck-front-lever', '8–12 s', [6, 6], [3, 3], null],
    ['front-lever', '3–5 s', [1], [1], 'back'], // under 1.67 s
    ['front-lever', '3–5 s', [1], [2], null],
    ['front-lever', '3–5 s', [5], [5], null], // the goal: nothing comes after it
    ['tuck-front-lever', '9–15 s', [2, 2], [2, 2], null], // the first step: nothing before it
  ])('%s, planned %s: %j, then %j', (id, planned, first, second, standing) => {
    expect(step(id, sessions(first, second), { reps: planned })?.standing).toBe(standing)
  })

  test('of reps: under 1 of 3, under 3 of 8', () => {
    const inReps = (id: string, first: number[], second: number[]) => step(id, sessions(first, second), { reps: '2–3' }, reps)?.standing
    expect(inReps('negative-handstand-push-up', [0, 0], [0])).toBe('back')
    expect(inReps('negative-handstand-push-up', [0, 0], [1])).toBeNull()
    expect(inReps('elevated-pike-push-up', [2, 2], [2, 1])).toBe('back')
    expect(inReps('elevated-pike-push-up', [2, 2], [3, 1])).toBeNull()
  })

  test('to the step before; of several to those done before, else to all', () => {
    const lever = (doneOn: Record<string, string[]>) => step('front-lever', sessions([1], [1]), { reps: '3–5 s', doneOn })
    expect(lever({})).toMatchObject({ standing: 'back', to: ['one-leg-front-lever', 'straddle-front-lever'], upTo: 5 })
    expect(lever({ 'straddle-front-lever': ['2026-09-01'] })).toMatchObject({ standing: 'back', to: ['straddle-front-lever'] })
    expect(lever({ 'straddle-front-lever': ['2026-10-20'] })).toMatchObject({ to: ['one-leg-front-lever', 'straddle-front-lever'] }) // after the day shown
  })

  test('a set with help counts there, and the same 21 days', () => {
    const helped = { sets: [set(2), set(8, { weightKg: -10 })] }
    expect(advanced(sessions([3, 3], helped), { exercise: { track: 'weighted' } })?.standing).toBeNull()
    expect(advanced(sessions(at('2026-10-01', 3), at('2026-10-21', 3)), { date: '2026-10-22' })?.standing).toBe('back')
    expect(advanced(sessions(at('2026-10-01', 3), at('2026-10-22', 3)), { date: '2026-10-23' })?.standing).toBeNull()
    expect(advanced(sessions([3], [3]), { date: '2026-10-28' })?.standing).toBe('back')
    expect(advanced(sessions([3], [3]), { date: '2026-10-29' })?.standing).toBeNull()
  })
})

describe('nothing more to offer', () => {
  const nothing = { standing: null, to: [] }

  test('with one of the steps it would lead to in the plan already', () => {
    expect(tuck(sessions(full, full), { planned: ['tuck-front-lever', 'advanced-tuck-front-lever'] })).toMatchObject(nothing)
    expect(tuck(sessions(full), { planned: ['tuck-front-lever', 'advanced-tuck-front-lever'] })).toMatchObject(nothing)
    const twelve = [12, 12, 12]
    expect(advanced(sessions(twelve, twelve), { reps: '8–12 s', planned: ['straddle-front-lever'] })).toMatchObject(nothing)
    expect(advanced(sessions([3], [3]), { planned: ['advanced-tuck-front-lever', 'tuck-front-lever'] })).toMatchObject(nothing)
  })

  test('with a step further on in the plan: the tuck stayed in it to warm up', () => {
    expect(tuck(sessions(full, full), { planned: ['tuck-front-lever', 'straddle-front-lever'] })).toMatchObject(nothing)
  })
})

describe('after moving up or back the count starts anew, or each move would ask for the opposite one at once', () => {
  // Ready on 5 and 8 October, then the advanced tuck, too hard on 12 and 15 October, and back to the tuck.
  const wentBack = { doneOn: { 'advanced-tuck-front-lever': ['2026-10-12', '2026-10-15'] } }

  test('back at the tuck: not ready from the sessions before the advanced tuck', () => {
    expect(tuck(sessions(full, full), wentBack)).toMatchObject({ standing: null, to: [] })
    expect(tuck(sessions(full, full, at('2026-10-19', ...full)), { ...wentBack, date: '2026-10-22' })?.standing).toBe('once')
    const again = sessions(full, full, at('2026-10-19', ...full), at('2026-10-22', ...full))
    expect(tuck(again, { ...wentBack, date: '2026-10-26' })?.standing).toBe('ready')
  })

  test('up again at the advanced tuck: not back from the sessions before the tuck', () => {
    const doneOn = { 'tuck-front-lever': ['2026-10-05', '2026-10-08', '2026-10-19', '2026-10-22'] }
    const tooHard = [at('2026-10-12', 3, 3), at('2026-10-15', 3, 3)]
    expect(advanced(sessions(...tooHard), { doneOn, date: '2026-10-19' })?.standing).toBe('back')
    expect(advanced(sessions(...tooHard), { doneOn, date: '2026-10-26' })).toMatchObject({ standing: null, to: [] })
    expect(advanced(sessions(...tooHard, at('2026-10-26', 3, 3)), { doneOn, date: '2026-10-29' })?.standing).toBeNull()
    expect(advanced(sessions(...tooHard, at('2026-10-26', 3), at('2026-10-29', 3)), { doneOn, date: '2026-11-02' })?.standing).toBe('back')
  })

  test('a try at the next step after the tuck on the same day changes nothing, nor one after the day shown', () => {
    expect(tuck(sessions(full, full), { doneOn: { 'advanced-tuck-front-lever': ['2026-10-05', '2026-10-08'] } })?.standing).toBe('ready')
    expect(tuck(sessions(full, full), { doneOn: { 'advanced-tuck-front-lever': ['2026-10-19', '2026-10-22'] } })?.standing).toBe('ready')
  })
})

test('an exercise that notes no amount, or another one than the library counts, can’t be judged', () => {
  for (const exercise of [{ track: 'sets' }, { track: 'climbs' }, { measure: 'reps' }])
    expect(tuck(sessions(full, full), { exercise })).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15 })
})

test('nothing for an exercise that is no step, or of a skill not followed', () => {
  const day = { date: '2026-10-19', sets: '3', reps: '9–15 s', sessions: sessions(full, full), planned: [], doneOn: () => [] }
  const said = (libraryId: string | null, followed: string[]) => daySkill({ ...seconds, libraryId }, { ...day, followed })
  expect(said('tuck-front-lever', ['handstand-push-up'])).toBeNull()
  expect(said('tuck-front-lever', ['not-in-this-version', 'front-lever'])).not.toBeNull()
  expect(said('hollow-hold', ['front-lever'])).toBeNull()
  expect(said(null, ['front-lever'])).toBeNull()
})

test('the reps of a new step: from 60 % of its target up to it', () => {
  const inReps = [8, 5, 3].map((amount) => plannedReps({ sets: 3, amount }, 'reps'))
  expect(inReps).toEqual(['5–8', '3–5', '2–3'])
  const inSeconds = [15, 12, 10, 5, 30].map((amount) => plannedReps({ sets: 3, amount }, 'seconds'))
  expect(inSeconds).toEqual(['9–15 s', '8–12 s', '6–10 s', '3–5 s', '18–30 s'])
})
