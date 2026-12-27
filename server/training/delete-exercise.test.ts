// Deleting an exercise that was never used (`?unused=1`), and what counts as used (`used` in the list of exercises).
import type { Express } from 'express'
import { addDays, localDate } from '../../shared/dates.ts'
import { type Method, send } from '../testing/requests.ts'
import { testApp } from '../testing/test-databases.ts'

const today = localDate()

/** Dips, on the plan that applies today. */
async function withDips() {
  const { app } = await testApp()
  await send(app, 'post', '/api/exercises', { name: 'Dips', groupIds: [] })
  await send(app, 'post', '/api/plan', { weekday: 1, exerciseId: 1, sets: '3', reps: '8', notes: '', optional: false })
  return app
}

const exercises = async (app: Express) => (await send(app, 'get', '/api/exercises')).body as { used: boolean }[]
const deleteUnused = (app: Express, status: number) => send(app, 'delete', '/api/exercises/1?unused=1', undefined, { status })

test('one only planned, or added to a day without a set, is unused: it goes, and its plan entries with it', async () => {
  const app = await withDips()
  await send(app, 'put', `/api/days/${today}/exercises/1`, { setsDone: 0 })
  expect(await exercises(app)).toMatchObject([{ used: false }])
  await deleteUnused(app, 204)
  expect(await exercises(app)).toEqual([])
  expect((await send(app, 'get', '/api/plan')).body).toEqual([])
})

test.each<[string, Method, string, unknown]>([
  ['a set done', 'put', '/api/days/2026-11-20/exercises/1', { setsDone: 1 }],
  ['a day it was skipped', 'put', '/api/days/2026-11-20/exercises/1/skip', undefined],
  ['an effort', 'put', '/api/days/2026-11-20/efforts/1', { rpe: 8 }],
  ['a milestone', 'post', '/api/milestones', { date: '2026-11-20', exerciseId: 1, reps: 8, weightKg: null, note: '' }],
])('%s makes it used: it is not deleted, and the answer says to archive it', async (_what, method, path, body) => {
  const app = await withDips()
  await send(app, method, path, body)
  expect(await exercises(app)).toMatchObject([{ used: true }])
  expect((await send(app, 'put', '/api/exercises/1/library', { libraryId: 'dip' })).body).toMatchObject({ used: true }) // each answer says it
  const refused = await deleteUnused(app, 409)
  expect(refused.body.error).toBe('This exercise has been used by now, so it was not deleted. You can archive it.')
  expect(await exercises(app)).toHaveLength(1)
})

test('a value of its setting makes it used', async () => {
  const app = await withDips()
  const setting = { name: 'Lean', unit: 'cm', harder: 'more' }
  await send(app, 'put', '/api/exercises/1', { name: 'Dips', groupIds: [], measure: 'reps', archived: false, setting })
  expect(await exercises(app)).toMatchObject([{ used: false }])
  await send(app, 'put', `/api/days/${today}/exercises/1/setting`, { value: 5 })
  expect(await exercises(app)).toMatchObject([{ used: true }])
})

test('one in a plan that has ended is used: its days were planned with it', async () => {
  const app = await withDips()
  const [plan] = (await send(app, 'get', '/api/plans')).body
  await send(app, 'put', `/api/plans/${plan.id}`, { startsOn: addDays(today, -30), note: '' })
  await send(app, 'post', '/api/plans', { startsOn: today, note: '' }) // starts as a copy of the one before
  const [entry] = (await send(app, 'get', '/api/plan')).body
  await send(app, 'delete', `/api/plan/${entry.id}`)
  expect(await exercises(app)).toMatchObject([{ used: true }])
  await deleteUnused(app, 409)
})
