// What changes the instance rather than someone's data is an admin's (requireAdmin, request-em.ts): the food country
// (instance_settings) and starting the food import (foods.db). A member is refused, changing nothing; reading is
// everyone's. On every database.
import request from 'supertest'
import { createApp } from './app.ts'
import type { FoodImportRunner } from './foods/import-runner.ts'
import { getInstanceSetting } from './settings.ts'
import { signedInCookie, testDatabases } from './test-databases.ts'
import { createUser, firstUserId } from './users.ts'

/** The routes that change the instance: every one of them is an admin's. */
const instanceWide = [
  { method: 'put', path: '/api/foods/country', body: { code: 'FR' } },
  { method: 'post', path: '/api/foods/import', body: {} },
] as const

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('only an admin changes the food country or starts the food import; a member is refused and changes nothing', async () => {
    const { orm } = await database.open()
    const admin = await firstUserId(orm.em.fork())
    const member = await createUser(orm.em.fork(), { username: 'member', displayName: 'Member', role: 'member' })
    const started: string[] = []
    const importRunner = {
      start: (trigger: string, country: { code: string }) => (started.push(`${trigger} ${country.code}`), { started: true }),
      status: () => ({ state: 'running', mode: 'manual' }),
    } as unknown as FoodImportRunner
    const app = createApp(orm, { importRunner }) // signing in (AUTH=accounts): each person through a session of theirs
    const cookie = { [admin]: await signedInCookie(orm, admin), [member]: await signedInCookie(orm, member) }
    const as = (user: string, { method, path, body }: (typeof instanceWide)[number]) => request(app)[method](path).set('Cookie', cookie[user]).send(body)

    for (const route of instanceWide) {
      const answer = await as(member, route).expect(403)
      expect(answer.body).toEqual({ error: 'Only an admin can change this, as it is the same for everyone here.' })
    }
    await request(app).put('/api/settings').set('Cookie', cookie[member]).send({ language: 'de-DE' }).expect(200)
    expect((await as(member, instanceWide[0]).expect(403)).body.error).toBe('Das kann nur ein Admin ändern, weil es hier für alle gleich ist.')
    expect(await getInstanceSetting(orm.em.fork(), 'food_country')).toBeUndefined()
    expect(started).toEqual([])
    // Reading them is everyone's.
    await request(app).get('/api/foods/country').set('Cookie', cookie[member]).expect(200)
    await request(app).get('/api/foods/import').set('Cookie', cookie[member]).expect(200)

    await as(admin, instanceWide[0]).expect(200)
    await as(admin, instanceWide[1]).expect(202)
    expect(await getInstanceSetting(orm.em.fork(), 'food_country')).toBe('FR')
    expect(started).toEqual(['manual FR'])
    expect((await request(app).get('/api/foods/country').set('Cookie', cookie[member]).expect(200)).body.code).toBe('FR')
  })
})
