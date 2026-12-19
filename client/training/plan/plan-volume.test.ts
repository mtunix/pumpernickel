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
  expect(setsToAdd({ ...volume[0], planned: 7 })).toBe(1)
})
