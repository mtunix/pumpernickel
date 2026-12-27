import type { Band } from './bands.ts'
import type { SetValues } from './rules.ts'
import { lighterWeek, stallOf, type StallExercise, type StallSession } from './stall.ts'

const set = (reps: number, weightKg: number | null = null, more: Partial<SetValues> = {}): SetValues => ({
  reps,
  weightKg,
  easierReps: null,
  timedReps: null,
  bands: null,
  ...more,
})
const kg = (weightKg: number, ...reps: number[]) => reps.map((n) => set(n, weightKg))
const banded = (bands: number[] | null, ...reps: number[]) => reps.map((n) => set(n, null, { bands }))

/** A session a week from Tuesday 6 October on, unless a date is given with it. */
type Given = SetValues[] | { sets: SetValues[]; date?: string; setting?: number; rpe?: number; bodyKg?: number; cutShort?: boolean }
const weeks = ['2026-10-06', '2026-10-13', '2026-10-20', '2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17', '2026-11-24']
const sessions = (...list: Given[]): StallSession[] =>
  list.map((given, i) => {
    const { sets, date = weeks[i], setting = null, rpe = null, bodyKg = null, cutShort = false } = Array.isArray(given) ? { sets: given } : given
    return { date, sets, setting, rpe, bodyKg, cutShort }
  })

const weighted: StallExercise = { track: 'weighted' }
const reps: StallExercise = { track: 'amount' }
const nextWeek = '2026-12-01'
const stall = (list: StallSession[], exercise = weighted, on = nextWeek, bands: Band[] = []) => stallOf(list, exercise, bands, on)

const same = kg(40, 8, 8, 8)

describe('a stall: 4 sessions in a row without progress', () => {
  test('the best one, then 4 that are no better; 3 are none yet', () => {
    expect(stall(sessions(same, same, same, same), weighted, '2026-11-03')).toBeNull()
    expect(stall(sessions(same, same, same, same, same), weighted, '2026-11-10')).toEqual({ sessions: 4, since: '2026-10-06', hard: false, held: true })
    expect(stall(sessions(same, same, same, same, same, same), weighted, '2026-11-17')).toMatchObject({ sessions: 5, since: '2026-10-06' })
    expect(stall([])).toBeNull()
  })

  test('held while the last best set lost nothing, whatever the sessions between and the sets after it did', () => {
    const last = (sets: SetValues[]) => stall(sessions(same, same, kg(40, 6), same, sets), weighted, '2026-11-10')
    expect(last(kg(40, 8, 5))).toMatchObject({ held: true })
    expect(last(kg(40, 7, 7, 7))).toMatchObject({ held: false })
    expect(last(kg(39, 8, 8, 8))).toMatchObject({ held: false })
    // A heavier try with fewer reps is nothing to lose; one with as many is.
    const at60 = kg(60, 7, 7)
    expect(stall(sessions(kg(62.5, 2), at60, at60, at60, at60, at60), weighted, '2026-11-17')).toMatchObject({ held: true })
    expect(stall(sessions(kg(62.5, 7), at60, at60, at60, at60), weighted, '2026-11-10')).toMatchObject({ held: false })
    // The same reps at an easier setting (feet further from the hands) are fewer.
    const feet: StallExercise = { track: 'amount', setting: { name: 'Feet', unit: 'cm', harder: 'less' } }
    const at = (setting: number, reps: number) => ({ sets: [set(reps)], setting })
    expect(stall(sessions(at(55, 8), at(55, 8), at(55, 8), at(55, 8), at(55, 8)), feet, '2026-11-10')).toMatchObject({ held: true })
    expect(stall(sessions(at(55, 8), at(55, 8), at(55, 8), at(55, 8), at(60, 8)), feet, '2026-11-10')).toMatchObject({ held: false })
    // One cut short is passed over.
    expect(stall(sessions(same, same, same, same, same, { sets: kg(40, 5), cutShort: true }), weighted, '2026-11-17')).toMatchObject({ held: true })
  })

  test('fewer reps count as no progress as well', () => {
    expect(stall(sessions(same, kg(40, 8, 7, 6), kg(40, 7, 7), same, kg(40, 5)), weighted, '2026-11-10')).toMatchObject({ sessions: 4 })
  })

  test.each<[string, Given[], StallExercise]>([
    ['a heavier set', [same, same, same, kg(41, 5), same], weighted],
    ['one more rep in the best set', [same, same, same, kg(40, 9, 6, 6), same], weighted],
    ['the same best set with more reps in total: 8, 8, 6, then 8, 8, 8', [kg(40, 8, 8, 6), kg(40, 8, 8, 6), kg(40, 8, 8, 6), same, same], weighted],
    ['the same hold with more seconds in total', [[set(30), set(20)], [set(30), set(20)], [set(30), set(20)], [set(30), set(25)], [set(30)]], reps],
    [
      'the same reps with more of the easier variation in total',
      [
        [set(4, null, { easierReps: 4 }), set(4, null, { easierReps: 2 })],
        [set(4, null, { easierReps: 4 }), set(4, null, { easierReps: 2 })],
        [set(4, null, { easierReps: 4 }), set(4, null, { easierReps: 2 })],
        [set(4, null, { easierReps: 4 }), set(4, null, { easierReps: 3 })],
        [set(4)],
      ],
      { track: 'amount', easier: 'Box pistols' },
    ],
  ])('progress ends it: %s', (_, list, exercise) => {
    expect(stall(sessions(...list), exercise, '2026-11-10')).toBeNull()
  })

  test('after a try at a heavier load: more than the last time at the one before it', () => {
    const after = (...list: SetValues[][]) => stall(sessions(kg(60, 8, 8), kg(62.5, 2), ...list), weighted, '2026-11-24')
    expect(after(kg(60, 5, 5), kg(60, 6, 6), kg(60, 7, 7), kg(60, 8, 7))).toBeNull()
    // a better best set there is progress too, with fewer reps in total
    expect(after(kg(60, 5, 5, 5), kg(60, 6, 5), kg(60, 5), kg(60, 5), kg(60, 5))).toBeNull()
    expect(after(kg(60, 8, 8), kg(60, 8, 8), kg(60, 8, 8), kg(60, 8, 7))).toMatchObject({ sessions: 4, since: '2026-10-13' })
  })

  test('what counts there is the most so far, its best set and its total', () => {
    const list = [kg(62.5, 2), kg(60, 5), kg(60, 7), kg(60, 7), kg(60, 7), kg(60, 7), kg(60, 7)]
    expect(stall(sessions(...list), weighted, '2026-11-24')).toEqual({ sessions: 4, since: '2026-10-20', hard: false, held: true })
  })

  test('at a lighter load only what a heavier one in the run has not had yet', () => {
    const after = (heavier: SetValues[], ...list: SetValues[][]) => stall(sessions(heavier, ...list), weighted, '2026-11-10')
    const upTo8 = [kg(60, 5, 5, 5), kg(60, 6, 6, 6), kg(60, 7, 7, 7), kg(60, 8, 8, 8)]
    expect(after(kg(62.5, 8, 8, 8), ...upTo8)).toMatchObject({ sessions: 4, since: '2026-10-06' })
    expect(after(kg(62.5, 7, 7, 7), ...upTo8)).toBeNull() // a better best set than there
    expect(after(kg(62.5, 8, 6, 6), ...upTo8)).toBeNull() // more in total
    expect(after(kg(62.5, 2), kg(60, 8), kg(61, 4), kg(61, 5), kg(61, 5))).toBeNull() // more was at a lighter one only
  })

  test('more reps in total at the load, though the best set was better before', () => {
    const rising = [kg(20, 10, 6, 5), kg(20, 9, 8, 7), kg(20, 9, 9, 8), kg(20, 9, 9, 9), kg(20, 9, 9, 9, 9)]
    expect(stall(sessions(...rising), weighted, '2026-11-10')).toBeNull()
    const upAndDown = [kg(20, 9, 9, 9), kg(20, 9, 8, 7), kg(20, 9, 9, 8), kg(20, 9, 8, 8), kg(20, 9, 9, 9)]
    expect(stall(sessions(...upAndDown), weighted, '2026-11-10')).toMatchObject({ sessions: 4, since: '2026-10-06' })
  })

  test('a session with nothing noted is none', () => {
    expect(stall(sessions(same, same, same, [], same), weighted, '2026-11-10')).toBeNull()
    expect(stall(sessions(same, same, same, [], same, same), weighted, '2026-11-17')).toMatchObject({ sessions: 4 })
  })

  test('reps in total are those at the load of the best set: more at a lighter one are none', () => {
    const topSet = (...light: number[]) => [set(5, 60), ...kg(50, ...light)]
    expect(stall(sessions(topSet(8), topSet(8, 8), topSet(9, 9), topSet(10, 10), topSet(11, 11)), weighted, '2026-11-10')).toMatchObject({ sessions: 4 })
  })

  test('since: the last progress', () => {
    expect(stall(sessions(kg(40, 6), same, same, same, same, same), weighted, '2026-11-17')).toMatchObject({ sessions: 4, since: '2026-10-13' })
  })
})

describe('the run starts again', () => {
  const lastDate = '2026-11-10'

  test('with a lighter week: 5 % less kg or more, not with 2.5 %', () => {
    expect(stall(sessions(same, same, same, kg(38, 8, 8, 8), kg(38, 8, 8, 8)), weighted, lastDate)).toBeNull()
    expect(stall(sessions(same, same, same, kg(39, 8, 8, 8), kg(39, 8, 8, 8)), weighted, lastDate)).toMatchObject({ sessions: 4 })
    // typed in lb, as the exact kg: 95 of 100 lb
    const lb = 0.45359237
    expect(stall(sessions(kg(100 * lb, 8), kg(100 * lb, 8), kg(100 * lb, 8), kg(95 * lb, 8), kg(95 * lb, 8)), weighted, lastDate)).toBeNull()
    // little by little: against the best of the run, not the week before
    expect(stall(sessions(same, kg(39, 8), kg(38.5, 8), kg(38, 8), kg(38, 8)), weighted, lastDate)).toBeNull()
  })

  test('without the kg, and with more help from a negative kg', () => {
    expect(stall(sessions(kg(20, 8), kg(20, 8), kg(20, 8), [set(12)], [set(12)]), weighted, lastDate)).toBeNull()
    expect(stall(sessions(kg(-20, 8), kg(-20, 8), kg(-20, 8), kg(-25, 8), kg(-25, 8)), weighted, lastDate)).toBeNull()
  })

  test('with kg added to body weight: 5 % of both, by the later body weight', () => {
    const pullUps = (...list: [number | null, number | null][]) =>
      stall(sessions(...list.map(([added, bodyKg]) => ({ sets: [set(8, added)], bodyKg: bodyKg ?? undefined }))), weighted, lastDate)
    expect(pullUps([20, 80], [20, 80], [20, 80], [19, 80], [19, 80])).toMatchObject({ sessions: 4 }) // 1 % of 100 kg
    expect(pullUps([20, 80], [20, 80], [20, 80], [15, 80], [15, 80])).toBeNull()
    expect(pullUps([-20, 80], [-20, 80], [-20, 80], [-22.5, 80], [-22.5, 80])).toMatchObject({ sessions: 4 }) // 4 % of 60 kg
    expect(pullUps([-20, 80], [-20, 80], [-20, 80], [-23, 80], [-23, 80])).toBeNull()
    expect(pullUps([20, 80], [20, 78], [20, 76], [20, 74], [20, 74])).toMatchObject({ sessions: 4 }) // a lighter body is no lighter week
    expect(pullUps([20, 80], [20, 78], [20, 76], [19, 74], [19, 74])).toMatchObject({ sessions: 4 }) // 93 of 94 kg, not of 100
    expect(pullUps([20, 80], [20, 80], [20, 80], [15, 85], [15, 85])).toMatchObject({ sessions: 4 }) // 100 of 105 kg
    // known at one of the two dates only: that one for both; at neither: the added kg alone
    expect(pullUps([20, null], [20, null], [20, null], [19, 80], [19, 80])).toMatchObject({ sessions: 4 })
    expect(pullUps([20, 80], [20, 80], [20, 80], [19, null], [19, null])).toMatchObject({ sessions: 4 })
    expect(pullUps([20, null], [20, null], [20, null], [19, null], [19, null])).toBeNull()
  })

  const feet: StallExercise = { track: 'amount', setting: { name: 'Feet to hands', unit: 'cm', harder: 'less' } }
  const at = (setting: number, ...list: number[]) => ({ sets: list.map((n) => set(n)), setting })

  test('not with an easier setting, where a climb to what the harder one had is no progress', () => {
    const climb = (harder: Given) => stall(sessions(harder, at(60, 5), at(60, 6), at(60, 7), at(60, 8)), feet, lastDate)
    expect(climb(at(55, 8))).toMatchObject({ sessions: 4 })
    expect(climb(at(55, 7))).toBeNull()
  })

  test('with a harder setting than the session before, whichever way is harder', () => {
    expect(stall(sessions(at(60, 8), at(60, 8), at(60, 8), at(55, 5), at(55, 5)), feet, lastDate)).toBeNull()
    expect(stall(sessions(at(55, 8), at(60, 8), at(60, 8), at(55, 5), at(55, 5)), feet, lastDate)).toBeNull()
    // the higher box is harder
    const box: StallExercise = { track: 'amount', setting: { name: 'Box', unit: 'cm', harder: 'more' } }
    expect(stall(sessions(at(60, 8), at(60, 8), at(60, 8), at(55, 8), at(55, 8)), box, lastDate)).toMatchObject({ sessions: 4 })
    // an exercise without its setting any more: the values noted don't count
    expect(stall(sessions(at(60, 8), at(60, 8), at(60, 8), at(55, 8), at(55, 8)), reps, lastDate)).toMatchObject({ sessions: 4 })
  })

  test('not with an easier setting: it is no progress', () => {
    expect(stall(sessions(at(55, 8), at(60, 9), at(60, 9), at(60, 9), at(60, 9)), feet, lastDate)).toMatchObject({ sessions: 4, since: '2026-10-06' })
  })

  test('not with more kg at an easier setting, however much lighter the body is by then', () => {
    const weightedFeet = { ...feet, track: 'weighted' }
    const dips = (setting: number, weightKg: number, bodyKg: number) => ({ sets: kg(weightKg, 8), setting, bodyKg })
    const list = [dips(55, 20, 80), dips(60, 21, 74), dips(60, 21, 74), dips(60, 21, 74), dips(60, 21, 74)] // 95 of 100 kg
    expect(stall(sessions(...list), weightedFeet, lastDate)).toMatchObject({ sessions: 4, since: '2026-10-06' })
  })

  test('after a gap of 21 days, also up to the day asked about; not after 20', () => {
    const later = (date: string) => [...sessions(same, same, same, same), ...sessions({ sets: same, date })] // the 4th on 27 October
    expect(stall(later('2026-11-16'), weighted, '2026-11-17')).toMatchObject({ sessions: 4 })
    expect(stall(later('2026-11-17'), weighted, '2026-11-18')).toBeNull()
    const five = sessions(same, same, same, same, same) // up to 3 November
    expect(stall(five, weighted, '2026-11-23')).toMatchObject({ sessions: 4 })
    expect(stall(five, weighted, '2026-11-24')).toBeNull()
  })

  test('after sets that hold what the exercise no longer logs', () => {
    const now = [[set(8)], [set(8)], [set(8)], [set(8)]]
    expect(stall(sessions(kg(20, 8), ...now), reps, lastDate)).toBeNull() // logged kg before
    expect(stall(sessions(banded([1], 8), ...now), weighted, lastDate, bands)).toBeNull() // logged bands before
    expect(stall(sessions([set(8, null, { timedReps: 12 })], ...now), reps, lastDate)).toBeNull() // counted reps in the time before
    expect(stall(sessions([set(8, null, { easierReps: 4 })], ...now), reps, lastDate)).toBeNull() // had an easier variation before
    expect(stall(sessions([set(8)], ...now), reps, lastDate)).toMatchObject({ sessions: 4 })
  })
})

// yellow 3–7 (middle 5), red 7–16 (11.5), blue 11–23 (17)
const band = (id: number, minKg: number, maxKg: number): Band => ({ id, name: String(id), colour: 'red', minKg, maxKg, owned: 2, archived: false })
const bands = [band(1, 3, 7), band(2, 7, 16), band(3, 11, 23)]

describe('with bands', () => {
  const of = (exercise: StallExercise, ...list: Given[]) => stall(sessions(...list), exercise, '2026-11-10', bands)
  const [yellow, red, blue] = [1, 2, 3].map((id) => banded([id], 8, 8))

  test('that resist: stronger is progress, weaker a lighter week', () => {
    const resisted: StallExercise = { track: 'bands' }
    expect(of(resisted, red, red, red, red, red)).toMatchObject({ sessions: 4 })
    expect(of(resisted, red, red, red, blue, blue)).toBeNull()
    expect(of(resisted, red, red, red, yellow, yellow)).toBeNull()
  })

  test('that help: less help is progress, more a lighter week, and none at all the hardest', () => {
    const assisted: StallExercise = { track: 'bands', assisted: true }
    expect(of(assisted, red, red, red, red, red)).toMatchObject({ sessions: 4 })
    expect(of(assisted, red, red, red, yellow, yellow)).toBeNull()
    expect(of(assisted, red, red, red, blue, blue)).toBeNull()
    expect(of(assisted, banded(null, 5), banded(null, 5), banded(null, 5), red, red)).toBeNull()
    expect(of(assisted, banded(null, 5), banded(null, 5), banded(null, 5), banded(null, 5), banded(null, 5))).toMatchObject({ sessions: 4 })
    // help noted as a negative kg goes with them (17.5 kg is a little more than blue's 17); kg added don't
    expect(of(assisted, blue, blue, kg(-17.5, 8, 8), blue, blue)).toMatchObject({ sessions: 4 })
    expect(of(assisted, red, red, kg(5, 8), red, red)).toBeNull()
    // a band not known helped the most: a lighter week after any other, less help than it is progress
    const unknown = banded([9], 8, 8)
    expect(of(assisted, red, red, red, unknown, unknown)).toBeNull()
    expect(of(assisted, unknown, unknown, unknown, blue, blue)).toBeNull()
    expect(of(assisted, unknown, unknown, unknown, unknown, unknown)).toMatchObject({ sessions: 4 })
  })

  test('and kg: the kg first, at the same kg the bands', () => {
    const both: StallExercise = { track: 'weighted_bands' }
    const lift = (weightKg: number, id: number) => [set(5, weightKg, { bands: [id] })]
    expect(of(both, lift(60, 2), lift(60, 2), lift(60, 2), lift(60, 2), lift(60, 2))).toMatchObject({ sessions: 4 })
    expect(of(both, lift(60, 2), lift(60, 2), lift(60, 2), lift(60, 3), lift(60, 3))).toBeNull()
    expect(of(both, lift(60, 2), lift(60, 2), lift(60, 2), lift(60, 1), lift(60, 1))).toBeNull()
  })
})

test('hard: RPE 9 or 10 in at least half of the sessions without progress; none given counts as not hard', () => {
  const felt = (...efforts: (number | undefined)[]) => stall(sessions(...efforts.map((rpe) => ({ sets: same, rpe }))), weighted, '2026-11-10')!.hard
  expect(felt(6, 9, 10, 8, undefined)).toBe(true)
  expect(felt(9, 9, 8, 8, undefined)).toBe(false) // (the first one is the best, not one of the 4)
  expect(felt(undefined, undefined, undefined, undefined, undefined)).toBe(false)
})

test.each(['sets', 'climbs'])('nothing for an exercise that logs no reps per set: %s', (track) => {
  const session = [set(8)]
  expect(stall(sessions(session, session, session, session, session), { track }, '2026-11-10')).toBeNull()
})

describe('the lighter week after a hard stall: 7 days at its load, then back to the one before', () => {
  const hard = (sets: SetValues[]): Given => ({ sets, rpe: 9 })
  const on = (date: string, sets: SetValues[], more: { bodyKg?: number } = {}): Given => ({ sets, date, rpe: 9, ...more })
  const week = (list: Given[], date: string, exercise = weighted) => lighterWeek(sessions(...list), exercise, bands, date, () => false)
  const stalledAt40 = [same, same, same, same, [...kg(40, 8), ...kg(35, 8)]].map(hard) // up to 3 November

  test('stay at the last lighter session: until 7 days after the first', () => {
    const three = [...stalledAt40, on('2026-11-10', kg(35, 8, 8)), on('2026-11-12', kg(34, 8)), on('2026-11-14', kg(36, 8))]
    expect(week(three.slice(0, 5), '2026-11-10')).toBeNull() // still to come
    expect(week(three.slice(0, 6), '2026-11-11')).toEqual({ kg: 35, over: false })
    expect(week(three.slice(0, 7), '2026-11-14')).toEqual({ kg: 34, over: false })
    expect(week(three, '2026-11-16')).toEqual({ kg: 36, over: false })
    const added = { ...weighted, bodyweight: true }
    expect(week([...stalledAt40, on('2026-11-10', [set(12)])], '2026-11-12', added)).toEqual({ kg: null, over: false }) // without any
  })

  test('then back to the heaviest set of the session that stalled: until 14 days after the first', () => {
    const two = [...stalledAt40, on('2026-11-10', kg(35, 8)), on('2026-11-17', kg(35, 8))]
    expect(week(two.slice(0, 6), '2026-11-17')).toEqual({ kg: 40, over: true })
    expect(week(two.slice(0, 6), '2026-11-23')).toEqual({ kg: 40, over: true })
    expect(week(two, '2026-11-19')).toEqual({ kg: 40, over: true }) // a second one doesn't lose the way back
    expect(week(two.slice(0, 6), '2026-11-24')).toBeNull()
    expect(week(two, '2026-11-24')).toBeNull()
  })

  test('until a session is no longer 5 % lighter', () => {
    expect(week([...stalledAt40, on('2026-11-10', kg(35, 8)), on('2026-11-12', kg(40, 5))], '2026-11-13')).toBeNull()
    // … a lighter one after it is the first of another week
    const again = [...stalledAt40, on('2026-11-10', kg(40, 5)), on('2026-11-12', kg(35, 8))]
    expect(week(again, '2026-11-18')).toEqual({ kg: 35, over: false })
    expect(week([...stalledAt40, on('2026-11-10', kg(39, 8))], '2026-11-12')).toBeNull()
  })

  test('only one that was asked for: after a stall, a hard one', () => {
    expect(week([same, same, same, same, kg(35, 8)].map(hard), '2026-11-04')).toBeNull()
    expect(week([same, same, same, same, same, kg(35, 8)], '2026-11-12')).toBeNull()
    expect(week([], '2026-11-12')).toBeNull()
  })

  test('from the stall that asked for it, though the light sessions stall as well', () => {
    const light = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map((date) => on(date, kg(35, 8)))
    expect(week([...stalledAt40, ...light, on('2026-11-09', kg(30, 8))], '2026-11-12')).toEqual({ kg: 40, over: true })
  })

  test('not when other reps were planned when it stalled', () => {
    const lighter = [...stalledAt40, on('2026-11-10', kg(35, 8))]
    const since = (changed: string) => lighterWeek(sessions(...lighter), weighted, bands, '2026-11-12', (date) => date < changed)
    expect(since('2026-11-04')).toBeNull()
    expect(since('2026-11-03')).toEqual({ kg: 35, over: false })
  })

  test('a session without any kg is a lighter one only when they are added to body weight, else they were forgotten', () => {
    const forgot = (date: string) => on(date, [set(8)])
    expect(week([...stalledAt40, forgot('2026-11-10')], '2026-11-12')).toBeNull()
    const between = [...stalledAt40, forgot('2026-11-05'), on('2026-11-10', kg(35, 8)), forgot('2026-11-12')]
    expect(week(between, '2026-11-14')).toEqual({ kg: 35, over: false })
    expect(week(between, '2026-11-17')).toEqual({ kg: 40, over: true })
  })

  test('kg only: not for weaker bands, nor back to 0 kg from help', () => {
    const [red, yellow] = [2, 1].map((id) => hard(banded([id], 8)))
    expect(week([red, red, red, red, red, yellow], '2026-11-17', { track: 'bands' })).toBeNull()
    const lift = (id: number) => hard([set(5, 60, { bands: [id] })])
    expect(week([lift(2), lift(2), lift(2), lift(2), lift(2), lift(1)], '2026-11-17', { track: 'weighted_bands' })).toBeNull()
    const [free, helped] = [kg(0, 8), kg(-20, 8)].map((sets): Given => ({ sets, rpe: 9, bodyKg: 80 }))
    expect(week([free, free, free, free, free, helped], '2026-11-17')).toBeNull()
  })

  test('of kg added to body weight, with the later body weight', () => {
    const pullUps = (added: number, bodyKg: number): Given => ({ sets: kg(added, 8), rpe: 9, bodyKg })
    const stalled = [20, 20, 20, 20, 20].map((added) => pullUps(added, 80))
    expect(week([...stalled, pullUps(10, 80)], '2026-11-17')).toEqual({ kg: 20, over: true })
    expect(week([...stalled, pullUps(19, 74)], '2026-11-17')).toBeNull()
  })
})

describe('a session cut short: the exercise was skipped that day after some sets, as a swap does', () => {
  const short = (...sets: SetValues[]) => ({ sets, cutShort: true })

  test('is none without progress, nor a lighter one that starts the run again, but progress when it was some', () => {
    expect(stall(sessions(same, same, same, same, short(...kg(40, 8))), weighted, '2026-11-10')).toBeNull()
    expect(stall(sessions(same, same, same, same, short(...kg(40, 8)), same), weighted, '2026-11-17')).toMatchObject({ sessions: 4, since: '2026-10-06' })
    expect(stall(sessions(same, same, same, same, short(...kg(20, 10)), same), weighted, '2026-11-17')).toMatchObject({ sessions: 4, since: '2026-10-06' })
    // a better best set, or more there than before
    expect(stall(sessions(same, same, same, same, short(...kg(41, 5)), same), weighted, '2026-11-17')).toBeNull()
    expect(stall(sessions(kg(42, 3), kg(40, 7), kg(40, 7), kg(40, 7), short(...kg(40, 8)), kg(40, 7)), weighted, '2026-11-17')).toBeNull()
  })

  test('is not the lighter week a hard stall asked for', () => {
    const hard = { sets: same, rpe: 9 }
    const list = sessions(hard, hard, hard, hard, hard, short(...kg(20, 10)))
    expect(lighterWeek(list, weighted, [], '2026-11-12', () => false)).toBeNull()
    expect(stall(list, weighted, '2026-11-12')).toMatchObject({ sessions: 4, hard: true })
  })
})
