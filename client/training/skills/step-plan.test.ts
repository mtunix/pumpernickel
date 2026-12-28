import type { PlanEntry } from '../types.ts'
import { linkedTo, movedIn } from './step-plan.ts'

const entry = (id: number, weekday: number, exerciseId: number): PlanEntry => ({
  id,
  weekday,
  exerciseId,
  sets: '3',
  reps: '8–12 s',
  notes: '',
  optional: false,
  minutes: null,
  apart: false,
})

test('the new step takes each day of the old one; a day that has it already only loses the old one', () => {
  const entries = [entry(1, 4, 10), entry(2, 1, 10), entry(3, 1, 99), entry(4, 6, 10), entry(5, 6, 20)]
  const { replaced, dropped } = movedIn(entries, [10], [20])
  expect(replaced.map(({ weekday }) => weekday)).toEqual([1, 4])
  expect(dropped.map(({ weekday }) => weekday)).toEqual([6])
})

test('nothing changes in a plan without the old step', () => {
  expect(movedIn([entry(1, 1, 99)], [10], [20])).toEqual({ replaced: [], dropped: [] })
  expect(movedIn([entry(1, 1, 99)], [], [20])).toEqual({ replaced: [], dropped: [] })
})

test('all of yours that are linked to a library exercise are that step', () => {
  const exercises = [
    { id: 1, libraryId: 'tuck-front-lever' },
    { id: 2, libraryId: null },
    { id: 3, libraryId: 'tuck-front-lever' },
  ]
  expect(linkedTo(exercises, 'tuck-front-lever')).toEqual([1, 3])
})
