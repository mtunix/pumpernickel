// Swaps through the routes: what the day and its week answer after one, what undoes it, and what of the plan the
// exercise swapped in takes over (the rule itself: shared/training/instead.test.ts). On both databases what the stored
// swap leaves behind when an exercise goes.
import request from 'supertest'
import { send } from '../testing/requests.ts'
import { appWithoutLogin, describeDatabases, testApp, testDatabases } from '../testing/test-databases.ts'

const monday = '2026-11-02'

/** Bench press (1, 4 × 8–12) and squats (2, 3 × 5) on Mondays; push-ups (3), plank (4, seconds) and dips (5) to swap to. */
async function seed(app: Parameters<typeof send>[0]) {
  await send(app, 'post', '/api/groups', { name: 'Chest' })
  for (const name of ['Bench press', 'Squats', 'Push-ups', 'Plank', 'Dips']) await send(app, 'post', '/api/exercises', { name, groupIds: [1] })
  await send(app, 'put', '/api/exercises/4', { name: 'Plank', groupIds: [1], measure: 'seconds', archived: false })
  const entry = { weekday: 1, notes: 'slowly', optional: false }
  await send(app, 'post', '/api/plan', { ...entry, exerciseId: 1, sets: '4', reps: '8–12' })
  await send(app, 'post', '/api/plan', { ...entry, exerciseId: 2, sets: '3', reps: '5' })
}

async function start() {
  const { app } = await testApp()
  await seed(app)
  const at = `/api/days/${monday}`
  const swap = (planned: number, instead: number) => `${at}/exercises/${planned}/instead/${instead}`
  type Entry = { name: string; sets: string; reps: string; notes: string; skipped: boolean; extra: boolean; insteadOf?: number; setsDone: number }
  const entries = async () => ((await request(app).get(at)).body as { entries: Entry[] }).entries
  const names = async () => (await entries()).map(({ name, skipped }) => (skipped ? `(${name})` : name))
  const entry = async (name: string) => (await entries()).find((entry) => entry.name === name)
  const planned = async () => (await request(app).get(`/api/weeks/${monday}`)).body.groups[0].setsPlanned as number
  return { app, at, swap, names, entry, planned }
}

test('one swapped in takes the place of the planned one, with its sets and reps; undone, the day is as it was', async () => {
  const { app, swap, names, entry, planned } = await start()
  for (const _ of ['once', 'the same again']) await send(app, 'put', swap(1, 3))
  expect(await names()).toEqual(['(Bench press)', 'Push-ups', 'Squats'])
  expect(await entry('Push-ups')).toMatchObject({ sets: '4', reps: '8–12', notes: '', optional: false, extra: true, insteadOf: 1, setsDone: 0 })
  expect(await planned()).toBe(7)
  for (const _ of ['once', 'the same again']) await send(app, 'delete', swap(1, 3))
  expect(await names()).toEqual(['Bench press', 'Squats'])
  expect(await planned()).toBe(7)
})

test('swapped halfway, it takes over the sets left; one that counts seconds no reps', async () => {
  const { app, at, swap, entry, planned } = await start()
  await send(app, 'put', `${at}/exercises/1`, { setsDone: 3 })
  await send(app, 'put', swap(1, 4))
  expect(await entry('Plank')).toMatchObject({ sets: '1', reps: '' })
  expect(await entry('Bench press')).toMatchObject({ setsDone: 3, skipped: true })
  expect(await planned()).toBe(4)
})

test('with sets, the one swapped in is not taken back: refused, and nothing changed; the skip alone undone, it is an extra', async () => {
  const { app, at, swap, names, entry, planned } = await start()
  await send(app, 'put', swap(1, 3))
  await send(app, 'put', `${at}/exercises/3`, { setsDone: 1 })
  expect((await send(app, 'delete', swap(1, 3), undefined, { status: 400 })).body.error).toMatch(/^Sets are logged/)
  expect(await names()).toEqual(['(Bench press)', 'Push-ups', 'Squats'])
  await send(app, 'delete', `${at}/exercises/1/skip`)
  expect(await names()).toEqual(['Bench press', 'Squats', 'Push-ups'])
  const pushUps = (await entry('Push-ups'))!
  expect(pushUps).toMatchObject({ sets: '', reps: '', extra: true, setsDone: 1 })
  expect(pushUps).not.toHaveProperty('insteadOf')
  expect(await planned()).toBe(7)
})

test.each([
  ['with its sets', 'exercises', 2],
  ['without any', 'extras', 0],
])('taken off the day (%s), it is swapped in no more, also when it is added again', async (_what, path, setsDone) => {
  const { app, at, swap, entry, planned } = await start()
  await send(app, 'put', swap(1, 3))
  await send(app, 'put', `${at}/exercises/3`, { setsDone })
  await send(app, 'delete', `${at}/${path}/3`)
  expect(await planned()).toBe(3)
  await send(app, 'put', `${at}/extras/3`)
  expect(await entry('Push-ups')).toMatchObject({ sets: '' })
  expect(await entry('Bench press')).toMatchObject({ skipped: true })
  expect(await planned()).toBe(3)
})

test('an exercise stands in for one a day, the last it was swapped for; another swapped in takes the place of the first', async () => {
  const { app, swap, names, entry } = await start()
  await send(app, 'put', swap(1, 3))
  await send(app, 'put', swap(2, 3))
  expect(await names()).toEqual(['(Bench press)', '(Squats)', 'Push-ups'])
  expect(await entry('Push-ups')).toMatchObject({ insteadOf: 2, sets: '3', reps: '5' })
  await send(app, 'delete', swap(1, 3)) // not that one's swap any more: nothing to undo
  expect(await names()).toEqual(['(Bench press)', '(Squats)', 'Push-ups'])
  await send(app, 'put', swap(2, 5))
  expect(await entry('Dips')).toMatchObject({ insteadOf: 2, sets: '3' })
  expect(await entry('Push-ups')).toMatchObject({ sets: '' })
})

test('planned twice that day, its first entry is the one done by the other: the day and the week agree', async () => {
  const { app, swap, names, entry, planned } = await start()
  await send(app, 'post', '/api/plan', { weekday: 1, exerciseId: 1, notes: '', reps: '20', sets: '2', optional: false })
  expect(await planned()).toBe(9)
  await send(app, 'put', swap(1, 3))
  expect(await names()).toEqual(['(Bench press)', 'Push-ups', 'Squats', '(Bench press)'])
  expect(await entry('Push-ups')).toMatchObject({ sets: '4', reps: '8–12' })
  expect(await planned()).toBe(7)
})

test('planned without a number of sets, it hands none over, in the day and the week', async () => {
  const { app, swap, entry, planned } = await start()
  await send(app, 'post', '/api/plan', { weekday: 1, exerciseId: 5, notes: '', reps: '', sets: '', optional: false })
  expect(await planned()).toBe(8)
  await send(app, 'put', swap(5, 3))
  expect(await entry('Push-ups')).toMatchObject({ sets: '', insteadOf: 5 })
  expect(await planned()).toBe(7)
})

test('one the plan has that day itself keeps its own sets, in the day and the week', async () => {
  const { app, swap, entry, planned } = await start()
  await send(app, 'put', swap(1, 2))
  expect(await entry('Squats')).toMatchObject({ sets: '3', reps: '5', extra: false })
  expect(await entry('Squats')).not.toHaveProperty('insteadOf')
  expect(await planned()).toBe(3)
})

test('sets logged on another device before the swap arrives stay', async () => {
  const { app, at, swap, entry } = await start()
  await send(app, 'put', `${at}/exercises/3`, { setsDone: 2 })
  await send(app, 'put', swap(1, 3))
  expect(await entry('Push-ups')).toMatchObject({ setsDone: 2, sets: '4', insteadOf: 1 })
})

test('a swap for itself or for no exercise is refused, and nothing is skipped', async () => {
  const { app, at, swap, names } = await start()
  expect((await send(app, 'put', swap(1, 1), undefined, { status: 400 })).body.error).toMatch(/itself/)
  await send(app, 'put', swap(1, 99), undefined, { status: 400 })
  await send(app, 'put', swap(99, 3), undefined, { status: 400 })
  await send(app, 'put', `${at}/exercises/1/instead/abc`, undefined, { status: 400 })
  await send(app, 'put', '/api/days/monday/exercises/1/instead/3', undefined, { status: 400 })
  expect(await names()).toEqual(['Bench press', 'Squats'])
})

describeDatabases(testDatabases)('on $name', (database) => {
  test('the exercise swapped in deleted, the planned one stays skipped', async () => {
    const { orm } = await database.open()
    const app = appWithoutLogin(orm)
    await seed(app)
    await send(app, 'put', `/api/days/${monday}/exercises/1/instead/3`)
    await send(app, 'delete', '/api/exercises/3')
    const { body } = await request(app).get(`/api/days/${monday}`)
    expect(body.entries.map((entry: { name: string; skipped: boolean }) => [entry.name, entry.skipped])).toEqual([
      ['Bench press', true],
      ['Squats', false],
    ])
  })
})
