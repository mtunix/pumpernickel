// The exercises at exercises.ts's interface, with an em and no HTTP: what the routes' tests can't set up.
// Each change gets an em of its own, as each request does.
import { firstUserEm, testDatabase } from '../testing/test-databases.ts'
import { Exercise } from './entities.ts'
import { changeExercise, exercisesOf } from './exercises.ts'

test('a name stored before the limit stays: the other fields save with it; a new name keeps to the limit', async () => {
  const em = await firstUserEm((await testDatabase()).orm)
  const name = ` ${'Nordic curls '.repeat(10)}` // 131 characters, a blank at each end: PUT stored it as it came
  const id = Number(await em.insert(Exercise, { name }))
  const change = { name, groupIds: [], measure: 'reps', archived: false }

  expect(await changeExercise(em.fork(), id, { ...change, track: 'weighted' }, '2026-12-07')).toMatchObject({ name, track: 'weighted' })
  expect(await changeExercise(em.fork(), id, { ...change, name: `${name}!`, track: 'amount' }, '2026-12-07')).toEqual({ refused: 'name', problem: 'long' })
  expect(await exercisesOf(em.fork(), '2026-12-07')).toMatchObject([{ name, track: 'weighted' }])
  expect(await changeExercise(em.fork(), id, { ...change, name: 'Nordic curls' }, '2026-12-07')).toMatchObject({ name: 'Nordic curls' })
})
