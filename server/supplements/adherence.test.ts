import { adherence, type Intake } from './adherence.ts'

// The week 9–15 Nov 2026, Monday to Sunday.
const monday = '2026-11-09'
const sunday = '2026-11-15'
const week = ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']
const none = new Set<string>()

const daily = { id: 1, dose: 2, schedule: 'daily', weekdays: null } as const
const taken = (id: number, amounts: [string, number][]): Intake[] => amounts.map(([date, amount]) => ({ supplementId: id, date, amount }))

test('the days complete at the dose and the partial ones among the days due: "Omega-3 5/7 + 2 partial"', () => {
  const intakes = taken(
    1,
    week.map((date, i) => [date, i < 5 ? 2 : 1]),
  )
  expect(adherence(daily, intakes, monday, sunday, none)).toEqual({ taken: 7, complete: 5, due: 7 })
})

test('a day is complete at the dose or above, partial below it', () => {
  const intakes = taken(1, [
    ['2026-11-09', 1],
    ['2026-11-10', 2],
    ['2026-11-11', 3],
  ])
  expect(adherence(daily, intakes, '2026-11-09', '2026-11-11', none)).toEqual({ taken: 3, complete: 2, due: 3 })
})

test('a day at the dose but for a rounding error is complete', () => {
  const amount = 0.7 + 0.1 // 0.7999999999999999
  expect(adherence({ ...daily, dose: 0.8 }, taken(1, [[monday, amount]]), monday, monday, none)).toEqual({ taken: 1, complete: 1, due: 1 })
})

test('as needed no day is due and every day taken counts: "Magnesium 3 days"', () => {
  const magnesium = { id: 2, dose: 300, schedule: 'optional', weekdays: null } as const
  const intakes = taken(2, [
    ['2026-11-11', 300],
    ['2026-11-12', 300],
    ['2026-11-14', 300],
  ])
  expect(adherence(magnesium, intakes, monday, sunday, none)).toEqual({ taken: 3, complete: 3, due: null })
})

test("on training days only the training days count: Tuesday's creatine was not due", () => {
  const creatine = { id: 3, dose: 5, schedule: 'training', weekdays: null } as const
  const intakes = taken(3, [
    ['2026-11-09', 5],
    ['2026-11-10', 5],
    ['2026-11-13', 5],
  ])
  const training = new Set(['2026-11-09', '2026-11-13'])
  expect(adherence(creatine, intakes, monday, sunday, training)).toEqual({ taken: 2, complete: 2, due: 2 })
  expect(adherence(creatine, intakes, monday, sunday, none)).toEqual({ taken: 0, complete: 0, due: 0 }) // no training day: 0, not null
})

test('on chosen weekdays only those count: the weekend with half a dose on Saturday', () => {
  const zinc = { id: 4, dose: 10, schedule: 'weekdays', weekdays: [6, 7] } as const
  const intakes = taken(4, [
    ['2026-11-12', 10],
    ['2026-11-14', 5],
  ])
  expect(adherence(zinc, intakes, monday, sunday, none)).toEqual({ taken: 1, complete: 0, due: 2 })
})

test('from and to count, the days around them and the other supplements do not', () => {
  const intakes = [
    ...taken(1, [
      ['2026-11-09', 2],
      ['2026-11-10', 2],
      ['2026-11-12', 2],
      ['2026-11-13', 2],
    ]),
    ...taken(2, [['2026-11-11', 2]]),
  ]
  expect(adherence(daily, intakes, '2026-11-10', '2026-11-12', none)).toEqual({ taken: 2, complete: 2, due: 3 })
})
