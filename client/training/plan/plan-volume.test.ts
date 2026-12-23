import { candidatesFor, planVolume, setsToAdd } from './plan-volume.ts'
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
  expect(setsToAdd(volume[0])).toBe(4)
  expect(setsToAdd({ ...volume[0], planned: 2 })).toBe(4) // at most 4 at once
  expect(setsToAdd({ ...volume[0], planned: 7 })).toBe(1)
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
