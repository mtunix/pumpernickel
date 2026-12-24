import { candidatesFor, planVolume } from './plan-volume.ts'
import type { Exercise, PlanEntry } from '../types.ts'

const groups = [
  { id: 1, name: 'Back' },
  { id: 2, name: 'Triceps' },
  { id: 3, name: 'Calves' },
]
const exercise = (id: number, name: string, groupIds: number[], archived = false): Exercise => ({
  id,
  name,
  groupIds,
  measure: 'reps',
  track: 'sets',
  easier: null,
  archived,
  bodyweight: false,
  ownEffort: false,
  timer: null,
  setting: null,
  countsReps: false,
})
const exercises = [
  exercise(1, 'Pull-ups', [1]),
  exercise(2, 'Dips', [2]),
  exercise(3, 'Lock-offs', [1]),
  exercise(4, 'Muscle-ups', [1, 2]),
  exercise(5, 'Calf raises', [3]),
  exercise(6, 'Old rows', [1], true),
]
let id = 0
const entry = (exerciseId: number, sets: string, optional = false): PlanEntry => ({
  id: ++id,
  weekday: 1,
  exerciseId,
  sets,
  reps: '',
  notes: '',
  optional,
  minutes: null,
  apart: false,
})
const plan = [entry(1, '4'), entry(2, '4'), entry(2, '5–6'), entry(2, '4'), entry(5, '4'), entry(5, '3–4', true)]

test('planned sets per group: the lower end of required entries, optional ones apart', () => {
  const volume = planVolume(plan, exercises, groups)
  expect(volume.map((g) => [g.name, g.planned, g.optional])).toEqual([
    ['Back', 4, 0],
    ['Triceps', 13, 0],
    ['Calves', 4, 3],
  ])
  expect(volume[1].from).toEqual([{ exerciseId: 2, sets: 13 }])
  // Where they come from: most first.
  const back = planVolume([entry(1, '4'), entry(3, '3'), entry(3, '3')], exercises, groups)[0]
  expect(back.from).toEqual([
    { exerciseId: 3, sets: 6 },
    { exerciseId: 1, sets: 4 },
  ])
})

test('for a group below the zone: exercises that keep others out of the excess first, new ones before planned ones', () => {
  const volume = planVolume(plan, exercises, groups)
  const back = candidatesFor(volume[0], volume, exercises, plan)
  expect(back.map((c) => [c.exercise.name, c.planned, c.over])).toEqual([
    ['Lock-offs', false, []],
    ['Pull-ups', true, []],
    ['Muscle-ups', false, ['Triceps']],
  ])
  const sets = (planned: number) => candidatesFor({ ...volume[0], planned }, volume, exercises, plan).map((c) => c.sets)
  expect(sets(4)).toEqual([4, 4, 4])
  expect(sets(2)).toEqual([4, 4, 4]) // at most 4 at once
  expect(sets(7)).toEqual([1, 1, 1])
})

test('candidates: fewest groups pushed above the zone, then new ones, then fewer other groups, then by name', () => {
  const rows = exercise(7, 'Australian rows', [1, 3])
  const mixed = [exercises[3], exercises[0], rows, ...exercises.slice(1, 3)] // Muscle-ups, Pull-ups, Australian rows, Dips, Lock-offs
  const volume = planVolume(plan, mixed, groups)
  expect(candidatesFor(volume[0], volume, mixed, plan).map((c) => c.exercise.name)).toEqual(['Lock-offs', 'Australian rows', 'Pull-ups', 'Muscle-ups'])
})

test('12 sets is the top of the zone, not above it', () => {
  const twelve = [entry(2, '4'), entry(2, '4'), entry(2, '4')]
  const volume = planVolume(twelve, exercises, groups)
  expect(volume[1].planned).toBe(12)
  expect(candidatesFor(volume[0], volume, exercises, twelve).find((c) => c.exercise.name === 'Muscle-ups')?.over).toEqual([])
})

describe('exercises that only help a group', () => {
  // Dips and military press are for others, the triceps help; pushdowns are for them.
  const helping = [
    { ...exercise(1, 'Dips', [1, 2]), secondaryGroupIds: [2] },
    { ...exercise(2, 'Military press', [2, 3]), secondaryGroupIds: [2] },
    exercise(3, 'Pushdowns', [2]),
  ]
  const plan = [entry(1, '3'), entry(2, '3–4'), entry(3, '4'), entry(1, '3', true)]

  test('their planned sets count as half when secondary ones do, else fully', () => {
    const triceps = (counting?: 'full' | 'half') => planVolume(plan, helping, groups, counting)[1]
    expect(triceps('half')).toMatchObject({ planned: 7, optional: 1.5 })
    expect(triceps('half').from).toEqual([
      { exerciseId: 3, sets: 4 },
      { exerciseId: 1, sets: 1.5 },
      { exerciseId: 2, sets: 1.5 },
    ])
    expect(triceps('full')).toMatchObject({ planned: 10, optional: 3 })
    expect(triceps()).toEqual(triceps('full'))
  })

  test('come after those done for it, even one that is planned and pushes another group above the zone', () => {
    const narrow = exercise(4, 'Narrow push-ups', [2, 3])
    const all = [...helping, narrow]
    const busy = [entry(4, '1'), entry(2, '12')] // Calves: 13
    const volume = planVolume(busy, all, groups, 'half')
    expect(candidatesFor(volume[1], volume, all, busy).map((c) => [c.exercise.name, c.helps, c.planned, c.over])).toEqual([
      ['Pushdowns', false, false, []],
      ['Narrow push-ups', false, true, ['Calves']],
      ['Dips', true, false, []],
      ['Military press', true, true, ['Calves']],
    ])
  })

  test('get as many sets as reach the zone, twice those of a main one when they count half, at most 4', () => {
    const volume = planVolume(plan, helping, groups, 'half')
    const sets = (planned: number, counting?: 'full' | 'half') =>
      candidatesFor({ ...volume[1], planned }, volume, helping, plan, counting).map((c) => [c.exercise.name, c.sets])
    const all = (main: number, helps: number) => [
      ['Pushdowns', main],
      ['Dips', helps],
      ['Military press', helps],
    ]
    expect(sets(6.5, 'half')).toEqual(all(2, 3))
    expect(sets(7, 'half')).toEqual(all(1, 2))
    expect(sets(7.5, 'half')).toEqual(all(1, 1))
    expect(sets(5, 'half')).toEqual(all(3, 4))
    expect(sets(6, 'full')).toEqual(all(2, 2))
    expect(sets(6)).toEqual(all(2, 2))
  })
})
