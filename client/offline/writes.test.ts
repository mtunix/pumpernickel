import type { DiaryDay, DiaryEntry } from '../diary/diary-types.ts'
import type { Energy } from '../energy/nutrition-types.ts'
import type { Day, Week } from '../training/types.ts'
import { applyPending, labelOf, type OverlayContext, type PendingWrite, writes as build } from './writes.ts'

const none = { kcal: 0, protein: 0, carbs: 0, sugar: 0, fat: 0, saturatedFat: 0, fibre: 0, salt: 0 }

function entry(id: number, meal: DiaryEntry['meal'], kcal: number, extra: Partial<DiaryEntry> = {}): DiaryEntry {
  return {
    id,
    date: '2026-11-10',
    meal,
    foodId: 1,
    quick: false,
    name: `Food ${id}`,
    brand: null,
    amount: 100,
    unit: 'g',
    portionName: null,
    portionCount: null,
    nutrients: { ...none, kcal, protein: kcal / 10 },
    portions: [{ name: 'Becher', amount: 150 }],
    createdAt: '2026-11-10T08:00:00Z',
    ...extra,
  }
}

function day(entries: DiaryEntry[]): DiaryDay {
  const meals = (['breakfast', 'lunch', 'dinner', 'snacks'] as const).map((key) => ({
    key,
    name: key,
    entries: entries.filter((e) => e.meal === key),
    totals: { ...none },
  }))
  return { date: '2026-11-10', complete: false, meals, totals: { ...none } }
}

const context = (ids: Record<number, number> = {}, seen: Record<string, unknown> = {}): OverlayContext => ({
  realId: (id) => ids[id] ?? id,
  seen: (url) => structuredClone(seen[url]),
})

const diaryUrl = '/api/days/2026-11-10/diary'

describe('diary', () => {
  test('adds entries logged offline, changes and deletes entries, and sums the meals again', () => {
    const writes: PendingWrite[] = [
      { method: 'POST', url: diaryUrl, optimistic: entry(-5, 'breakfast', 200) },
      { method: 'POST', url: `${diaryUrl}/combo`, optimistic: { entries: [entry(-6, 'lunch', 50), entry(-7, 'lunch', 70)] } },
      { method: 'PUT', url: '/api/diary/1', body: { amount: 50 } },
      { method: 'PUT', url: '/api/diary/-6', body: { meal: 'dinner' } },
      { method: 'DELETE', url: '/api/diary/2' },
      { method: 'PUT', url: '/api/days/2026-11-10/status', body: { complete: true } },
      { method: 'POST', url: '/api/days/2026-11-11/diary', optimistic: entry(-8, 'breakfast', 999) }, // another day
    ]
    const result = applyPending(diaryUrl, day([entry(1, 'breakfast', 100), entry(2, 'breakfast', 300)]), writes, context()) as DiaryDay
    const [breakfast, lunch, dinner] = result.meals
    expect(breakfast.entries.map((e) => [e.id, e.nutrients.kcal])).toEqual([
      [1, 50],
      [-5, 200],
    ])
    expect(breakfast.totals).toMatchObject({ kcal: 250, protein: 25 })
    expect(lunch.entries.map((e) => e.id)).toEqual([-7])
    expect(dinner.entries.map((e) => e.id)).toEqual([-6])
    expect(result.totals.kcal).toBe(370)
    expect(result.complete).toBe(true)
  })

  test('what is logged offline can be copied on the day after, meal by meal; a copy an older version saved says nothing of it', () => {
    const after = (copyable: DiaryDay['copyable'], url: string, optimistic: unknown) =>
      (applyPending('/api/days/2026-11-11/diary', { ...day([]), date: '2026-11-11', copyable }, [{ method: 'POST', url, optimistic }], context()) as DiaryDay)
        .copyable
    const lunch = entry(-5, 'lunch', 300)
    expect(after(['breakfast', 'dinner'], diaryUrl, lunch)).toEqual(['breakfast', 'lunch', 'dinner'])
    expect(after(['lunch'], diaryUrl, lunch)).toEqual(['lunch'])
    expect(after([], `${diaryUrl}/combo`, { entries: [lunch, entry(-6, 'lunch', 50)] })).toEqual(['lunch'])
    expect(after([], '/api/days/2026-11-09/diary', lunch)).toEqual([]) // two days before
    expect(after(undefined, diaryUrl, lunch)).toBeUndefined()
  })

  test('a change to an entry created offline still applies once the real id is known; nothing is added twice', () => {
    const writes: PendingWrite[] = [
      { method: 'POST', url: diaryUrl, optimistic: entry(-5, 'breakfast', 200) },
      { method: 'PUT', url: '/api/diary/-5', body: { amount: 50 } },
    ]
    // the POST reached the server (id 42) while this answer was on its way
    const fromServer = day([entry(42, 'breakfast', 200)])
    const result = applyPending(diaryUrl, fromServer, writes, context({ [-5]: 42 })) as DiaryDay
    expect(result.meals[0].entries.map((e) => [e.id, e.nutrients.kcal])).toEqual([[42, 100]])
  })

  test("a change is the server's (shared/diary/rules.ts), answered as the API does: 2 decimals; one it refuses changes nothing", () => {
    const change = (body: unknown, logged = entry(1, 'lunch', 100)) =>
      (applyPending(diaryUrl, day([logged]), [{ method: 'PUT', url: '/api/diary/1', body }], context()) as DiaryDay).meals.flatMap((m) => m.entries)[0]
    expect(change({ portionName: 'Becher', portionCount: 2 })).toMatchObject({ amount: 300, portionName: 'Becher', portionCount: 2, nutrients: { kcal: 300 } })
    expect(change({ amount: 33.3333 })).toMatchObject({ amount: 33.33, nutrients: { kcal: 33.33, protein: 3.33 } })
    expect(change({ amount: -1, meal: 'dinner' })).toEqual(entry(1, 'lunch', 100))
    const quick = entry(1, 'snacks', 200, { quick: true, amount: null, foodId: null })
    expect(change({ name: '  Riegel ', nutrients: { kcal: 250 } }, quick)).toMatchObject({ name: 'Riegel', nutrients: { kcal: 250, protein: 20 } })
  })
})

type ReadyEnergy = Extract<Energy, { ready: true }>
const energyUrl = '/api/energy/2026-11-10'

/** Counted from a base of 2,000 kcal, with half of the activity kcal added; walking and an exercise planned today. */
const energy = () =>
  ({
    ready: true,
    date: '2026-11-10',
    weight: { kg: 80, asOf: '2026-11-10', count: 7, fewDataPoints: false, weighIn: null, changeKg: null, changePct: null },
    activities: [
      { source: 'manual', id: 9, code: '17200', description: 'Walking', met: 3.5, minutes: 60, kcal: 200, note: '', setMinutes: null, overridden: false },
    ],
    training: { sources: [bouldering], overrides: [], codes: { '15537': { description: 'rock climbing', met: 5.8 } }, planned: true },
    planned: [climbing],
    ...{ bmr: 1750, tdeeSource: 'adaptive', base: 2000, usualActivityKcal: 0, deficit: 0 },
    activityKcal: 200,
    activityShare: 0.5,
    creditedActivityKcal: 100,
    plannedKcal: 1056,
    creditedPlannedKcal: 528,
    target: 2628,
    eaten: { ...none, kcal: 400, protein: 40 },
    left: 2228,
    macros: { proteinG: 160, carbsG: 353, fatG: 64, ratio: { protein: 24, carbs: 54, fat: 22 } },
    nutrients: { fibreMinG: 30, saltMaxG: 6, sugarMaxG: 66, saturatedFatMaxG: 29 },
    week: {
      start: '2026-11-09',
      end: '2026-11-15',
      target: 4628,
      eaten: 3000,
      left: 1628,
      days: [
        { date: '2026-11-09', target: 2000, eaten: 2600 },
        { date: '2026-11-10', target: 2628, eaten: 400 },
      ],
    },
    inputs: {
      settings: {
        ...{ sex: 'male', birthDate: '1990-01-01', heightCm: 180, pal: 1.4, tdeeMode: 'adaptive', adaptiveBaseKcal: 2000, adaptiveActivityKcal: null },
        ...{ goal: 'maintain', goalMode: 'rate', ratePct: 0.5, fixedKcal: 500, activityShare: 0.5 },
        ...{ macroMode: 'perKg', proteinPerKg: 2, fatPerKg: 0.8, proteinPct: 30, carbsPct: 40, fatPct: 30 },
        ...{ fibreMinG: 30, saltMaxG: 6, sugarMaxPct: 10, saturatedFatMaxPct: 10 },
      },
      manualKcal: { 9: 200 },
    },
  }) as unknown as ReadyEnergy

/** Planned today, 1 × 165 min: (5.8 − 1) × 80 kg × 2.75 h = 1,056 kcal. */
const bouldering = {
  ...{ exerciseId: 7, name: 'Bouldering', code: '15537', minutesPerSet: 90, setsDone: 0, skipped: false },
  plan: { sets: '1', minutes: 165, optional: false },
}
const climbing = { code: '15537', description: 'rock climbing', met: 5.8, minutes: 165, kcal: 1056, note: 'Bouldering' }

const added = (id: number, activity: { description: string; met: number; minutes: number }): PendingWrite => ({
  method: 'POST',
  url: '/api/days/2026-11-10/activities',
  optimistic: { source: 'manual', id, code: '01015', kcal: null, note: '', setMinutes: null, overridden: false, ...activity },
})
const boulderingDone: PendingWrite = { method: 'PUT', url: '/api/days/2026-11-10/exercises/7', body: { setsDone: 1 } }

// What follows from the inputs is dayEnergy's (shared/day-energy.test.ts); here: what the changes do to them.
describe('energy', () => {
  test('eaten follows the queued diary writes (from the day as last loaded), the weigh-in, activities and the week too', () => {
    const raw = day([entry(1, 'breakfast', 400)])
    const writes: PendingWrite[] = [
      { method: 'POST', url: diaryUrl, optimistic: entry(-5, 'lunch', 300) },
      { method: 'DELETE', url: '/api/diary/1' },
      { method: 'PUT', url: '/api/weights/2026-11-10', body: { kg: 79.5 } },
      added(-3, { description: 'Cycling', met: 7, minutes: 30 }),
      { method: 'DELETE', url: '/api/activities/9' },
    ]
    const result = applyPending(energyUrl, energy(), writes, context({}, { [diaryUrl]: raw })) as ReadyEnergy
    expect(result.eaten).toMatchObject({ kcal: 300, protein: 30 })
    expect(result.weight).toMatchObject({ weighIn: 79.5, kg: 80 }) // the 7-day weight stays as loaded
    // cycling: (7 − 1) × 80 kg × 0.5 h = 240 kcal, half of it credited; walking (200, 100 credited) gone
    expect(result.activities.map((a) => [a.description, a.kcal])).toEqual([['Cycling', 240]])
    expect(result).toMatchObject({ creditedActivityKcal: 120, target: 2648, left: 2348 })
    expect(result.macros.carbsG).toBe(358) // (2,648 − 4 × 160 − 9 × 64) / 4
    expect(result.week).toMatchObject({ eaten: 2900, target: 4648, left: 1748 })
    expect(result.week.days).toEqual([
      { date: '2026-11-09', target: 2000, eaten: 2600 },
      { date: '2026-11-10', target: 2648, eaten: 300 },
    ])
  })

  test('training minutes set by hand for several activities list them by code, as the server does, not as they were set', () => {
    const minutes = (code: string): PendingWrite => ({ method: 'PUT', url: `/api/days/2026-11-10/training-minutes/${code}`, body: { minutes: 30 } })
    const codes = { 15537: { description: 'rock climbing', met: 5.8 }, '02050': { description: 'resistance training', met: 6 } }
    const before = energy()
    const result = applyPending(
      energyUrl,
      { ...before, training: { ...before.training, codes } },
      [minutes('15537'), minutes('02050')],
      context(),
    ) as ReadyEnergy
    expect(result.activities.filter((a) => a.source === 'training').map((a) => a.code)).toEqual(['02050', '15537'])
  })

  test('eaten is rounded once, as on the server: 100.4 + 0.4 kcal is 101, not 100 + 0.4', () => {
    const raw = day([entry(1, 'breakfast', 100.4)])
    const served = { ...energy(), eaten: { ...none, kcal: 100, protein: 10 } }
    const writes: PendingWrite[] = [{ method: 'POST', url: diaryUrl, optimistic: entry(-5, 'lunch', 0.4) }]
    const result = applyPending(energyUrl, served, writes, context({}, { [diaryUrl]: raw })) as ReadyEnergy
    expect(result.eaten.kcal).toBe(101)
  })

  test("eaten is the entries' sum as the server has it, to 2 decimals: 10.12 + 10.54 + 0.84 kcal is 21.5, so 22 (added up it is 21.499999999999996)", () => {
    const raw = day([entry(1, 'breakfast', 10.12), entry(2, 'breakfast', 10.54)])
    const writes: PendingWrite[] = [{ method: 'POST', url: diaryUrl, optimistic: entry(-5, 'lunch', 0.84) }]
    expect((applyPending(energyUrl, energy(), writes, context({}, { [diaryUrl]: raw })) as ReadyEnergy).eaten.kcal).toBe(22)
  })

  test('a planned session done offline takes the place of Planned; taken back, it is planned again', () => {
    const done = applyPending(energyUrl, energy(), [boulderingDone], context()) as ReadyEnergy
    expect(done).toMatchObject({ planned: [], plannedKcal: 0, activityKcal: 1256, target: 2628 })
    expect(done.activities.map((a) => a.description)).toEqual(['rock climbing', 'Walking'])

    const back = applyPending(energyUrl, energy(), [boulderingDone, { method: 'DELETE', url: '/api/days/2026-11-10/exercises/7' }], context())
    expect(back).toEqual(energy())
  })

  test('the unrounded kcal in inputs follow the activities shown: one laid over the answer with another in it adds up exactly', () => {
    // 3 × 80 kg × 1/60 h = 4 kcal a minute at 4 MET: 4.4 kcal in 1.1 min, twice 8.8.
    const [first, second] = [-3, -4].map((id) => added(id, { description: 'Stairs', met: 4, minutes: 1.1 }))
    const withFirst = applyPending(energyUrl, energy(), [first], context()) as ReadyEnergy
    expect(withFirst.inputs!.manualKcal).toEqual({ 9: 200, [-3]: expect.closeTo(4.4) })
    expect((applyPending(energyUrl, withFirst, [second], context()) as ReadyEnergy).activityKcal).toBe(209)
  })

  test('without the diary loaded, eaten stays as the server says', () => {
    const writes: PendingWrite[] = [{ method: 'POST', url: diaryUrl, optimistic: entry(-5, 'lunch', 300) }]
    expect((applyPending(energyUrl, energy(), writes, context()) as ReadyEnergy).eaten.kcal).toBe(400)
  })

  test('a copy an older version saved, without inputs: lists, eaten and left follow; the target, macros and limits wait for the server', () => {
    const { inputs: _missing, ...copy } = energy()
    const writes = [
      boulderingDone,
      added(-3, { description: 'Cycling', met: 7, minutes: 30 }),
      { method: 'POST' as const, url: diaryUrl, optimistic: entry(-5, 'lunch', 300) },
    ]
    const result = applyPending(energyUrl, structuredClone(copy), writes, context({}, { [diaryUrl]: day([entry(1, 'breakfast', 400)]) })) as ReadyEnergy
    expect(result.activities.map((a) => [a.description, a.kcal])).toEqual([
      ['rock climbing', 1056],
      ['Walking', 200],
      ['Cycling', 240],
    ])
    expect(result.planned).toEqual([])
    expect(result).toMatchObject({ eaten: { kcal: 700 }, left: 2628 - 700, week: { target: 4628, eaten: 3300, left: 1328 } })
    expect(result.week.days[1]).toEqual({ date: '2026-11-10', target: 2628, eaten: 700 })
    const { activityKcal, plannedKcal, target, macros, nutrients } = copy
    expect(result).toMatchObject({ activityKcal, plannedKcal, target, macros, nutrients })
  })

  test('a copy from before the energy sent its training: eaten, left and the activities logged by hand follow, From training stays', () => {
    const { inputs: _inputs, planned: _planned, plannedKcal: _kcal, creditedPlannedKcal: _credited, training: _training, ...copy } = energy()
    const bench = { ...copy.activities[0], source: 'training' as const, id: null, description: 'Bench press', kcal: 40 }
    const walk = added(-3, { description: 'Walk', met: 4.8, minutes: 7 }) // 3.8 × 80 kg × 7/60 h = 35.47 kcal
    const writes = [boulderingDone, walk, { method: 'POST' as const, url: diaryUrl, optimistic: entry(-5, 'lunch', 300) }]
    const served = { ...copy, activities: [bench, ...copy.activities] }
    const result = applyPending(energyUrl, structuredClone(served), writes, context({}, { [diaryUrl]: day([entry(1, 'breakfast', 400)]) })) as ReadyEnergy
    expect(result.activities.map((a) => [a.description, a.kcal])).toEqual([
      ['Bench press', 40],
      ['Walking', 200],
      ['Walk', 35],
    ])
    expect(result).toMatchObject({ eaten: { kcal: 700 }, target: 2628, left: 1928 })
    expect(result).not.toHaveProperty('planned')
  })

  describe('a day without a target yet', () => {
    const weighed = (kg: number): PendingWrite => ({ method: 'PUT', url: '/api/weights/2026-11-10', body: { kg } })
    const removed: PendingWrite = { method: 'DELETE', url: '/api/weights/2026-11-10' }
    const { training } = energy()
    const waiting = { ready: false as const, date: '2026-11-10', activities: [], planned: [{ ...climbing, kcal: null }], training }
    const laid = (served: object, ...writes: PendingWrite[]) => {
      const { weight, planned } = applyPending(energyUrl, structuredClone(served), writes, context()) as Extract<Energy, { ready: false }>
      return [weight?.kg ?? null, weight?.weighIn ?? null, planned![0].kcal]
    }

    test('before any weigh-in the one made offline is the weight the kcal count with: a second replaces it, a removed one takes it back', () => {
      const served = { ...waiting, missing: ['weight'], weight: null }
      expect(laid(served, weighed(80))).toEqual([80, 80, 1056])
      expect(laid(served, weighed(180), weighed(80))).toEqual([80, 80, 1056])
      expect(laid(served, weighed(80), removed)).toEqual([null, null, null])
      expect(laid(served, weighed(80), removed, weighed(80))).toEqual([80, 80, 1056])
    })

    test('a 7-day weight the server gave (the profile is missing) stays, whatever happens to the weigh-in in it', () => {
      const weight = { ...energy().weight, count: 1, fewDataPoints: true, weighIn: 80 }
      const served = { ...waiting, missing: ['profile'], weight, planned: [climbing] }
      expect(laid(served, weighed(180))).toEqual([80, 180, 1056])
      expect(laid(served, removed)).toEqual([80, null, 1056])
    })
  })
})

test('training: sets, details, skip, note, an extra added and one removed', () => {
  const day: Day = {
    date: '2026-11-10',
    note: '',
    efforts: [{ exerciseId: 7, rpe: 8 }],
    bodyKg: null,
    entries: [
      {
        exerciseId: 1,
        name: 'Push-ups',
        sets: '3',
        reps: '10',
        notes: '',
        optional: false,
        setsDone: 2,
        extra: false,
        skipped: false,
        details: [{ setNumber: 2, reps: 9, weightKg: null, easierReps: null, timedReps: null }],
        previous: null,
      },
      { exerciseId: 2, name: 'Rows', sets: '3', reps: '8', notes: '', optional: false, setsDone: 0, extra: false, skipped: false, details: [], previous: null },
      { exerciseId: 3, name: 'Dips', sets: '', reps: '', notes: '', optional: false, setsDone: 1, extra: true, skipped: false, details: [], previous: null },
    ],
  }
  const base = '/api/days/2026-11-10'
  const writes: PendingWrite[] = [
    { method: 'PUT', url: `${base}/exercises/1`, body: { setsDone: 1 } },
    { method: 'PUT', url: `${base}/exercises/1/sets/1`, body: { reps: 12, weightKg: 5 } },
    { method: 'PUT', url: `${base}/exercises/2/skip`, body: {} },
    { method: 'DELETE', url: `${base}/exercises/3` },
    { method: 'PUT', url: `${base}/exercises/4`, body: { setsDone: 0 }, optimistic: { name: 'Plank' } }, // as an app from before addExtra queued it
    { method: 'PUT', url: `${base}/note`, body: { note: 'Tired' } },
    { method: 'PUT', url: `${base}/efforts/0`, body: { rpe: 6 } },
    { method: 'PUT', url: `${base}/efforts/0`, body: { rpe: 7 } },
    { method: 'DELETE', url: `${base}/efforts/7` },
    { method: 'PUT', url: '/api/days/2026-11-11/efforts/0', body: { rpe: 3 } }, // another day
  ]
  const result = applyPending(base, day, writes, context()) as Day
  expect(result.entries.map((e) => [e.name, e.setsDone, e.skipped, e.details.length])).toEqual([
    ['Push-ups', 1, false, 1],
    ['Rows', 0, true, 0],
    ['Plank', 0, false, 0],
  ])
  expect(result.entries[0].details).toEqual([{ setNumber: 1, reps: 12, weightKg: 5, easierReps: null, timedReps: null, bands: null }])
  expect(result.entries[2].extra).toBe(true)
  expect(result.note).toBe('Tired')
  expect(result.efforts).toEqual([{ exerciseId: 0, rpe: 7 }])
})

test('training: an extra added while waiting is on the day once, and takes the sets logged after it; one on it already keeps its sets', () => {
  const extra = { sets: '', reps: '', notes: '', optional: false, extra: true, skipped: false, previous: null }
  const details = [{ setNumber: 1, reps: 8, weightKg: null, easierReps: null, timedReps: null }]
  const day: Day = {
    date: '2026-11-10',
    note: '',
    efforts: [],
    bodyKg: null,
    entries: [{ ...extra, exerciseId: 3, name: 'Dips', setsDone: 2, details }],
  }
  const at = (exerciseId: number, date = '2026-11-10') => ({ date, exerciseId })
  const waiting = [
    build.addExtra(at(3), 'Dips'), // logged on another device meanwhile
    build.addExtra(at(4), 'Plank'),
    build.sets(at(4), 1),
    build.addExtra(at(4), 'Plank'),
    build.addExtra(at(5, '2026-11-11'), 'Rows'), // another day
  ]
  const { entries } = applyPending('/api/days/2026-11-10', day, waiting, context()) as Day
  expect(entries).toEqual([
    { ...extra, exerciseId: 3, name: 'Dips', setsDone: 2, details },
    { ...extra, exerciseId: 4, name: 'Plank', setsDone: 1, details: [] },
  ])
})

test('training: the own effort of an exercise goes with it, with its sets or as an extra without any; one with sets by then keeps it', () => {
  const base = '/api/days/2026-11-10'
  const extra = { sets: '', reps: '', notes: '', optional: false, extra: true, skipped: false, details: [], previous: null }
  const day: Day = {
    date: '2026-11-10',
    note: '',
    efforts: [0, 1, 2, 3].map((exerciseId) => ({ exerciseId, rpe: 7 })),
    bodyKg: null,
    entries: [
      { ...extra, exerciseId: 1, name: 'Bouldering', setsDone: 1 },
      { ...extra, exerciseId: 2, name: 'Board', setsDone: 0 },
      { ...extra, exerciseId: 3, name: 'Yoga', setsDone: 1 },
    ],
  }
  const at = (exerciseId: number) => ({ date: '2026-11-10', exerciseId })
  const result = applyPending(base, day, [build.sets(at(1), null), build.removeExtra(at(2)), build.removeExtra(at(3))], context()) as Day
  expect(result.entries.map((e) => e.name)).toEqual(['Yoga'])
  expect(result.efforts).toEqual([
    { exerciseId: 0, rpe: 7 },
    { exerciseId: 3, rpe: 7 },
  ])
})

describe('a swap waiting', () => {
  const at = { date: '2026-11-10', exerciseId: 1, insteadId: 3 }
  const asked = { sets: '3', reps: '8–12', optional: false }
  const swap = build.swap(at, { name: 'Push-ups', ...asked })
  const back = build.undoSwap(at)
  const removed = build.removeExtra({ date: at.date, exerciseId: 3 })
  const taken = build.sets({ date: at.date, exerciseId: 3 }, null)
  const unskipped = build.skip(at, false)
  const oneSet = build.sets({ date: at.date, exerciseId: 3 }, 1)

  const planned = { notes: '', optional: false, extra: false, skipped: false, details: [], previous: null }
  const day = (): Day => ({
    date: at.date,
    note: '',
    efforts: [{ exerciseId: 3, rpe: 8 }],
    bodyKg: null,
    entries: [
      { ...planned, exerciseId: 1, name: 'Bench press', sets: '4', reps: '8–12', setsDone: 1 },
      { ...planned, exerciseId: 2, name: 'Squats', sets: '3', reps: '5', setsDone: 0 },
    ],
  })
  const onDay = (...writes: PendingWrite[]) => {
    const { entries, efforts } = applyPending('/api/days/2026-11-10', day(), writes, context()) as Day
    return { entries: entries.map((e) => [e.skipped ? `(${e.name})` : e.name, e.sets, e.reps, e.insteadOf]), efforts: efforts.length }
  }
  const [bench, squats] = [
    ['Bench press', '4', '8–12', undefined],
    ['Squats', '3', '5', undefined],
  ]
  const skipped = ['(Bench press)', '4', '8–12', undefined]

  test('on the day: the other comes after the skipped one, with what it takes over; undone, both are as they were', () => {
    expect(onDay(swap).entries).toEqual([skipped, ['Push-ups', '3', '8–12', 1], squats])
    expect(onDay(swap, swap)).toEqual(onDay(swap))
    expect(onDay(swap, back)).toEqual({ entries: [bench, squats], efforts: 0 }) // (its effort goes with it)
    expect(onDay(back)).toEqual({ entries: [bench, squats], efforts: 1 }) // (nothing was swapped)
  })

  test('on the day: with a set it is not taken back; the skip alone undone, or itself removed, it takes over nothing', () => {
    expect(onDay(swap, oneSet, back).entries).toEqual([skipped, ['Push-ups', '3', '8–12', 1], squats])
    expect(onDay(swap, unskipped).entries).toEqual([bench, ['Push-ups', '', '', undefined], squats])
    for (const gone of [removed, taken]) expect(onDay(swap, gone).entries).toEqual([skipped, squats])
  })

  test('on the day: another one swapped in takes the place of the first; one the plan has that day keeps its own sets', () => {
    const dips = build.swap({ ...at, insteadId: 4 }, { name: 'Dips', ...asked })
    expect(onDay(swap, dips).entries).toEqual([skipped, ['Dips', '3', '8–12', 1], ['Push-ups', '', '', undefined], squats])
    expect(onDay(build.swap({ ...at, insteadId: 2 }, { name: 'Squats', ...asked })).entries).toEqual([skipped, squats])
  })

  describe('swapped in for one and then for another, it stands in for the last', () => {
    const forSquats = build.swap({ ...at, exerciseId: 2 }, { name: 'Push-ups', sets: '3', reps: '5', optional: false })

    test('on the day and in what today is counted from', () => {
      expect(onDay(swap, forSquats).entries).toEqual([skipped, ['(Squats)', '3', '5', undefined], ['Push-ups', '3', '5', 2]])
      const source = { setsDone: 0, skipped: false, code: '02054', minutesPerSet: 3 }
      const plan = { sets: '3', minutes: null, optional: false }
      const sources = [
        { ...source, exerciseId: 1, name: 'Bench press', plan },
        { ...source, exerciseId: 2, name: 'Squats', plan },
        { ...source, exerciseId: 3, name: 'Push-ups', plan: null },
      ]
      const energy = { ready: false, activities: [], planned: [], training: { sources, overrides: [], codes: {}, planned: true } } as unknown as Energy
      const today = applyPending('/api/energy/2026-11-10', energy, [swap, forSquats], context()) as Energy
      expect(today.training!.sources.map((s) => [s.skipped, s.plan?.insteadOf])).toEqual([
        [true, undefined],
        [true, undefined],
        [false, 2],
      ])
    })

    test('in the week, also when nothing is planned of the last, which is optional', () => {
      const week: Week = {
        start: '2026-11-09',
        end: '2026-11-15',
        groups: [{ id: 1, name: 'Chest', setsDone: 0, setsPlanned: 0 }],
        sources: { exercises: [{ id: 3, groupIds: [1] }], days: [{ date: at.date, exerciseId: 1, planned: [4], setsDone: 0, skipped: false }] },
      }
      const ifYouLike = build.swap({ ...at, exerciseId: 2 }, { name: 'Push-ups', sets: '3', reps: '5', optional: true })
      const planned = (...writes: PendingWrite[]) =>
        (applyPending('/api/weeks/2026-11-09', structuredClone(week), writes, context()) as Week).groups[0]!.setsPlanned
      expect([planned(swap), planned(swap, ifYouLike)]).toEqual([4, 0])
    })
  })

  test('on the day: planned twice, both are skipped, and to do again once it is undone', () => {
    const { entries } = day()
    const twice = { ...day(), entries: [...entries, { ...entries[0]!, sets: '2' }] }
    const skips = (...writes: PendingWrite[]) =>
      (applyPending('/api/days/2026-11-10', structuredClone(twice), writes, context()) as Day).entries.map((e) => e.skipped)
    expect(skips(swap)).toEqual([true, false, false, true])
    expect(skips(build.skip(at, true))).toEqual([true, false, true])
    expect(skips(swap, back)).toEqual([false, false, false])
  })

  test('in the week: the sets still to do go over to the other, and back', () => {
    const week: Week = {
      start: '2026-11-09',
      end: '2026-11-15',
      groups: [
        { id: 1, name: 'Chest', setsDone: 1, setsPlanned: 3 },
        { id: 2, name: 'Triceps', setsDone: 0, setsPlanned: 0 },
      ],
      sources: {
        exercises: [
          { id: 1, groupIds: [1] },
          { id: 3, groupIds: [1, 2] },
        ],
        days: [{ date: at.date, exerciseId: 1, planned: [4], setsDone: 1, skipped: false }],
      },
    }
    const count = (...writes: PendingWrite[]) =>
      (applyPending('/api/weeks/2026-11-09', structuredClone(week), writes, context()) as Week).groups.map((g) => [g.setsDone, g.setsPlanned])
    const over = [
      [1, 3],
      [0, 3],
    ]
    const none = [
      [1, 0],
      [0, 0],
    ]
    const before = [
      [1, 3],
      [0, 0],
    ]
    expect(count(swap)).toEqual(over)
    expect(count(swap, oneSet)).toEqual([
      [2, 2],
      [1, 2],
    ])
    expect(count(swap, back)).toEqual(before)
    expect(count(swap, unskipped)).toEqual(before)
    // Skipped again after its skip was undone, the swap stays ended: the other's set counts, and none are to come.
    expect(count(swap, oneSet, unskipped, build.skip(at, true))).toEqual([
      [2, 0],
      [1, 0],
    ])
    expect(count(build.swap(at, { name: 'Push-ups', ...asked, optional: true }))).toEqual(none) // (planned twice, the first optional)
    for (const gone of [removed, taken]) expect(count(swap, gone)).toEqual(none)
    const session = build.swap(at, { name: 'Bouldering', sets: '', reps: '', optional: false })
    expect(count(session)).toEqual(none) // it takes over nothing
    expect(count(session, back)).toEqual(before)
  })

  test('in what today is counted from: the other is planned instead, in its own minutes, and nothing is once it is removed', () => {
    const source = { setsDone: 0, skipped: false, plan: null }
    const sources = [
      { ...source, exerciseId: 1, name: 'Bench press', code: '02054', minutesPerSet: 3, setsDone: 1, plan: { sets: '4', minutes: 40, optional: false } },
      { ...source, exerciseId: 3, name: 'Push-ups', code: '02022', minutesPerSet: 2 },
    ]
    const energy = { ready: false, activities: [], planned: [], training: { sources, overrides: [], codes: {}, planned: true } } as unknown as Energy
    const plans = (...writes: PendingWrite[]) =>
      (applyPending('/api/energy/2026-11-10', structuredClone(energy), writes, context()) as Energy).training!.sources.map((s) =>
        s.skipped ? 'skipped' : s.plan,
      )
    const own = sources[0].plan
    expect(plans(swap)).toEqual(['skipped', { sets: '3', minutes: null, optional: false, insteadOf: 1 }])
    expect(plans(swap, back)).toEqual([own, null])
    expect(plans(swap, unskipped)).toEqual([own, null])
    expect(plans(swap, oneSet, back)).toEqual(plans(swap))
    for (const gone of [removed, taken]) expect(plans(swap, gone)).toEqual(['skipped', null])
  })
})

test('the Training week: sets and skips waiting count as the server will count them, in the week they are of only', () => {
  const week: Week = {
    start: '2026-11-09',
    end: '2026-11-15',
    groups: [
      { id: 1, name: 'Chest', setsDone: 2, setsPlanned: 5 },
      { id: 2, name: 'Back', setsDone: 2, setsPlanned: 3 },
    ],
    sources: {
      exercises: [
        { id: 1, groupIds: [1] }, // push-ups
        { id: 2, groupIds: [1, 2] }, // rows
        { id: 3, groupIds: [2] }, // pull-ups
      ],
      days: [
        { date: '2026-11-09', exerciseId: 2, planned: [], setsDone: 2, skipped: false }, // Monday, over
        { date: '2026-11-10', exerciseId: 1, planned: [3], setsDone: 0, skipped: false },
        { date: '2026-11-11', exerciseId: 2, planned: [2], setsDone: 0, skipped: false },
        { date: '2026-11-12', exerciseId: 3, planned: [1], setsDone: 0, skipped: false },
      ],
    },
  }
  const at = (date: string, exerciseId: number) => ({ date, exerciseId })
  const count = (...writes: PendingWrite[]) =>
    (applyPending('/api/weeks/2026-11-09?from=2026-11-10', structuredClone(week), writes, context()) as Week).groups.map((g) => [g.setsDone, g.setsPlanned])
  const tuesday = '2026-11-10'

  expect(count(build.sets(at(tuesday, 1), 1), build.sets(at(tuesday, 1), 2))).toEqual([
    [4, 3],
    [2, 3],
  ])
  expect(count(build.skip(at('2026-11-11', 2), true))).toEqual([
    [2, 3],
    [2, 1],
  ])
  expect(count(build.skip(at('2026-11-11', 2), true), build.skip(at('2026-11-11', 2), false))).toEqual([
    [2, 5],
    [2, 3],
  ])
  expect(count(build.addExtra(at(tuesday, 3), 'Pull-ups'), build.sets(at(tuesday, 3), 4))).toEqual([
    [2, 5],
    [6, 3], // an extra that day: Thursday's stay planned
  ])
  expect(count(build.sets(at('2026-11-09', 2), null))).toEqual([
    [0, 5],
    [0, 3],
  ])
  expect(count(build.sets(at('2026-11-08', 1), 5), build.sets(at('2026-11-16', 1), 5))).toEqual([
    [2, 5],
    [2, 3],
  ])

  // Rows help the chest: with secondary groups counted as half, so do the sets waiting.
  const { exercises, days } = week.sources!
  const helping = exercises.map((exercise) => (exercise.id === 2 ? { ...exercise, secondaryGroupIds: [1] } : exercise))
  const halves: Week = { ...week, sources: { exercises: helping, counting: 'half', days } }
  const counted = applyPending('/api/weeks/2026-11-09', structuredClone(halves), [build.sets(at('2026-11-11', 2), 1)], context()) as Week
  expect(counted.groups.map((g) => [g.setsDone, g.setsPlanned])).toEqual([
    [1.5, 3.5],
    [3, 2],
  ])

  const { sources: _, ...before } = week // saved on the phone before it came with them: stays as it was
  expect(applyPending('/api/weeks/2026-11-09', structuredClone(before), [build.sets(at(tuesday, 1), 1)], context())).toEqual(before)
})

test('training: of an exercise planned twice that day, both entries have the sets logged while waiting, as the server sends them', () => {
  const entry = { name: 'Push-ups', sets: '3', reps: '10', notes: '', optional: false, setsDone: 1, extra: false, skipped: false, details: [], previous: null }
  const day: Day = { date: '2026-11-10', note: '', efforts: [], bodyKg: null, entries: [1, 2, 1].map((exerciseId) => ({ ...entry, exerciseId })) }
  const at = { date: '2026-11-10', exerciseId: 1 }
  const detail = { reps: 9, weightKg: null, easierReps: null, timedReps: null, bands: null }
  const waiting = [build.sets(at, 2), build.setDetail({ ...at, setNumber: 2 }, detail)]
  const { entries } = applyPending('/api/days/2026-11-10', day, waiting, context()) as Day
  const logged = { setsDone: 2, details: [{ setNumber: 2, ...detail }] }
  expect(entries).toEqual([
    { ...entry, exerciseId: 1, ...logged },
    { ...entry, exerciseId: 2 },
    { ...entry, exerciseId: 1, ...logged },
  ])
})

test("training: a set's bands, sorted; bands alone keep a set, an empty list (or what no bands are) is none", () => {
  const entry = { name: 'Band rows', sets: '3', reps: '12', notes: '', optional: false, setsDone: 3, extra: false, skipped: false, details: [], previous: null }
  const day: Day = { date: '2026-11-10', note: '', efforts: [], bodyKg: null, entries: [{ exerciseId: 1, ...entry }] }
  const url = (set: number) => `/api/days/2026-11-10/exercises/1/sets/${set}`
  const writes: PendingWrite[] = [
    { method: 'PUT', url: url(1), body: { reps: 12, bands: [5, 3, 3] } },
    { method: 'PUT', url: url(2), body: { bands: [5] } },
    { method: 'PUT', url: url(3), body: { reps: 10, bands: [3] } },
    { method: 'PUT', url: url(3), body: { reps: 10, bands: [] } },
    { method: 'PUT', url: url(2), body: { bands: '5' } }, // (the server refuses it)
  ]
  const result = applyPending('/api/days/2026-11-10', day, writes, context()) as Day
  const none = { weightKg: null, easierReps: null, timedReps: null }
  expect(result.entries[0].details).toEqual([
    { setNumber: 1, reps: 12, ...none, bands: [3, 3, 5] },
    { setNumber: 3, reps: 10, ...none, bands: null },
  ])
})

test('training: a setting applies from its date on, on that day and later ones', () => {
  const pike = (setting: Day['entries'][number]['setting']): Day => ({
    date: '2026-12-08',
    note: '',
    efforts: [],
    bodyKg: null,
    entries: [
      {
        exerciseId: 4,
        name: 'Pike push-ups',
        sets: '4',
        reps: '4–8',
        notes: '',
        optional: false,
        setsDone: 0,
        extra: false,
        skipped: false,
        details: [],
        previous: null,
        setting,
      },
    ],
  })
  const write = (date: string, value: number | null): PendingWrite => ({ method: 'PUT', url: `/api/days/${date}/exercises/4/setting`, body: { value } })
  const settingOf = (date: string, setting: Day['entries'][number]['setting'], writes: PendingWrite[]) =>
    (applyPending(`/api/days/${date}`, { ...pike(setting), date }, writes, context()) as Day).entries[0].setting

  expect(settingOf('2026-12-08', { value: 60, since: '2026-11-24' }, [write('2026-12-08', 55)])).toEqual({ value: 55, since: '2026-12-08' })
  expect(settingOf('2026-12-15', { value: 60, since: '2026-11-24' }, [write('2026-12-08', 55)])).toEqual({ value: 55, since: '2026-12-08' })
  expect(settingOf('2026-12-15', { value: 50, since: '2026-12-10' }, [write('2026-12-08', 55)])).toEqual({ value: 50, since: '2026-12-10' }) // a later change stays
  expect(settingOf('2026-12-01', { value: 60, since: '2026-11-24' }, [write('2026-12-08', 55)])).toEqual({ value: 60, since: '2026-11-24' }) // before it
  expect(settingOf('2026-12-08', null, [write('2026-12-08', null)])).toBeNull() // taken back: the server says what applies
})

test("training: a setting's before fills in the session before that had none", () => {
  const pike = (previous: Day['entries'][number]['previous']): Day => ({
    date: '2026-12-08',
    note: '',
    efforts: [],
    bodyKg: null,
    entries: [
      {
        exerciseId: 4,
        name: 'Pike push-ups',
        sets: '4',
        reps: '4–8',
        notes: '',
        optional: false,
        setsDone: 0,
        extra: false,
        skipped: false,
        details: [],
        previous,
        setting: null,
      },
    ],
  })
  const write: PendingWrite = { method: 'PUT', url: '/api/days/2026-12-08/exercises/4/setting', body: { value: 55, before: 60 } }
  const previousOf = (previous: Day['entries'][number]['previous']) =>
    (applyPending('/api/days/2026-12-08', pike(previous), [write], context()) as Day).entries[0].previous

  const session = { date: '2026-12-01', details: [] }
  expect(previousOf(session)).toEqual({ ...session, setting: 60 })
  expect(previousOf({ ...session, setting: 65 })).toEqual({ ...session, setting: 65 }) // it had one: it stays
})

test('training: efforts stay in the order of their exercises', () => {
  const day: Day = { date: '2026-11-10', note: '', efforts: [{ exerciseId: 7, rpe: 8 }], bodyKg: null, entries: [] }
  const writes: PendingWrite[] = [{ method: 'PUT', url: '/api/days/2026-11-10/efforts/2', body: { rpe: 6 } }]
  expect((applyPending('/api/days/2026-11-10', day, writes, context()) as Day).efforts).toEqual([
    { exerciseId: 2, rpe: 6 },
    { exerciseId: 7, rpe: 8 },
  ])
})

test('weigh-ins and waist in their date range', () => {
  const writes: PendingWrite[] = [
    { method: 'PUT', url: '/api/weights/2026-11-10', body: { kg: 80 } },
    { method: 'DELETE', url: '/api/weights/2026-11-08' },
    { method: 'PUT', url: '/api/weights/2025-01-01', body: { kg: 90 } }, // outside
    { method: 'PUT', url: '/api/waist/2026-11-09', body: { cm: 88, neckCm: 39 } },
  ]
  const weights = {
    weighIns: [
      { date: '2026-11-08', kg: 81 },
      { date: '2026-11-09', kg: 80.5 },
    ],
    averages: [],
  }
  expect(applyPending('/api/weights?from=2026-11-01&to=2026-11-10', weights, writes, context())).toEqual({
    weighIns: [
      { date: '2026-11-09', kg: 80.5 },
      { date: '2026-11-10', kg: 80 },
    ],
    averages: [],
  })
  const waist = { date: '2026-11-10', cm: null, neckCm: null, last: { date: '2026-11-02', cm: 90 }, lastNeck: null, bodyFatPct: null }
  expect(applyPending('/api/waist/2026-11-10', waist, writes, context())).toEqual({
    ...waist,
    last: { date: '2026-11-09', cm: 88 },
    lastNeck: { date: '2026-11-09', cm: 39 },
  })
  const rows = [{ date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null }]
  expect(applyPending('/api/waist?from=2026-11-01&to=2026-11-30', rows, writes, context())).toEqual([
    { date: '2026-11-02', cm: 90, neckCm: null, bodyFatPct: null },
    { date: '2026-11-09', cm: 88, neckCm: 39, bodyFatPct: null },
  ])
})

test('supplement ticks on their day', () => {
  const item = (id: number, amount: number | null) => ({ id, name: `S${id}`, dose: 5, unit: 'g', waterKg: null, archived: false, position: id, amount })
  const supplements = { date: '2026-11-10', items: [item(1, null), item(2, 3), item(3, null)], creatine: [] }
  const writes: PendingWrite[] = [
    { method: 'PUT', url: '/api/supplements/1/intake/2026-11-10', body: {} }, // the usual dose
    { method: 'DELETE', url: '/api/supplements/2/intake/2026-11-10' },
    { method: 'PUT', url: '/api/supplements/3/intake/2026-11-10', body: { amount: 20 } },
    { method: 'PUT', url: '/api/supplements/3/intake/2026-11-09', body: { amount: 1 } }, // another day
  ]
  expect(
    (applyPending('/api/supplements/day/2026-11-10', supplements, writes, context()) as typeof supplements).items.map(
      (i: { amount: number | null }) => i.amount,
    ),
  ).toEqual([5, null, 20])
})

test('other answers and an empty queue pass through unchanged', () => {
  const data = { a: 1 }
  expect(applyPending('/api/plan', data, [{ method: 'PUT', url: '/api/weights/2026-11-10', body: { kg: 80 } }], context())).toBe(data)
  expect(applyPending(diaryUrl, data, [], context())).toBe(data)
})

test("each builder's write is recognised as its kind: its url, its body and its label", () => {
  const date = '2026-11-10'
  const logged = entry(-5, 'breakfast', 200)
  const activity = {
    source: 'manual',
    id: -3,
    code: '01015',
    description: 'Cycling',
    met: 7,
    minutes: 30,
    kcal: null,
    note: '',
    setMinutes: null,
    overridden: false,
  } as const
  const exercise = { date, exerciseId: 4 }
  const values = { reps: 12, weightKg: 5, easierReps: null, timedReps: null }
  const cases: [PendingWrite, PendingWrite, string][] = [
    [
      build.logFood({ date }, { meal: 'breakfast', foodId: 1, amount: 100 }, logged),
      { method: 'POST', url: diaryUrl, body: { meal: 'breakfast', foodId: 1, amount: 100 }, optimistic: logged },
      'Log food · “Food -5” · 2026-11-10',
    ],
    [
      build.logCombo({ date }, { comboId: 2, meal: 'lunch', items: [] }, { entries: [logged] }),
      { method: 'POST', url: `${diaryUrl}/combo`, body: { comboId: 2, meal: 'lunch', items: [] }, optimistic: { entries: [logged] } },
      'Log combo · 2026-11-10',
    ],
    [
      build.climbs(exercise, { colourId: 3, flashes: 1, sends: 0, tries: 2 }),
      { method: 'PUT', url: '/api/days/2026-11-10/exercises/4/climbs/3', body: { flashes: 1, sends: 0, tries: 2 } },
      'Boulders · 2026-11-10',
    ],
    [build.changeEntry({ id: -6 }, { amount: 50 }), { method: 'PUT', url: '/api/diary/-6', body: { amount: 50 } }, 'Change entry'],
    [build.deleteEntry({ id: 2 }), { method: 'DELETE', url: '/api/diary/2' }, 'Delete entry'],
    [build.dayComplete({ date }, true), { method: 'PUT', url: '/api/days/2026-11-10/status', body: { complete: true } }, 'Day complete · 2026-11-10'],
    [build.weighIn({ date }, 80), { method: 'PUT', url: '/api/weights/2026-11-10', body: { kg: 80 } }, 'Weigh-in · 2026-11-10'],
    [build.weighIn({ date }, null), { method: 'DELETE', url: '/api/weights/2026-11-10' }, 'Weigh-in · 2026-11-10'],
    [
      build.supplementIntake({ id: 3, date }, 20, 'Creatine'),
      { method: 'PUT', url: '/api/supplements/3/intake/2026-11-10', body: { amount: 20 }, optimistic: { name: 'Creatine' } },
      'Supplement · “Creatine” · 2026-11-10',
    ],
    [build.supplementIntake({ id: 3, date }, null, 'Creatine'), { method: 'DELETE', url: '/api/supplements/3/intake/2026-11-10' }, 'Supplement · 2026-11-10'],
    [build.waist({ date }, { cm: 88, neckCm: 39 }), { method: 'PUT', url: '/api/waist/2026-11-10', body: { cm: 88, neckCm: 39 } }, 'Waist · 2026-11-10'],
    [build.waist({ date }, null), { method: 'DELETE', url: '/api/waist/2026-11-10' }, 'Waist · 2026-11-10'],
    [
      build.addActivity({ date }, { code: '01015', minutes: 30, note: '' }, activity),
      { method: 'POST', url: '/api/days/2026-11-10/activities', body: { code: '01015', minutes: 30, note: '' }, optimistic: activity },
      'Add activity · 2026-11-10',
    ],
    [build.deleteActivity({ id: -3 }), { method: 'DELETE', url: '/api/activities/-3' }, 'Delete activity'],
    [
      build.trainingMinutes({ date, code: '02050' }, 45),
      { method: 'PUT', url: '/api/days/2026-11-10/training-minutes/02050', body: { minutes: 45 } },
      'Training minutes · 2026-11-10',
    ],
    [
      build.trainingMinutes({ date, code: '02050' }, null),
      { method: 'DELETE', url: '/api/days/2026-11-10/training-minutes/02050' },
      'Training minutes · 2026-11-10',
    ],
    [build.sets(exercise, 2), { method: 'PUT', url: '/api/days/2026-11-10/exercises/4', body: { setsDone: 2 } }, 'Sets · 2026-11-10'],
    [
      build.addExtra(exercise, 'Plank'),
      { method: 'PUT', url: '/api/days/2026-11-10/extras/4', body: {}, optimistic: { name: 'Plank' } },
      'Sets · “Plank” · 2026-11-10',
    ],
    [build.sets(exercise, null), { method: 'DELETE', url: '/api/days/2026-11-10/exercises/4' }, 'Sets · 2026-11-10'],
    [
      build.setDetail({ ...exercise, setNumber: 1 }, values),
      { method: 'PUT', url: '/api/days/2026-11-10/exercises/4/sets/1', body: values },
      'Sets · 2026-11-10',
    ],
    [build.skip(exercise, true), { method: 'PUT', url: '/api/days/2026-11-10/exercises/4/skip', body: {} }, 'Sets · 2026-11-10'],
    [build.skip(exercise, false), { method: 'DELETE', url: '/api/days/2026-11-10/exercises/4/skip' }, 'Sets · 2026-11-10'],
    [
      build.swap({ ...exercise, insteadId: 7 }, { name: 'Plank', sets: '3', reps: '', optional: true }),
      {
        method: 'PUT',
        url: '/api/days/2026-11-10/exercises/4/instead/7',
        body: {},
        optimistic: { name: 'Plank', sets: '3', reps: '', optional: true },
      },
      'Sets · “Plank” · 2026-11-10',
    ],
    [build.undoSwap({ ...exercise, insteadId: 7 }), { method: 'DELETE', url: '/api/days/2026-11-10/exercises/4/instead/7' }, 'Sets · 2026-11-10'],
    [build.setting(exercise, 55), { method: 'PUT', url: '/api/days/2026-11-10/exercises/4/setting', body: { value: 55 } }, 'Setting · 2026-11-10'],
    [
      build.setting(exercise, 55, 60),
      { method: 'PUT', url: '/api/days/2026-11-10/exercises/4/setting', body: { value: 55, before: 60 } },
      'Setting · 2026-11-10',
    ],
    [build.dayNote({ date }, 'Tired'), { method: 'PUT', url: '/api/days/2026-11-10/note', body: { note: 'Tired' } }, 'Day note · 2026-11-10'],
    [build.effort({ date, exerciseId: 0 }, 7), { method: 'PUT', url: '/api/days/2026-11-10/efforts/0', body: { rpe: 7 } }, 'Effort · 2026-11-10'],
    [build.effort({ date, exerciseId: 0 }, null), { method: 'DELETE', url: '/api/days/2026-11-10/efforts/0' }, 'Effort · 2026-11-10'],
  ]
  for (const [built, expected, label] of cases) {
    expect(built).toEqual(expected)
    expect(labelOf(built.method, built.url, built.optimistic)).toBe(label)
  }
  // and the overlay reads what they carry
  const changed = applyPending(
    diaryUrl,
    day([entry(1, 'breakfast', 100)]),
    [build.changeEntry({ id: 1 }, { amount: 50 }), build.logFood({ date }, {}, logged)],
    context(),
  ) as DiaryDay
  expect(changed.meals[0].entries.map((e) => [e.id, e.nutrients.kcal])).toEqual([
    [1, 50],
    [-5, 200],
  ])
})

describe('boulders of a session', () => {
  const bouldering = { name: 'Bouldering', sets: '1', reps: 'session', notes: '', optional: false, extra: false, skipped: false, details: [], previous: null }
  const at = { date: '2026-11-10', exerciseId: 7 }
  const row = (colourId: number, flashes: number, sends = 0, tries = 0) => ({ colourId, flashes, sends, tries })
  const dayWith = (session: Partial<Day['entries'][number]>, writes: PendingWrite[]) => {
    const day: Day = { date: at.date, note: '', efforts: [], bodyKg: null, entries: [{ exerciseId: 7, setsDone: 0, ...bouldering, ...session }] }
    return (applyPending('/api/days/2026-11-10', day, writes, context()) as Day).entries[0]
  }

  test('the first logs the session, the same twice counts once; taking the session back takes them', () => {
    const climbed = [build.climbs(at, row(3, 1)), build.climbs(at, row(3, 1)), build.climbs(at, row(2, 0, 2))]
    expect(dayWith({}, climbed)).toMatchObject({ setsDone: 1, climbs: [row(2, 0, 2), row(3, 1)] })
    const without = { exerciseId: 7, ...bouldering }
    expect(dayWith({}, [...climbed, build.sets(at, 0)])).toEqual({ ...without, setsDone: 0 })
    expect(dayWith({}, [...climbed, build.sets(at, null)])).toEqual({ ...without, setsDone: 0 })
    expect(dayWith({}, [...climbed, build.sets(at, 2)])).toMatchObject({ setsDone: 2, climbs: [row(2, 0, 2), row(3, 1)] })
  })

  test('a row of 0 goes, the session stays; what the server refuses changes nothing', () => {
    expect(dayWith({ setsDone: 1, climbs: [row(3, 1)] }, [build.climbs(at, row(3, 0))])).toEqual({ exerciseId: 7, ...bouldering, setsDone: 1 })
    expect(dayWith({}, [build.climbs(at, row(3, 0))])).toEqual({ exerciseId: 7, ...bouldering, setsDone: 0 })
    expect(dayWith({}, [build.climbs(at, row(3, 100))])).toEqual({ exerciseId: 7, ...bouldering, setsDone: 0 })
  })

  test('on a day without the session (taken off on another device), a row of 0 puts none on it, one with a boulder does', () => {
    const entriesWith = (write: PendingWrite) => {
      const day: Day = { date: at.date, note: '', efforts: [], bodyKg: null, entries: [] }
      return (applyPending('/api/days/2026-11-10', day, [write], context()) as Day).entries.map((entry) => [entry.exerciseId, entry.setsDone])
    }
    expect(entriesWith(build.climbs(at, row(3, 0)))).toEqual([])
    expect(entriesWith(build.climbs(at, row(3, 1)))).toEqual([[7, 1]])
  })

  test('the week counts the session as one set, however many boulders', () => {
    const week = (setsDone: number, planned: number[]): Week => ({
      start: '2026-11-09',
      end: '2026-11-15',
      groups: [{ id: 1, name: 'Forearms', setsDone: 0, setsPlanned: 0 }],
      sources: { exercises: [{ id: 7, groupIds: [1] }], days: planned.length ? [{ date: at.date, exerciseId: 7, planned, setsDone, skipped: false }] : [] },
    })
    const counted = (data: Week, writes: PendingWrite[]) => {
      const [group] = (applyPending('/api/weeks/2026-11-09', data, writes, context()) as Week).groups
      return [group.setsDone, group.setsPlanned]
    }
    const climbed = [build.climbs(at, row(3, 1)), build.climbs(at, row(2, 5))]
    expect(counted(week(0, [1]), climbed)).toEqual([1, 0])
    expect(counted(week(0, []), climbed)).toEqual([1, 0]) // an extra
    expect(counted(week(2, [1]), climbed)).toEqual([2, 0])
    expect(counted(week(0, [1]), [build.climbs(at, row(3, 0))])).toEqual([0, 1])
  })
})
