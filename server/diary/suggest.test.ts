import { loggedIn, mealAmounts, mealScores, ranked, usualFoods, type Logged } from './suggest.ts'

let nextId = 1
/** An entry of food in meal on date with amount g (null: a quick add). */
const e = (date: string, meal: string, foodId: number | null, amount: number | null = 100, portionName: string | null = null): Logged => ({
  id: nextId++,
  date,
  meal,
  foodId,
  amount,
  portionName,
  portionCount: portionName ? 1 : null,
})
const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`

describe('mealScores and ranked', () => {
  test('recent days count more than old ones; this meal more than others; older than 60 days not at all', () => {
    const entries = [
      e(day(1), 'breakfast', 1), // old, often
      e(day(2), 'breakfast', 1),
      e(day(3), 'breakfast', 1),
      e(day(29), 'breakfast', 2), // once, yesterday
      e(day(29), 'lunch', 3), // yesterday, elsewhere
      e('2026-09-01', 'breakfast', 4), // 90 days before
    ]
    const scores = mealScores(entries, 'breakfast', day(30))
    expect(ranked(scores, entries)).toEqual([2, 1, 3]) // once yesterday beats three times four weeks ago
    expect(scores.get(1)).toBeCloseTo(3 * 0.5 ** (28 / 14), 1) // 29, 28, 27 days back: about ¼ each
    expect(scores.get(3)).toBeCloseTo(0.15 * 0.5 ** (1 / 14))
  })

  test('another meal counts once, for its latest entry: a daily coffee does not flood lunch', () => {
    const entries = [...Array.from({ length: 20 }, (_, i) => e(day(i + 1), 'breakfast', 1)), e(day(18), 'lunch', 2)]
    expect(ranked(mealScores(entries, 'lunch', day(21)), entries)).toEqual([2, 1])
    expect(mealScores(entries, 'lunch', day(21)).get(1)).toBeCloseTo(0.15 * 0.5 ** (1 / 14))
  })

  test('foods already in the meal that day are left out; foods eaten with them move up', () => {
    const entries = [
      e(day(1), 'lunch', 10), // rice with stew
      e(day(1), 'lunch', 11),
      e(day(5), 'lunch', 12), // pasta, more recent
      e(day(8), 'lunch', 10), // today: rice
    ]
    expect(ranked(mealScores(entries.slice(0, 3), 'lunch', day(8)), entries)).toEqual([12, 10, 11])
    expect(ranked(mealScores(entries, 'lunch', day(8)), entries)).toEqual([11, 12])
    expect(loggedIn(entries, 'lunch', day(8))).toEqual(new Set([10]))
  })

  test('60 days back still counts, 61 not; another meal today counts 0.15 in full; quick adds are no food', () => {
    const entries = [e('2026-10-01', 'dinner', 1), e('2026-09-30', 'dinner', 2), e(day(30), 'lunch', 3), e(day(29), 'dinner', null, null)]
    const scores = mealScores(entries, 'dinner', day(30))
    expect([...scores.keys()].sort()).toEqual([1, 3])
    expect(scores.get(1)).toBeCloseTo(0.5 ** (60 / 14), 6)
    expect(scores.get(3)).toBeCloseTo(0.15, 6)
  })

  test("a food eaten with one already in the meal today gets 0.5 of that day's weight; only from this meal", () => {
    const entries = [
      e(day(1), 'lunch', 10),
      e(day(1), 'lunch', 11), // with rice a week ago
      e(day(1), 'dinner', 13), // the same day, another meal: no lift
      e(day(8), 'lunch', 10), // today: rice
    ]
    const scores = mealScores(entries, 'lunch', day(8))
    expect(scores.get(11)).toBeCloseTo(1.5 * 0.5 ** (7 / 14), 6)
    expect(scores.get(13)).toBeCloseTo(0.15 * 0.5 ** (7 / 14), 6)
  })

  test('in whatever order the entries come: the latest entry in another meal counts; ties go to the latest seen', () => {
    const entries = [e(day(20), 'breakfast', 1), e(day(2), 'breakfast', 1), e(day(20), 'snacks', 2), e(day(3), 'snacks', 3)]
    expect(mealScores(entries, 'lunch', day(21)).get(1)).toBeCloseTo(0.15 * 0.5 ** (1 / 14), 6)
    expect(
      ranked(
        new Map([
          [1, 1],
          [3, 1],
        ]),
        entries,
      ),
    ).toEqual([1, 3])
  })

  test('equal scores: the one logged more recently first; entries after the date do not count', () => {
    const entries = [e(day(3), 'snacks', 1), e(day(3), 'snacks', 2), e(day(10), 'snacks', 3)]
    const scores = mealScores(entries, 'snacks', day(5))
    expect([...scores.keys()].sort()).toEqual([1, 2])
    expect(
      ranked(
        new Map([
          [1, 1],
          [3, 1],
        ]),
        entries,
      ),
    ).toEqual([3, 1])
  })
})

describe('mealAmounts', () => {
  test('last amount in that meal; steady after the same amount 3 times', () => {
    const entries = [
      e(day(1), 'breakfast', 1, 200),
      e(day(2), 'breakfast', 1, 200),
      e(day(3), 'breakfast', 1, 200),
      e(day(3), 'dinner', 1, 50), // elsewhere: not this meal's amount
      e(day(1), 'breakfast', 2, 40),
      e(day(2), 'breakfast', 2, 30),
      e(day(3), 'breakfast', 2, 40),
      e(day(2), 'breakfast', 3, 30, 'Scheibe'),
      e(day(3), 'breakfast', 3, 30, 'Scheibe'),
      e(day(3), 'breakfast', null, null), // a quick add
    ]
    const amounts = mealAmounts(entries, 'breakfast', day(4))
    expect(amounts.get(1)).toEqual({ last: { amount: 200, portionName: null, portionCount: null }, steady: true })
    expect(amounts.get(2)).toEqual({ last: { amount: 40, portionName: null, portionCount: null }, steady: false })
    expect(amounts.get(3)).toEqual({ last: { amount: 30, portionName: 'Scheibe', portionCount: 1 }, steady: false }) // only twice
    expect(mealAmounts(entries, 'dinner', day(4)).get(1)?.last.amount).toBe(50)
  })

  test('steady goes by the last 3 only; the last is the latest by date, then by entry', () => {
    const entries = [e(day(1), 'breakfast', 1, 150), e(day(2), 'breakfast', 1, 200), e(day(3), 'breakfast', 1, 200), e(day(4), 'breakfast', 1, 200)]
    expect(mealAmounts(entries, 'breakfast', day(5)).get(1)?.steady).toBe(true)
    const later = e(day(3), 'breakfast', 2, 80) // entered first, for a later day
    const first = e(day(2), 'breakfast', 2, 60)
    const second = e(day(2), 'breakfast', 2, 40)
    expect(mealAmounts([e(day(5), 'breakfast', 2, 90), first, second], 'breakfast', day(4)).get(2)?.last.amount).toBe(40)
    expect(mealAmounts([first, later], 'breakfast', day(4)).get(2)?.last.amount).toBe(80)
  })
})

describe('usualFoods', () => {
  // coffee every day, oats on 5 of 8 days (300 g mostly), a banana twice
  const breakfast = [
    ...Array.from({ length: 8 }, (_, i) => e(day(i + 1), 'breakfast', 1, 200)),
    ...[1, 2, 4, 6, 7].map((n) => e(day(n), 'breakfast', 2, n === 7 ? 250 : 300)),
    e(day(3), 'breakfast', 3),
    e(day(5), 'breakfast', 3),
  ]

  test('logged on at least half of the days the meal was logged, at least 4 times; the amount taken most often', () => {
    expect(usualFoods(breakfast, 'breakfast', day(9))).toEqual([
      { foodId: 1, amount: { amount: 200, portionName: null, portionCount: null } },
      { foodId: 2, amount: { amount: 300, portionName: null, portionCount: null } },
    ])
  })

  test('exactly half of the days and 4 of them is enough; 28 days back still counts; most days first, then by id', () => {
    const entries = [
      ...[1, 3, 5, 7].map((n) => e(day(n), 'dinner', 5)), // 4 of 8 days, the first seen
      ...[2, 3, 4, 5, 6, 7, 8].map((n) => e(day(n), 'dinner', 9)), // 7 days
      ...[2, 4, 6, 8].map((n) => e(day(n), 'dinner', 4)), // 4 of 8: before 5 by id
    ]
    expect(usualFoods(entries, 'dinner', day(9)).map((usual) => usual.foodId)).toEqual([9, 4, 5])
    // 28 days before 29 Nov is 1 Nov: still in, with its 4 days of food 5.
    expect(usualFoods(entries, 'dinner', day(29)).map((usual) => usual.foodId)).toEqual([9, 4, 5])
    expect(usualFoods(entries, 'dinner', day(30)).map((usual) => usual.foodId)).toEqual([9, 4])
    // The date itself is not one of the days before it.
    expect(usualFoods([...entries, e(day(9), 'dinner', 7)], 'dinner', day(9)).map((usual) => usual.foodId)).toEqual([9, 4, 5])
  })

  test('of amounts taken equally often, the latest', () => {
    const amounts = [250, 300, 250, 300, 200].map((amount, i) => e(day(i + 1), 'breakfast', 2, amount))
    const entries = [...amounts, ...[1, 2, 3, 4, 5].map((n) => e(day(n), 'breakfast', 1))]
    expect(usualFoods(entries, 'breakfast', day(6)).find((usual) => usual.foodId === 2)?.amount.amount).toBe(300)
  })

  test('none with fewer than two left: one already logged that day, or too few days', () => {
    expect(usualFoods([...breakfast, e(day(9), 'breakfast', 1)], 'breakfast', day(9))).toEqual([])
    expect(
      usualFoods(
        breakfast.filter((entry) => entry.date <= day(3)),
        'breakfast',
        day(4),
      ),
    ).toEqual([])
  })

  test('days with only a quick add count as days the meal was logged; older than four weeks do not count', () => {
    const quick = [4, 9, 10, 11, 12].map((n) => e(day(n), 'breakfast', null, null)) // 12 days, oats on 5: under half
    expect(usualFoods([...breakfast, ...quick], 'breakfast', day(13)).map((usual) => usual.foodId)).toEqual([])
    expect(usualFoods(breakfast, 'breakfast', '2026-12-08')).toEqual([]) // 30+ days later
  })
})
