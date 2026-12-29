// What the Training day says of a step of a skill one follows: ready for the next, once more, better a step back, or
// nothing (docs/reference/how-it-counts.md, "Skills"; its worked examples are here).
import type { SetValues } from '../rules.ts'
import type { StallSession } from '../stall.ts'
import { amountReached, isOnlyTry, isTooHard, measureOf, reaches, type StepSession } from './sessions.ts'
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
/** What was logged of the steps beside it: sessions, or dates with nothing noted. */
type Others = Record<string, StallSession[] | string[]>
/** The usual plans over time: from when on each step was in them. */
type Plans = [startsOn: string, ...steps: string[]][]
type Day = { sets?: string; reps?: string; date?: string; planned?: string[]; plans?: Plans; exercise?: object; others?: Others }
/** What is said of a step while its goal wasn't reached. */
const onTheWay = { goalReached: false, next: [] }

/** What the day says of a step, planned 3 × 9–15 s on 19 October, and always before, unless said otherwise. */
function step(libraryId: string, list: StallSession[], day: Day = {}, exercise = seconds) {
  const { sets = '3', reps = '9–15 s', date = '2026-10-19', planned = [libraryId], plans = [['2026-01-05', ...planned]], others = {} } = day
  const followed = ['front-lever', 'handstand-push-up', 'wall-handstand', 'pull-up']
  const own = Object.entries(others).map(([other, logged], i) => {
    const doneOn = logged.map((one) => (typeof one === 'string' ? one : one.date))
    return {
      ...exercise,
      id: 2 + i,
      libraryId: other,
      measure: measureOf(other)!,
      milestones: [],
      sessions: logged.filter((one) => typeof one !== 'string'),
      doneOn,
    }
  })
  const over = plans.map(([startsOn, ...exercises]) => ({ startsOn, exercises }))
  const itself = { ...exercise, libraryId, ...day.exercise }
  const known = [{ ...itself, sessions: list, milestones: [] }, ...own]
  return daySkill(itself, { date, sets, reps, sessions: list, followed, planned, plans: over, own, known })
}
const tuck = (list: StallSession[], day?: Day) => step('tuck-front-lever', list, day)
const advanced = (list: StallSession[], day?: Day) => step('advanced-tuck-front-lever', list, day)
const full = [15, 15, 15]

test('ready: the target in two sessions in a row, with the next step to go to', () => {
  expect(tuck(sessions(full, [16, 15, 15]))).toEqual({ id: 'front-lever', standing: 'ready', to: ['advanced-tuck-front-lever'], upTo: 15, ...onTheWay })
  expect(tuck(sessions([12, 12, 12], full))).toEqual({ id: 'front-lever', standing: 'once', to: ['advanced-tuck-front-lever'], upTo: 15, ...onTheWay })
  expect(tuck(sessions(full, [15, 15, 12]))).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15, ...onTheWay })
  expect(tuck([])).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15, ...onTheWay })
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

test('a step that is done with bands: they are the exercise, not help; a kg taken off still is', () => {
  const twice = (libraryId: string, more: Partial<SetValues>, exercise: object = {}) => {
    const sets = [8, 8, 8].map((n) => set(n, more))
    return step(libraryId, sessions({ sets }, { sets }), { reps: '5–8', exercise: { track: 'bands', assisted: true, ...exercise } }, reps)
  }
  expect(twice('band-assisted-pull-up', { bands: [1] })).toEqual({ id: 'pull-up', standing: 'ready', to: ['pull-up'], upTo: 8, ...onTheWay })
  expect(twice('band-assisted-pull-up', {})?.standing).toBe('ready') // at last without one
  expect(twice('scapular-pull-up', { bands: [1] })?.standing).toBeNull() // bands that help any other exercise are help
  expect(twice('band-assisted-pull-up', { weightKg: -20 }, { track: 'weighted' })?.standing).toBeNull()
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
    ['front-lever', '3–5 s', [0], [0], 'back'],
    ['front-lever', '3–5 s', [1], [1], null], // a second is a start
    ['front-lever', '3–5 s', [5], [5], null], // the goal: nothing comes after it
    ['tuck-front-lever', '9–15 s', [2, 2], [2, 2], null], // the first step: nothing before it
  ])('%s, planned %s: %j, then %j', (id, planned, first, second, standing) => {
    expect(step(id, sessions(first, second), { reps: planned })?.standing).toBe(standing)
  })

  test('of reps: under 1 of 3 and of 5, under 2 of 8', () => {
    const inReps = (id: string, first: number[], second: number[]) => step(id, sessions(first, second), { reps: '2–3' }, reps)?.standing
    expect(inReps('negative-handstand-push-up', [0, 0], [0])).toBe('back')
    expect(inReps('negative-handstand-push-up', [0, 0], [1])).toBeNull()
    expect(inReps('elevated-pike-push-up', [2, 2], [2, 1])).toBeNull()
    expect(inReps('elevated-pike-push-up', [1, 1], [1, 1])).toBe('back')
    expect(inReps('handstand-push-up', [1, 1, 1], [1, 1, 1])).toBeNull() // one clean rep a set
    expect(inReps('handstand-push-up', [0], [0])).toBe('back')
  })

  test('to the step before; of several to those done before, else to all', () => {
    const lever = (others: Others) => step('front-lever', sessions([0], [0]), { reps: '3–5 s', others })
    expect(lever({})).toMatchObject({ standing: 'back', to: ['one-leg-front-lever', 'straddle-front-lever'], upTo: 5 })
    expect(lever({ 'straddle-front-lever': ['2026-09-01'] })).toMatchObject({ standing: 'back', to: ['straddle-front-lever'] })
    expect(lever({ 'straddle-front-lever': ['2026-10-20'] })).toMatchObject({ to: ['one-leg-front-lever', 'straddle-front-lever'] }) // after the day shown
  })

  test('measured against the target, not against more that is planned', () => {
    expect(advanced(sessions([4, 4], [4, 4]), { reps: '15–20 s' })).toMatchObject({ standing: null, upTo: 20 })
    expect(advanced(sessions([3, 3], [3, 3]), { reps: '15–20 s' })).toMatchObject({ standing: 'back', upTo: 20 })
  })

  test('only from sessions since the step is in the usual plan without a break; the first plan applies to the days before it too', () => {
    const tooHard = sessions([3], [3]) // on 5 and 8 October
    const standing = (...plans: Plans) => advanced(tooHard, { date: '2026-10-12', plans })?.standing
    const [below, here] = ['tuck-front-lever', 'advanced-tuck-front-lever']
    expect(standing(['2026-01-05', below], ['2026-10-05', here])).toBe('back')
    expect(standing(['2026-01-05', below], ['2026-10-06', here])).toBeNull() // the first was a try just before moving up
    expect(standing(['2026-10-09', here])).toBe('back')
    expect(standing(['2026-01-05', below], ['2026-10-05', here], ['2026-10-07', here, 'pull-up'])).toBe('back') // changed, and still in it
    expect(standing(['2026-01-05', here], ['2026-10-06', below], ['2026-10-08', here])).toBeNull()
    expect(standing(['2026-01-05', here], ['2026-10-09', below])).toBeNull() // no longer in it: an extra
    expect(standing(['2026-01-05', here], ['2026-10-13', below])).toBe('back') // it will be from tomorrow on
    expect(standing(['2026-01-05', below])).toBeNull() // never in it: tries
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

  test('back with any step right before it in the plan, though only the other was done', () => {
    const lever = (planned: string[]) => step('front-lever', sessions([0], [0]), { reps: '3–5 s', planned, others: { 'straddle-front-lever': ['2026-09-01'] } })
    expect(lever(['front-lever', 'one-leg-front-lever'])).toMatchObject(nothing)
    expect(lever(['front-lever'])).toMatchObject({ standing: 'back', to: ['straddle-front-lever'] })
  })

  test('with a step further on in the plan: the tuck stayed in it to warm up', () => {
    expect(tuck(sessions(full, full), { planned: ['tuck-front-lever', 'straddle-front-lever'] })).toMatchObject(nothing)
  })
})

describe('the next step beside this one', () => {
  const [here, next] = ['tuck-front-lever', 'advanced-tuck-front-lever']
  const elsewhere = (id: string, ...list: Given[]) => ({ others: { [id]: sessions(...list) } })
  /** Up to the advanced tuck on 12 October, back at the tuck on the 19th. */
  const upAndBack: Plans = [
    ['2026-01-05', here],
    ['2026-10-12', next],
    ['2026-10-19', here],
  ]

  test('tries say nothing, however many: it was not in the plan', () => {
    const inFull = sessions(full, full, full, full) // Mondays and Thursdays
    const ready = { standing: 'ready', upTo: 15 }
    const saturdays = [at('2026-10-03', 2), at('2026-10-10', 2), at('2026-10-17', 2)]
    const sundays = [at('2026-10-04', 2), at('2026-10-11', 2), at('2026-10-18', 2)]
    expect(tuck(inFull, elsewhere(next, ...saturdays))).toMatchObject(ready)
    expect(tuck(inFull, elsewhere(next, ...saturdays, ...sundays))).toMatchObject(ready)
    expect(tuck(sessions(full, full), elsewhere(next, at('2026-10-05', 2), at('2026-10-08', 2)))).toMatchObject(ready)
  })

  test('moved up and back, the count starts anew: the sessions before it make nobody ready', () => {
    // The advanced tuck went well enough on 12 and 15 October, and yet one went back by hand.
    const wentBack = { ...elsewhere(next, at('2026-10-12', 6, 6), at('2026-10-15', 6, 6)), plans: upAndBack }
    expect(tuck(sessions(full, full), wentBack)).toMatchObject({ standing: null, to: [], upTo: 15 })
    expect(tuck(sessions(full, full, at('2026-10-19', ...full)), { ...wentBack, date: '2026-10-22' })?.standing).toBe('once')
    const again = sessions(full, full, at('2026-10-19', ...full), at('2026-10-22', ...full))
    expect(tuck(again, { ...wentBack, date: '2026-10-26' })?.standing).toBe('ready')
    // One day there is enough, also with nothing noted; none is not.
    expect(tuck(sessions(full, full), { others: { [next]: ['2026-10-12'] }, plans: upAndBack })).toMatchObject({ standing: null, upTo: 15 })
    expect(tuck(sessions(full, full), { plans: upAndBack })?.standing).toBe('ready')
    expect(tuck(sessions(full, full), { others: { [next]: ['2026-10-19'] }, plans: upAndBack })?.standing).toBe('ready') // (the day shown)
  })

  describe('of two next steps', () => {
    const twelve = [12, 12, 12]
    const [adv, oneLeg, straddle] = ['advanced-tuck-front-lever', 'one-leg-front-lever', 'straddle-front-lever']
    /** The advanced tuck at 12 s, one leg in its place from 12 January, and back on the 26th. */
    const back: Plans = [
      ['2026-01-01', adv],
      ['2026-01-12', oneLeg],
      ['2026-01-26', adv],
    ]
    const before = [at('2026-01-05', ...twelve), at('2026-01-08', ...twelve)]
    const stay = (date: string, others: Others, after: Given[] = [], plans = back) =>
      advanced(sessions(...before, ...after), { reps: '8–12 s', date, planned: [adv], plans, others })

    test('tries of the one that is not planned make no failed move of a good stay at the other', () => {
      const good = sessions(at('2026-01-12', 7, 7, 7), at('2026-01-15', 8, 8, 8), at('2026-01-19', 8, 8, 8), at('2026-01-22', 8, 8, 8))
      const tries = sessions(at('2026-01-24', 1, 1), at('2026-01-25', 1, 1))
      expect(stay('2026-01-26', { [oneLeg]: good, [straddle]: tries })).toMatchObject({ standing: null, upTo: 12 })
    })

    test('nor does a better try of it hide a failed move, also on the same day', () => {
      const hard = sessions(at('2026-01-12', 2, 2), at('2026-01-15', 2, 1))
      const after = [at('2026-01-26', ...twelve), at('2026-01-29', ...twelve)]
      for (const date of ['2026-01-15', '2026-01-17'])
        expect(stay('2026-02-02', { [oneLeg]: hard, [straddle]: sessions(at(date, 3)) }, after)).toMatchObject({ standing: null, upTo: 15 })
    })

    test('one planned right after the other: one stay, a hard day at each is a failed move', () => {
      const plans: Plans = [
        ['2026-01-01', adv],
        ['2026-01-12', oneLeg],
        ['2026-01-15', straddle],
        ['2026-01-26', adv],
      ]
      const others = { [oneLeg]: sessions(at('2026-01-12', 2, 2)), [straddle]: sessions(at('2026-01-15', 2, 1)) }
      expect(stay('2026-01-26', others, [], plans)).toMatchObject({ standing: null, upTo: 15 })
    })
  })

  test('both done on the same days, and the next step taken out of the plan again: these days count', () => {
    const plans: Plans = [
      ['2026-01-05', here, next],
      ['2026-10-09', here],
    ]
    const both = elsewhere(next, at('2026-10-05', 6, 6), at('2026-10-08', 6, 6))
    expect(tuck(sessions(full, full), { ...both, plans, date: '2026-10-12' })).toMatchObject({ standing: 'ready', upTo: 15 })
  })

  test('a session on the last day of a stay still counts, one on an earlier day of it does not', () => {
    const plans: Plans = [
      ['2026-01-05', here, next],
      ['2026-10-13', here],
    ]
    const stay = elsewhere(next, at('2026-10-08', 6, 6), at('2026-10-12', 6, 6))
    const ends = (first: string) => tuck(sessions(at(first, ...full), at('2026-10-15', ...full)), { ...stay, plans })
    expect(ends('2026-10-12')).toMatchObject({ standing: 'ready', upTo: 15 })
    expect(ends('2026-10-08')).toMatchObject({ standing: 'once', upTo: 15 })
  })

  test('up again: not back from the sessions of last time', () => {
    const plans: Plans = [...upAndBack, ['2026-10-26', next]]
    const lastTime = [at('2026-10-12', 3, 3), at('2026-10-15', 3, 3)]
    expect(advanced(sessions(...lastTime), { plans, date: '2026-10-18' })?.standing).toBe('back')
    expect(advanced(sessions(...lastTime), { plans, date: '2026-10-26' })).toMatchObject({ standing: null, to: [] })
    expect(advanced(sessions(...lastTime, at('2026-10-26', 3, 3)), { plans, date: '2026-10-29' })?.standing).toBeNull()
    expect(advanced(sessions(...lastTime, at('2026-10-26', 3), at('2026-10-29', 3)), { plans, date: '2026-11-02' })?.standing).toBe('back')
  })

  describe('that turned out too hard', () => {
    const failed = [at('2026-10-12', 3, 3), at('2026-10-15', 3, 3)]
    const day = { ...elsewhere(next, ...failed), plans: upAndBack, date: '2026-10-29' }
    const since = (first: number[], ...then: number[][]) =>
      sessions(first, first, ...then.map((sets, i) => at(['2026-10-19', '2026-10-22', '2026-10-26'][i], ...sets)))

    test('the step asks for a fifth more than was reached before it', () => {
      expect(tuck(since(full, full, full, full), day)).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 18, ...onTheWay })
      const eighteen = [18, 18, 18]
      expect(tuck(since(full, eighteen), { ...day, date: '2026-10-22' })).toMatchObject({ standing: 'once', upTo: 18 })
      expect(tuck(since(full, eighteen, eighteen), { ...day, date: '2026-10-26' })).toMatchObject({ standing: 'ready', to: [next], upTo: 18 })
      expect(tuck(since([22, 20, 20], full), day)?.upTo).toBe(24) // 20 s in every set
      expect(tuck(since([20, 20, 12, 20], full), day)?.upTo).toBe(24) // in three sets, as many as asked
      expect(tuck(since([15, 15], full), day)?.upTo).toBe(18) // by the target alone: two sets are enough, though three were planned
      expect(tuck(sessions([20, 20, 20], full, at('2026-10-19', ...full)), day)?.upTo).toBe(24) // the better of the last two
      expect(tuck(since(full, full), { ...day, reps: '12–20 s' })?.upTo).toBe(20) // more is planned
    })

    test('of reps: 3 → 4, 8 → 10', () => {
      const upTo = (id: string, amount: number, harder: string) => {
        const sets = [amount, amount, amount]
        const others = { [harder]: sessions(at('2026-10-12', 0), at('2026-10-15', 0)) }
        const plans: Plans = [
          ['2026-01-05', id],
          ['2026-10-12', harder],
          ['2026-10-19', id],
        ]
        return step(id, sessions(sets, sets, at('2026-10-19', ...sets)), { reps: '2–3', date: '2026-10-22', others, plans }, reps)?.upTo
      }
      expect(upTo('negative-handstand-push-up', 3, 'handstand-push-up')).toBe(4)
      expect(upTo('pike-push-up', 8, 'elevated-pike-push-up')).toBe(10)
    })

    describe('and up again on 26 October, back on 2 November', () => {
      const eighteen = [18, 18, 18]
      const twice: Plans = [...upAndBack, ['2026-10-26', next], ['2026-11-02', here]]
      const upTo = (list: StallSession[], ...there: Given[]) => tuck(list, { ...elsewhere(next, ...failed, ...there), plans: twice, date: '2026-11-05' })?.upTo
      const [monday, thursday] = ['2026-10-26', '2026-10-29']
      const better = sessions(full, full, at('2026-10-19', ...eighteen), at('2026-10-22', ...eighteen), at('2026-11-02', ...eighteen))

      test('each failed move asks for a fifth more than was reached before that one', () => {
        expect(upTo(better, at(monday, 3, 3), at(thursday, 3, 3))).toBe(22)
        // Weaker after a break, and moved up by hand: only the last one counts.
        const weaker = sessions([20, 20, 20], [20, 20, 20], at('2026-10-19', ...full), at('2026-10-22', ...full), at('2026-11-02', ...full))
        expect(upTo(weaker, at(monday, 3, 3), at(thursday, 3, 3))).toBe(18)
      })

      test('a time that ended better makes the failed one forgotten; one day too hard says nothing', () => {
        expect(upTo(better, at(monday, 3, 3), at(thursday, 4, 3))).toBe(15)
        expect(upTo(better, at(monday, 3, 3))).toBe(18)
        expect(upTo(better)).toBe(18)
      })
    })

    test('forgotten once the next step was reached, in the plan or not', () => {
      const twelve = [12, 12, 12]
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, ...failed, at('2026-10-24', ...twelve)) })?.upTo).toBe(15) // a try
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, ...failed, at('2026-10-24', 12, 12, 11)) })?.upTo).toBe(18)
      const [first, second] = failed
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, at('2026-10-12', ...twelve), at('2026-10-13', 3), second) })?.upTo).toBe(15)
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, at('2026-10-11', ...twelve), first, second) })?.upTo).toBe(18) // before it
    })

    test('failed in January, done in full since then: back at the tuck after a pause its own target counts', () => {
      const twelve = [12, 12, 12]
      const inFull = ['2026-02-16', '2026-02-19', '2026-03-02', '2026-03-05'].map((date) => at(date, ...twelve))
      const again = ['2026-01-19', '2026-01-22'].map((date) => at(date, 18, 18, 18))
      const list = sessions(at('2026-01-05', ...full), at('2026-01-08', ...full), ...again, at('2026-05-04', ...full))
      const upTo = (...there: Given[]) =>
        tuck(list, {
          ...elsewhere(next, at('2026-01-12', 3, 3), at('2026-01-15', 3, 3), ...there),
          plans: [
            ['2025-12-01', here],
            ['2026-01-12', next],
            ['2026-01-19', here],
            ['2026-02-16', next],
            ['2026-05-04', here],
          ],
          date: '2026-05-07',
        })?.upTo
      expect(upTo()).toBe(18)
      expect(upTo(...inFull)).toBe(15)
    })

    test('of two next steps on a day the better counts', () => {
      const twelve = [12, 12, 12]
      const list = sessions(twelve, twelve, at('2026-10-19', ...twelve))
      const plansWith = (...steps: string[]): Plans => [
        ['2026-01-05', next],
        ['2026-10-12', ...steps],
        ['2026-10-19', next],
      ]
      const [oneLeg, straddle] = ['one-leg-front-lever', 'straddle-front-lever']
      const upTo = (plans: Plans, first: Given[], second: Given[]) =>
        advanced(list, { reps: '8–12 s', date: '2026-10-22', plans, others: { [oneLeg]: sessions(...first), [straddle]: sessions(...second) } })?.upTo
      const onBoth = (amount: number) => [at('2026-10-12', amount), at('2026-10-15', amount)]
      const both = plansWith(oneLeg, straddle)
      expect([upTo(both, onBoth(2), onBoth(2)), upTo(both, onBoth(2), onBoth(5)), upTo(both, onBoth(5), onBoth(2))]).toEqual([15, 12, 12])
      expect(upTo(plansWith(oneLeg), onBoth(2), [])).toBe(15) // one of them is enough in the plan
      // The one leg in full on the 12th beside a straddle too hard, then both too hard.
      expect(upTo(both, [at('2026-10-12', 10, 10, 10)], [at('2026-10-12', 2), at('2026-10-13', 2), at('2026-10-15', 2)])).toBe(12)
    })

    test('forgotten half a year after the last day there', () => {
      const later = (date: string) => tuck(sessions(full, full, at('2027-04-12', ...full)), { ...day, date })
      expect(later('2027-04-14')).toMatchObject({ standing: null, upTo: 18 }) // 181 days after 15 October
      expect(later('2027-04-15')).toMatchObject({ standing: 'once', upTo: 15 }) // 182
    })

    test('nothing more when the last days there went better, or were too far apart', () => {
      const [first, second] = failed
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, first, second, at('2026-10-16', 4)) })?.upTo).toBe(15)
      const apart = (date: string) => {
        const plans: Plans = [
          ['2026-01-05', here],
          ['2026-10-12', next],
          ['2026-11-05', here],
        ]
        return tuck(sessions(full, full, at('2026-11-05', ...full)), { ...elsewhere(next, first, at(date, 3)), plans, date: '2026-11-09' })?.upTo
      }
      expect([apart('2026-11-01'), apart('2026-11-02')]).toEqual([18, 15]) // 20 and 21 days
    })

    test('nor for who moved up before the target was reached', () => {
      expect(tuck(since([14, 14, 14], full, full), { ...day, date: '2026-10-26' })).toMatchObject({ standing: 'ready', upTo: 15 })
    })

    test('nor at a harder setting than before the move', () => {
      const exercise = { ...reps, setting: { name: 'Feet to hands', unit: 'cm', harder: 'less' } }
      const [low, high] = ['pike-push-up', 'elevated-pike-push-up']
      const others = { [high]: sessions(at('2026-10-12', 1), at('2026-10-15', 1)) }
      const plans: Plans = [
        ['2026-01-05', low],
        ['2026-10-12', high],
        ['2026-10-19', low],
      ]
      const pike = (setting: number) => {
        const [before, now] = [60, setting].map((setting) => ({ sets: [set(8), set(8), set(8)], setting }))
        const list = sessions(before, before, { ...now, date: '2026-10-19' }, { ...now, date: '2026-10-22' })
        return step(low, list, { reps: '5–8', date: '2026-10-26', exercise, others, plans }, reps)
      }
      expect(pike(60)).toMatchObject({ standing: null, upTo: 10 })
      expect(pike(55)).toMatchObject({ standing: 'ready', upTo: 8 })
    })

    test('with this step kept in the plan to warm up: the same, and what was reached is still that before the move', () => {
      const plans: Plans = [
        ['2026-01-05', here],
        ['2026-10-12', here, next],
        ['2026-10-19', here],
      ]
      const warm = [7, 7]
      const warmUps = ['2026-10-12', '2026-10-15', '2026-10-17'].map((date) => at(date, ...warm))
      const list = sessions(full, full, ...warmUps, at('2026-10-19', ...full), at('2026-10-22', ...full))
      const threeDays = elsewhere(next, ...failed, at('2026-10-17', 3))
      expect(tuck(list, { ...threeDays, plans, date: '2026-10-26' })).toMatchObject({ standing: null, upTo: 18 })
      const straddle = { ...elsewhere(here, ...warmUps), planned: [here, 'straddle-front-lever'], reps: '6–10 s' }
      expect(step('straddle-front-lever', sessions(at('2026-10-12', 2), at('2026-10-15', 2)), straddle)?.standing).toBe('back')
    })
  })
})

test('an exercise that notes no amount, or another one than the library counts, can’t be judged', () => {
  for (const exercise of [{ track: 'sets' }, { track: 'climbs' }, { measure: 'reps' }])
    expect(tuck(sessions(full, full), { exercise })).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15, ...onTheWay })
})

test('nothing for an exercise that is no step, or of a skill not followed', () => {
  const day = { date: '2026-10-19', sets: '3', reps: '9–15 s', sessions: sessions(full, full), planned: [], plans: [], own: [], known: [] }
  const said = (libraryId: string | null, followed: string[]) => daySkill({ ...seconds, libraryId }, { ...day, followed })
  expect(said('tuck-front-lever', ['handstand-push-up'])).toBeNull()
  expect(said('tuck-front-lever', ['not-in-this-version', 'front-lever'])).not.toBeNull()
  expect(said('hollow-hold', ['front-lever'])).toBeNull()
  expect(said(null, ['front-lever'])).toBeNull()
})

describe('a target of one rep, or of a few', () => {
  const session = (...amounts: number[]): StepSession => ({
    date: '2026-10-05',
    amounts,
    loaded: [],
    best: Math.max(0, ...amounts),
    sets: amounts.length,
    cutShort: false,
    levels: [],
  })
  const one = { sets: 1, amount: 1 }
  const three = { sets: 3, amount: 3 }

  test('one rep in any set reaches 1 × 1, however many sets are planned or done', () => {
    expect([session(1), session(0, 1, 0), session(2)].map((done) => reaches(done, one, 3))).toEqual([true, true, true])
    expect(reaches(session(0, 0), one)).toBe(false)
    expect([session(1), session(0)].map((done) => amountReached(done, one))).toEqual([1, 0])
  })

  test('3 × 3 takes two sets of three at least, and every one of three', () => {
    expect([session(3, 3), session(3, 3, 3), session(3), session(3, 3, 2)].map((done) => reaches(done, three))).toEqual([true, true, false, false])
  })

  test('without a single rep it was too hard, and only a try; one rep is neither', () => {
    for (const target of [one, { sets: 1, amount: 2 }, three])
      expect([session(0, 0), session(1, 0)].map((done) => [isTooHard(done, target), isOnlyTry(done, target)])).toEqual([
        [true, true],
        [false, false],
      ])
  })
})

test('the reps of a new step: from 60 % of its target up to it', () => {
  const inReps = [8, 5, 3].map((amount) => plannedReps({ sets: 3, amount }, 'reps'))
  expect(inReps).toEqual(['5–8', '3–5', '2–3'])
  const inSeconds = [15, 12, 10, 5, 30].map((amount) => plannedReps({ sets: 3, amount }, 'seconds'))
  expect(inSeconds).toEqual(['9–15 s', '8–12 s', '6–10 s', '3–5 s', '18–30 s'])
  expect([plannedReps({ sets: 1, amount: 1 }, 'reps'), plannedReps({ sets: 1, amount: 2 }, 'reps')]).toEqual(['1', '2'])
})

describe('once the goal is reached', () => {
  const eight = [8, 8, 8]
  const kg = (date: string, ...amounts: number[]): Given => ({ date, sets: amounts.map((n) => set(n, { weightKg: 20 })) })
  const scapular = (list: StallSession[], others: Others, day: Day = {}) => step('scapular-pull-up', list, { reps: '5–8', others, ...day }, reps)
  const warmUps = sessions(at('2026-10-12', ...eight), at('2026-10-15', ...eight))
  const quiet = { id: 'pull-up', standing: null, to: [], upTo: 8, goalReached: true, next: [] }

  test('in the last 21 days, no easier step leads anywhere, by whatever it was reached', () => {
    expect(scapular(warmUps, {})).toMatchObject({ standing: 'ready', goalReached: false })
    expect(scapular(warmUps, { 'pull-up': sessions(at('2026-10-14', ...eight)) })).toEqual(quiet)
    expect(scapular(warmUps, { 'weighted-pull-up': sessions(kg('2026-10-14', 5, 5, 5)) })).toEqual(quiet)
    expect(scapular(warmUps, { 'bar-muscle-up': sessions(at('2026-10-14', 1)) })).toEqual(quiet)
    expect(scapular(sessions(eight), { 'pull-up': sessions(at('2026-10-14', ...eight)) })).toEqual(quiet) // nor once more
    expect(scapular(sessions(at('2026-10-12', 1), at('2026-10-15', 1)), { 'pull-up': sessions(at('2026-10-14', ...eight)) })).toEqual(quiet) // nor back
    expect(scapular(warmUps, { 'weighted-pull-up': sessions(kg('2026-10-14', 1)) })).toMatchObject({ standing: 'ready', goalReached: false }) // a try
  })

  test('longer ago, after a break, the steps lead again', () => {
    const on = (date: string) => scapular(warmUps, { 'pull-up': sessions(at(date, ...eight)) })
    expect(on('2026-09-29')).toEqual(quiet) // 20 days before the 19th
    expect(on('2026-09-28')).toMatchObject({ standing: 'ready', to: ['negative-pull-up', 'band-assisted-pull-up'], goalReached: false })
    expect(on('2026-05-04')).toMatchObject({ standing: 'ready' })
  })

  const goal = (list: StallSession[], others: Others = {}, day: Day = {}) => step('chest-to-wall-handstand', list, { reps: '18–30 s', others, ...day })
  const held = [30, 30, 30]

  test('the goal itself leads back from two sessions too hard since then: one lucky try, then an injury', () => {
    const [bad, worse] = [at('2026-10-12', 5), at('2026-10-15', 4)]
    const back = { standing: 'back', to: ['wall-walk'], goalReached: true }
    expect(goal(sessions(at('2026-10-08', ...held), bad, worse))).toMatchObject(back)
    expect(goal(sessions(at('2026-09-14', ...held), bad, worse))).toMatchObject({ ...back, goalReached: false }) // long ago, as ever
    // Both after the day it was reached on, by whatever that was.
    const free = (date: string) => ({ 'freestanding-handstand': sessions(at(date, 10, 10, 10)) })
    expect(goal(sessions(bad, worse), free('2026-10-11'))).toMatchObject(back)
    for (const date of ['2026-10-12', '2026-10-14', '2026-10-16']) expect(goal(sessions(bad, worse), free(date))).toMatchObject({ standing: null, to: [] })
    expect(goal(sessions(at('2026-10-08', ...held), worse))).toMatchObject({ standing: null })
    // The easier step beside it stays silent.
    const walks = sessions(at('2026-10-12', 1), at('2026-10-15', 1))
    const others = { 'chest-to-wall-handstand': sessions(at('2026-10-08', ...held), bad, worse) }
    expect(step('wall-walk', walks, { reps: '3–5', others }, reps)).toMatchObject({ standing: null, goalReached: true })
  })

  test('the goal itself: the skills that build on it and are not reached yet are next', () => {
    expect(goal(sessions(held))).toEqual({
      id: 'wall-handstand',
      standing: null,
      to: [],
      upTo: 30,
      goalReached: true,
      next: ['handstand-push-up', 'freestanding-handstand'],
    })
    // Reached at any time, as the page has it.
    expect(goal(sessions(held), { 'handstand-push-up': sessions(at('2025-10-05', 5, 5, 5)) })?.next).toEqual(['freestanding-handstand'])
    const both = { 'handstand-push-up': sessions(at('2025-10-05', 5, 5, 5)), 'freestanding-handstand': sessions(at('2025-10-05', 10, 10, 10)) }
    expect(goal(sessions(held), both)?.next).toEqual([])
    expect(step('wall-walk', sessions([5, 5, 5]), { reps: '3–5' }, reps)).toMatchObject({ next: [] }) // only of the goal
  })
})
