import { type Me, setActivePerson } from '../common/person.ts'
import { forgetSwap, rememberSwap, swappedIn } from './swapped.ts'
import type { DayEntry } from './types.ts'

const date = '2026-11-02'
const skipped = (exerciseId: number) => ({ exerciseId, skipped: true, extra: false, setsDone: 0 }) as DayEntry
const extra = (exerciseId: number, setsDone = 0) => ({ exerciseId, skipped: false, extra: true, setsDone }) as DayEntry

beforeEach(() => {
  localStorage.clear()
  setActivePerson({ id: 'ann' } as Me)
})

test('the one swapped in is known by the day and while it has no set', () => {
  rememberSwap({ date, exerciseId: 1, instead: 3 })
  expect(swappedIn(date, skipped(1), [skipped(1), extra(3)])).toBe(3)
  expect(swappedIn('2026-11-09', skipped(1), [skipped(1), extra(3)])).toBeUndefined()
  expect(swappedIn(date, skipped(1), [skipped(1), extra(3, 1)])).toBeUndefined()
  expect(swappedIn(date, skipped(1), [skipped(1)])).toBeUndefined()
})

test('swapped again after it was undone on another device: forgotten once is forgotten', () => {
  rememberSwap({ date, exerciseId: 1, instead: 3 })
  rememberSwap({ date, exerciseId: 1, instead: 3 })
  expect(forgetSwap(date, 3)).toEqual({ date, exerciseId: 1, instead: 3 })
  expect(swappedIn(date, skipped(1), [skipped(1), extra(3)])).toBeUndefined()
})

test('an exercise is swapped in for one other a day: the last', () => {
  rememberSwap({ date, exerciseId: 1, instead: 3 })
  rememberSwap({ date, exerciseId: 2, instead: 3 })
  const entries = [skipped(1), skipped(2), extra(3)]
  expect([swappedIn(date, skipped(1), entries), swappedIn(date, skipped(2), entries)]).toEqual([undefined, 3])
})
