// The first-run wizard with several people (setup.ts): each person's own steps once, the instance's (the food data)
// only for an admin and once for the instance; each person's starter content their own. On one
// database.
import request from 'supertest'
import { createApp } from '../app.ts'
import { startDatabase, startUser } from '../start.ts'
import { userEm } from '../platform/owner.ts'
import { getInstanceSetting, setSetting } from '../settings/settings.ts'
import { signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { Exercise } from '../training/entities.ts'
import { createUser, firstUserId } from '../platform/users.ts'

describe('as several people', () => {
  test('the instance’s steps: an admin’s until an admin has finished; a member never; each person’s own setup once', async () => {
    const { orm } = await testDatabase()
    const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: () => {} })
    const ann = await firstUserId(orm.em.fork())
    const people = { ann, bea: '', cid: '' }
    for (const [name, role] of [
      ['bea', 'member'],
      ['cid', 'admin'],
    ] as const) {
      people[name] = await createUser(orm.em.fork(), { username: name, displayName: name, role })
      await startUser(userEm(orm, people[name]))
    }
    const as = async (name: keyof typeof people) => {
      const cookie = await signedInCookie(orm, people[name])
      return {
        setup: async () => (await request(app).get('/api/setup').set('Cookie', cookie).expect(200)).body as { needed: boolean; instanceSteps: boolean },
        done: () => request(app).put('/api/setup').set('Cookie', cookie).send({ done: true }).expect(200),
      }
    }
    const [annAs, beaAs, cidAs] = [await as('ann'), await as('bea'), await as('cid')]
    expect(await annAs.setup()).toMatchObject({ needed: true, instanceSteps: true })
    expect(await cidAs.setup()).toMatchObject({ needed: true, instanceSteps: true })
    expect(await beaAs.setup()).toMatchObject({ needed: true, instanceSteps: false })
    // A member finishing hers changes nothing for the instance.
    await beaAs.done()
    expect(await beaAs.setup()).toMatchObject({ needed: false, instanceSteps: false })
    expect(await getInstanceSetting(orm.em.fork(), 'instance_setup_done')).toBeUndefined()
    expect(await annAs.setup()).toMatchObject({ needed: true, instanceSteps: true })
    // An admin finishing: the instance's steps are done, for every admin; each still has their own setup.
    await annAs.done()
    expect(await annAs.setup()).toMatchObject({ needed: false, instanceSteps: false })
    expect(await cidAs.setup()).toMatchObject({ needed: true, instanceSteps: false })
    // And it stays so at the next start.
    await startDatabase(orm)
    expect(await annAs.setup()).toMatchObject({ needed: false, instanceSteps: false })
    expect(await beaAs.setup()).toMatchObject({ needed: false, instanceSteps: false })
  })

  test('an instance whose admin finished the wizard before: its instance’s steps counted as done at start', async () => {
    const { orm } = await testDatabase()
    const ann = await firstUserId(orm.em.fork())
    const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
    await setSetting(userEm(orm, bea), 'setup_done', true) // a member's: no help
    await startDatabase(orm)
    expect(await getInstanceSetting(orm.em.fork(), 'instance_setup_done')).toBeUndefined()
    await setSetting(userEm(orm, ann), 'setup_done', true)
    await startDatabase(orm)
    expect(await getInstanceSetting(orm.em.fork(), 'instance_setup_done')).toBe(true)
  })

  test('starter content for a second person: their own exercises and plan, the first person’s untouched', async () => {
    const { orm } = await testDatabase()
    const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: () => {} })
    const ann = await firstUserId(orm.em.fork())
    const bea = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
    await startUser(userEm(orm, bea)) // (as accepting an invite does)
    const starter = async (id: string) =>
      (
        await request(app)
          .post('/api/setup/starter')
          .set('Cookie', await signedInCookie(orm, id))
          .send({ template: 'full-body', library: true })
          .expect(200)
      ).body
    const first = await starter(ann)
    expect(first.exercises).toBeGreaterThan(0)
    expect(first.entries).toBeGreaterThan(0)
    expect(await starter(bea)).toEqual(first) // the same starter set, added again: as hers
    const names = async (id: string) => (await userEm(orm, id).find(Exercise, {}, { orderBy: { name: 'asc' } })).map((exercise) => exercise.name)
    expect(await names(bea)).toEqual(await names(ann))
    expect((await names(ann)).length).toBe(first.exercises)
  })
})
