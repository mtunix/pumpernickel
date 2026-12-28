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
/** What was logged of the steps beside it: sessions, or dates with nothing noted. */
type Others = Record<string, StallSession[] | string[]>
type Day = { sets?: string; reps?: string; date?: string; planned?: string[]; exercise?: object; others?: Others }

/** What the day says of a step, planned 3 × 9–15 s on 19 October unless said otherwise. */
function step(libraryId: string, list: StallSession[], day: Day = {}, exercise = seconds) {
  const { sets = '3', reps = '9–15 s', date = '2026-10-19', planned = [libraryId], others = {} } = day
  const followed = ['front-lever', 'handstand-push-up', 'wall-handstand']
  const own = Object.entries(others).map(([other, logged], i) => {
    const doneOn = logged.map((one) => (typeof one === 'string' ? one : one.date))
    return { ...exercise, id: 2 + i, libraryId: other, sessions: logged.filter((one) => typeof one !== 'string'), doneOn }
  })
  return daySkill({ ...exercise, libraryId, ...day.exercise }, { date, sets, reps, sessions: list, followed, planned, own })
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

  test('not from days on which one of the steps before was trained', () => {
    const lever = (oneLeg: number, straddle: number) => {
      const others = { 'one-leg-front-lever': sessions([oneLeg], [oneLeg]), 'straddle-front-lever': sessions([straddle], [straddle]) }
      return step('front-lever', sessions([0], [0]), { reps: '3–5 s', others })?.standing
    }
    expect([lever(6, 6), lever(7, 6), lever(6, 7)]).toEqual(['back', null, null]) // two thirds of 10 s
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

describe('after a move up and back', () => {
  const elsewhere = (id: string, ...list: Given[]) => ({ others: { [id]: sessions(...list) } })
  const next = 'advanced-tuck-front-lever'

  test('the count starts anew: the sessions before it make nobody ready', () => {
    // The advanced tuck went well enough on 12 and 15 October, and yet one went back by hand.
    const wentBack = elsewhere(next, at('2026-10-12', 6, 6), at('2026-10-15', 6, 6))
    expect(tuck(sessions(full, full), wentBack)).toMatchObject({ standing: null, to: [], upTo: 15 })
    expect(tuck(sessions(full, full, at('2026-10-19', ...full)), { ...wentBack, date: '2026-10-22' })?.standing).toBe('once')
    const again = sessions(full, full, at('2026-10-19', ...full), at('2026-10-22', ...full))
    expect(tuck(again, { ...wentBack, date: '2026-10-26' })?.standing).toBe('ready')
  })

  test('up again: not back from the sessions before the step below', () => {
    const others = elsewhere('tuck-front-lever', at('2026-10-05', ...full), at('2026-10-08', ...full), at('2026-10-19', ...full), at('2026-10-22', ...full))
    const tooHard = [at('2026-10-12', 3, 3), at('2026-10-15', 3, 3)]
    expect(advanced(sessions(...tooHard), { ...others, date: '2026-10-19' })?.standing).toBe('back')
    expect(advanced(sessions(...tooHard), { ...others, date: '2026-10-26' })).toMatchObject({ standing: null, to: [] })
    expect(advanced(sessions(...tooHard, at('2026-10-26', 3, 3)), { ...others, date: '2026-10-29' })?.standing).toBeNull()
    expect(advanced(sessions(...tooHard, at('2026-10-26', 3), at('2026-10-29', 3)), { ...others, date: '2026-11-02' })?.standing).toBe('back')
  })

  test('tries say nothing of a move: single days, and days on which the step below was trained', () => {
    const saturdays = elsewhere(next, at('2026-10-03', 2), at('2026-10-10', 2), at('2026-10-17', 2))
    const inFull = sessions(full, full, full, full) // Mondays and Thursdays
    expect(tuck(inFull, saturdays)).toMatchObject({ standing: 'ready', upTo: 15 })
    expect(tuck(sessions(full, full), elsewhere(next, at('2026-10-05', 2), at('2026-10-08', 2)))).toMatchObject({ standing: 'ready', upTo: 15 })
    // One a set short of the tuck's target on these days, too.
    const short = sessions(full, full, [14, 14, 13], [14, 14, 13])
    expect(tuck(short, elsewhere(next, at('2026-10-12', 2), at('2026-10-15', 2)))?.upTo).toBe(15)
    // Nor do they send one back who has just moved up: tried on the days of the tuck, then once in its place.
    const triedBefore = elsewhere('tuck-front-lever', at('2026-10-05', ...full), at('2026-10-08', ...full))
    expect(advanced(sessions([2], [2], [2, 2]), { ...triedBefore, date: '2026-10-15' })?.standing).toBeNull()
  })

  test('a day of the next step without anything noted is one there too', () => {
    expect(tuck(sessions(full, full), { others: { [next]: ['2026-10-12', '2026-10-15'] } })).toMatchObject({ standing: null, upTo: 15 })
    expect(tuck(sessions(full, full), { others: { [next]: ['2026-10-19', '2026-10-22'] } })?.standing).toBe('ready') // (after the day shown)
  })

  describe('that turned out too hard', () => {
    const failed = [at('2026-10-12', 3, 3), at('2026-10-15', 3, 3)]
    const day = { ...elsewhere(next, ...failed), date: '2026-10-29' }
    const since = (first: number[], ...then: number[][]) =>
      sessions(first, first, ...then.map((sets, i) => at(['2026-10-19', '2026-10-22', '2026-10-26'][i], ...sets)))

    test('the step asks for a fifth more than was reached before it', () => {
      expect(tuck(since(full, full, full, full), day)).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 18 })
      const eighteen = [18, 18, 18]
      expect(tuck(since(full, eighteen), { ...day, date: '2026-10-22' })).toMatchObject({ standing: 'once', upTo: 18 })
      expect(tuck(since(full, eighteen, eighteen), { ...day, date: '2026-10-26' })).toMatchObject({ standing: 'ready', to: [next], upTo: 18 })
      expect(tuck(since([22, 20, 20], full), day)?.upTo).toBe(24) // 20 s in every set
      expect(tuck(since([20, 20, 12, 20], full), day)?.upTo).toBe(24) // in three sets, as many as asked
      expect(tuck(sessions([20, 20, 20], full, at('2026-10-19', ...full)), day)?.upTo).toBe(24) // the better of the last two
      expect(tuck(since(full, full), { ...day, reps: '12–20 s' })?.upTo).toBe(20) // more is planned
    })

    test('of reps: 3 → 4, 8 → 10', () => {
      const upTo = (id: string, amount: number, harder: string) => {
        const sets = [amount, amount, amount]
        const zeros = sessions(at('2026-10-12', 0), at('2026-10-15', 0))
        return step(id, sessions(sets, sets, at('2026-10-19', ...sets)), { reps: '2–3', date: '2026-10-22', others: { [harder]: zeros } }, reps)?.upTo
      }
      expect(upTo('negative-handstand-push-up', 3, 'handstand-push-up')).toBe(4)
      expect(upTo('pike-push-up', 8, 'elevated-pike-push-up')).toBe(10)
    })

    test('each failed move asks for a fifth more than was reached before that one', () => {
      const eighteen = [18, 18, 18]
      const list = sessions(full, full, at('2026-10-19', ...eighteen), at('2026-10-22', ...eighteen), at('2026-11-02', ...eighteen))
      const twice = elsewhere(next, ...failed, at('2026-10-26', 3, 3), at('2026-10-29', 3, 3))
      expect(tuck(list, { ...twice, date: '2026-11-05' })).toMatchObject({ standing: null, upTo: 22 })
      // Weaker after a break, and moved up by hand: only the last one counts.
      const weaker = sessions([20, 20, 20], [20, 20, 20], at('2026-10-19', ...full), at('2026-10-22', ...full), at('2026-11-02', ...full))
      expect(tuck(weaker, { ...twice, date: '2026-11-05' })?.upTo).toBe(18)
    })

    test('of two next steps on a day the better counts', () => {
      const twelve = [12, 12, 12]
      const list = sessions(twelve, twelve, at('2026-10-19', ...twelve))
      const upTo = (oneLeg: number, straddle: number) => {
        const both = [oneLeg, straddle].map((amount) => sessions(at('2026-10-12', amount), at('2026-10-15', amount)))
        const others = { 'one-leg-front-lever': both[0], 'straddle-front-lever': both[1] }
        return advanced(list, { reps: '8–12 s', date: '2026-10-22', others })?.upTo
      }
      expect([upTo(2, 2), upTo(2, 5), upTo(5, 2)]).toEqual([15, 12, 12])
    })

    test('forgotten half a year after the last one', () => {
      const later = (date: string) => tuck(sessions(full, full, at('2027-04-12', ...full)), { ...day, date })
      expect(later('2027-04-14')).toMatchObject({ standing: null, upTo: 18 }) // 181 days after 15 October
      expect(later('2027-04-15')).toMatchObject({ standing: 'once', upTo: 15 }) // 182
    })

    test('nothing more when the last days there went better, or were too far apart', () => {
      const [first, second] = failed
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, first, second, at('2026-10-16', 4)) })?.upTo).toBe(15)
      expect(tuck(since(full, full), { ...day, ...elsewhere(next, second, first) })?.upTo).toBe(18)
      const apart = elsewhere(next, first, at('2026-11-02', 3)) // 21 days
      expect(tuck(sessions(full, full, at('2026-11-05', ...full)), { ...apart, date: '2026-11-09' })?.upTo).toBe(15)
    })

    test('nor for who moved up before the target was reached', () => {
      expect(tuck(since([14, 14, 14], full, full), { ...day, date: '2026-10-26' })).toMatchObject({ standing: 'ready', upTo: 15 })
    })

    test('nor at a harder setting than before the move', () => {
      const exercise = { ...reps, setting: { name: 'Feet to hands', unit: 'cm', harder: 'less' } }
      const others = { 'elevated-pike-push-up': sessions(at('2026-10-12', 1), at('2026-10-15', 1)) }
      const pike = (setting: number) => {
        const [before, now] = [60, setting].map((setting) => ({ sets: [set(8), set(8), set(8)], setting }))
        const list = sessions(before, before, { ...now, date: '2026-10-19' }, { ...now, date: '2026-10-22' })
        return step('pike-push-up', list, { reps: '5–8', date: '2026-10-26', exercise, others }, reps)
      }
      expect(pike(60)).toMatchObject({ standing: null, upTo: 10 })
      expect(pike(55)).toMatchObject({ standing: 'ready', upTo: 8 })
    })

    test('a warm-up at the step below on those days changes nothing', () => {
      const warm = [7, 7]
      const list = sessions(full, full, at('2026-10-12', ...warm), at('2026-10-15', ...warm), at('2026-10-19', ...full), at('2026-10-22', ...full))
      expect(tuck(list, { ...day, date: '2026-10-26' })).toMatchObject({ standing: null, upTo: 18 })
      const longer = [...list.slice(0, 4), ...sessions(at('2026-10-17', ...warm)), ...list.slice(4)]
      const threeDays = elsewhere(next, ...failed, at('2026-10-17', 3))
      expect(tuck(longer, { ...threeDays, date: '2026-10-26' })?.upTo).toBe(18)
      const below = elsewhere('tuck-front-lever', at('2026-10-12', ...warm), at('2026-10-15', ...warm))
      expect(advanced(sessions(...failed), below)?.standing).toBe('back')
    })
  })
})

test('an exercise that notes no amount, or another one than the library counts, can’t be judged', () => {
  for (const exercise of [{ track: 'sets' }, { track: 'climbs' }, { measure: 'reps' }])
    expect(tuck(sessions(full, full), { exercise })).toEqual({ id: 'front-lever', standing: null, to: [], upTo: 15 })
})

test('nothing for an exercise that is no step, or of a skill not followed', () => {
  const day = { date: '2026-10-19', sets: '3', reps: '9–15 s', sessions: sessions(full, full), planned: [], own: [] }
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
