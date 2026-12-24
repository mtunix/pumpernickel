// Which of its muscle groups an exercise is done for and which only help (exercise_groups.secondary): what the routes
// take, answer and refuse, and what a change that doesn't say (an app from before there were secondary ones) keeps.
import request from 'supertest'
import { send } from '../testing/requests.ts'
import { testApp } from '../testing/test-databases.ts'

/** Chest (1), Triceps (2) and Shoulders (3), and dips for the chest, the others helping. */
async function withDips() {
  const { app } = await testApp()
  for (const name of ['Chest', 'Triceps', 'Shoulders']) await request(app).post('/api/groups').send({ name }).expect(201)
  const { body: dips } = await request(app)
    .post('/api/exercises')
    .send({ name: 'Dips', groupIds: [1, 2, 3], secondaryGroupIds: [2, 3] })
    .expect(201)
  const { secondaryGroupIds: _, ...older } = dips // as an app from before secondary groups sends it
  const muscles = async () => {
    const [{ groupIds, secondaryGroupIds }] = (await request(app).get('/api/exercises').expect(200)).body
    return [groupIds, secondaryGroupIds]
  }
  const put = (body: object) => request(app).put(`/api/exercises/${dips.id}`).send(body)
  return { app, dips, older, muscles, put }
}

test('groupIds are all its groups, secondaryGroupIds those that only help; none said: all are primary', async () => {
  const { app, dips, muscles, put } = await withDips()
  expect(dips).toMatchObject({ groupIds: [1, 2, 3], secondaryGroupIds: [2, 3] })
  expect(await muscles()).toEqual([
    [1, 2, 3],
    [2, 3],
  ])
  expect((await put({ ...dips, groupIds: [1, 3], secondaryGroupIds: [1] }).expect(200)).body).toMatchObject({ groupIds: [1, 3], secondaryGroupIds: [1] })
  expect(await muscles()).toEqual([[1, 3], [1]])
  const { body: rows } = await request(app)
    .post('/api/exercises')
    .send({ name: 'Rows', groupIds: [3] })
    .expect(201)
  expect(rows).toMatchObject({ groupIds: [3], secondaryGroupIds: [] })
})

test('a change without secondaryGroupIds keeps them for the groups that stay; a new group is a primary one', async () => {
  const { older, muscles, put } = await withDips()
  expect((await put({ ...older, name: 'Ring dips' }).expect(200)).body).toMatchObject({ name: 'Ring dips', secondaryGroupIds: [2, 3] })
  await put({ ...older, groupIds: [1, 3] }).expect(200)
  expect(await muscles()).toEqual([[1, 3], [3]])
  await put({ ...older, groupIds: [1, 2, 3] }).expect(200)
  expect(await muscles()).toEqual([[1, 2, 3], [3]])
})

test('with its primary groups gone, taken off by an older app or deleted, the rest are primary', async () => {
  const taken = await withDips()
  expect((await taken.put({ ...taken.older, groupIds: [2, 3] }).expect(200)).body).toMatchObject({ groupIds: [2, 3], secondaryGroupIds: [] })
  expect(await taken.muscles()).toEqual([[2, 3], []])

  const deleted = await withDips()
  await send(deleted.app, 'delete', '/api/groups/1')
  expect(await deleted.muscles()).toEqual([[2, 3], []])
})

test('an app still open from before a change sends the old secondaryGroupIds along: those of groups taken off count no more', async () => {
  const { dips, muscles, put } = await withDips()
  expect((await put({ ...dips, groupIds: [1, 3] }).expect(200)).body).toMatchObject({ groupIds: [1, 3], secondaryGroupIds: [3] }) // Triceps off
  expect(await muscles()).toEqual([[1, 3], [3]])
  expect((await put({ ...dips, groupIds: [2, 3] }).expect(200)).body).toMatchObject({ groupIds: [2, 3], secondaryGroupIds: [] }) // Chest off: all help
  expect(await muscles()).toEqual([[2, 3], []])
})

test('refused (400), nothing written: a new exercise with only secondary groups or some that are none of its own, and no list', async () => {
  const { app, dips, muscles, put } = await withDips()
  const outside = { error: 'secondaryGroupIds is a list of ids out of groupIds.' }
  const noList = { error: 'secondaryGroupIds is a list of muscle group ids (none: an empty list).' }
  const noPrimary = { error: 'An exercise with muscle groups has at least one that is not in secondaryGroupIds.' }
  for (const secondaryGroupIds of ['all', null, [null]]) {
    await put({ ...dips, secondaryGroupIds }).expect(400, noList)
    await request(app)
      .post('/api/exercises')
      .send({ name: 'Rows', groupIds: [3], secondaryGroupIds })
      .expect(400, noList)
  }
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Rows', groupIds: [3], secondaryGroupIds: [3] })
    .expect(400, noPrimary)
  await request(app)
    .post('/api/exercises')
    .send({ name: 'Rows', groupIds: [3], secondaryGroupIds: [1] })
    .expect(400, outside)
  expect(await muscles()).toEqual([
    [1, 2, 3],
    [2, 3],
  ])
  await put({ ...dips, groupIds: [], secondaryGroupIds: [] }).expect(200) // none at all is fine
})

test('a copy keeps which groups help; so does linking to the library, whose own muscles are another step', async () => {
  const { app, dips } = await withDips()
  expect((await request(app).post(`/api/exercises/${dips.id}/copy`).send({ name: 'Bar dips' }).expect(201)).body.secondaryGroupIds).toEqual([2, 3])
  const linked = await request(app).put(`/api/exercises/${dips.id}/library`).send({ libraryId: 'triceps-pushdown' }).expect(200)
  expect(linked.body).toMatchObject({ groupIds: [1, 2, 3], secondaryGroupIds: [2, 3] })
})

test('an exercise added from the library brings its primary and its secondary groups', async () => {
  const { app } = await testApp()
  await request(app)
    .post('/api/setup/starter')
    .send({ exercises: ['dip'] })
    .expect(200)
  const names = new Map((await request(app).get('/api/groups')).body.map((group: { id: number; name: string }) => [group.id, group.name]))
  const [dip] = (await request(app).get('/api/exercises')).body
  expect(dip.groupIds.map((id: number) => names.get(id)).sort()).toEqual(['Chest', 'Shoulders', 'Triceps'])
  expect(dip.secondaryGroupIds.map((id: number) => names.get(id)).sort()).toEqual(['Shoulders', 'Triceps'])
})
