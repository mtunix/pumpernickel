// How sets count for the groups that only help (the person's setting secondary_sets): stored, and in the week and the
// history. What a set counts is shared/training/week.ts's.
import request from 'supertest'
import { send } from '../testing/requests.ts'
import { testApp } from '../testing/test-databases.ts'

/** 4 sets each on Tuesday 10 Nov: narrow push-ups (Triceps), dips, pike push-ups and military press (Triceps help). */
async function trainedWeek() {
  const { app } = await testApp()
  for (const name of ['Chest', 'Shoulders', 'Triceps']) await request(app).post('/api/groups').send({ name }).expect(201)
  for (const [index, exercise] of [
    { name: 'Narrow push-ups', groupIds: [3] },
    { name: 'Dips', groupIds: [1, 3], secondaryGroupIds: [3] },
    { name: 'Pike push-ups', groupIds: [2, 3], secondaryGroupIds: [3] },
    { name: 'Military press', groupIds: [2, 3], secondaryGroupIds: [3] },
  ].entries()) {
    await request(app).post('/api/exercises').send(exercise).expect(201)
    await request(app)
      .put(`/api/days/2026-11-10/exercises/${index + 1}`)
      .send({ setsDone: 4 })
      .expect(204)
  }
  const count = (secondarySets: string) => request(app).put('/api/settings').send({ secondarySets })
  const week = async () => (await request(app).get('/api/weeks/2026-11-10').expect(200)).body
  return { app, count, week }
}
const setsOf = (groups: { name: string; setsDone: number }[]) => groups.map((group) => [group.name, group.setsDone])
const full = [
  ['Chest', 4],
  ['Shoulders', 8],
  ['Triceps', 16],
]
const half = [
  ['Chest', 4],
  ['Shoulders', 8],
  ['Triceps', 10],
]

test('full until changed, full or half only, and exported as secondary_sets', async () => {
  const { app, count } = await trainedWeek()
  expect((await request(app).get('/api/settings').expect(200)).body.secondarySets).toBe('full')
  for (const secondarySets of ['none', 0.5, null]) await count(secondarySets as string).expect(400, { error: 'secondarySets is full or half.' })
  expect((await count('half').expect(200)).body).toMatchObject({ units: 'metric', secondarySets: 'half' })
  expect((await request(app).get('/api/export.json').expect(200)).body.app_settings).toContainEqual({ key: 'secondary_sets', value: '"half"' })
})

test('the week counts them as chosen, and says what from', async () => {
  const { count, week } = await trainedWeek()
  expect(setsOf((await week()).groups)).toEqual(full)
  expect((await week()).sources).toMatchObject({ counting: 'full', exercises: [{ id: 1, secondaryGroupIds: [] }, { id: 2, secondaryGroupIds: [3] }, {}, {}] })
  await count('half').expect(200)
  expect(setsOf((await week()).groups)).toEqual(half)
  expect((await week()).sources.counting).toBe('half')
})

test('with the only main group deleted, the ones that helped count whole, in the week and the history', async () => {
  const { app, count, week } = await trainedWeek()
  await count('half').expect(200)
  await send(app, 'delete', '/api/groups/1') // Chest: dips are for the triceps now
  const left = [
    ['Shoulders', 8],
    ['Triceps', 12], // 4 + 4 + 2 + 2
  ]
  expect(setsOf((await week()).groups)).toEqual(left)
  const history = (await request(app).get('/api/history/2026-11-10?weeks=1').expect(200)).body
  expect(setsOf(history.weeks[0].groups)).toEqual(left)
})

test('the history counts them alike; the sets of a day stay whole', async () => {
  const { app, count } = await trainedWeek()
  const history = async () => (await request(app).get('/api/history/2026-11-10?weeks=1').expect(200)).body
  expect(setsOf((await history()).weeks[0].groups)).toEqual(full)
  await count('half').expect(200)
  expect(await history()).toMatchObject({
    weeks: [{ groups: half.map(([name, setsDone]) => ({ name, setsDone })) }],
    trainingDays: [{ date: '2026-11-10', setsDone: 16 }],
  })
})
