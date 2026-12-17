// The settings split: a person's (language, theme, units, what they use the app for, their setup) are theirs alone;
// the instance's (the food country, setup_checked) are the same for everyone. On every database.
import request from 'supertest'
import { createApp } from './app.ts'
import { NoUser, userEm } from './owner.ts'
import { getInstanceSetting, getSetting, InstanceSetting, setSetting, UserSetting } from './settings.ts'
import { signedInCookie, testDatabases } from './test-databases.ts'
import { createUser, firstUserId } from './users.ts'

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  /** The app, its requests as the first user or as a second person, each signed in (AUTH=accounts). */
  async function twoPeople() {
    const { orm } = await database.open()
    const first = await firstUserId(orm.em.fork())
    const second = await createUser(orm.em.fork(), { username: 'second', displayName: 'Second', role: 'member' })
    const app = createApp(orm)
    const cookie = { [first]: await signedInCookie(orm, first), [second]: await signedInCookie(orm, second) }
    const as = (user: string) => ({
      get: (path: string) => request(app).get(path).set('Cookie', cookie[user]),
      put: (path: string, body: object) => request(app).put(path).set('Cookie', cookie[user]).send(body),
    })
    return { orm, first, second, as }
  }

  test("a person's settings are theirs: language, theme and units, setup and uses", async () => {
    const { orm, first, second, as } = await twoPeople()
    await as(first).put('/api/settings', { units: 'imperial', language: 'de-DE', theme: 'rye-field' }).expect(200)
    await as(first).put('/api/setup', { done: true, uses: { training: true, nutrition: false } }).expect(200)
    await as(second).get('/api/settings').expect(200, { units: 'metric', language: 'auto', theme: 'pumpernickel' })
    expect((await as(second).get('/api/setup').expect(200)).body).toMatchObject({ needed: true, uses: null })
    await as(second).put('/api/settings', { units: 'metric', language: 'en-US' }).expect(200)
    await as(first).get('/api/settings').expect(200, { units: 'imperial', language: 'de-DE', theme: 'rye-field' })
    expect((await as(first).get('/api/setup').expect(200)).body).toMatchObject({ needed: false, uses: { training: true, nutrition: false } })

    // The same keys, a row each; each person's export has their own.
    const rows = await orm.em.fork().getConnection().execute('select user_id, key, value from user_settings order by user_id, key')
    expect(rows.filter((row) => row.key === 'language').map((row) => [row.user_id, row.value]).sort()).toEqual(
      [[first, '"de-DE"'], [second, '"en-US"']].sort(),
    )
    const units = { key: 'units', value: '"metric"' }
    const language = { key: 'language', value: '"en-US"' }
    // (SQLite in the order they were stored, Postgres by key: export.ts)
    expect((await as(second).get('/api/export.json')).body.app_settings).toEqual(database.kind === 'sqlite' ? [units, language] : [language, units])
  })

  test("the instance's settings are everyone's: the food country (an admin's to change, admin.test.ts)", async () => {
    const { orm, first, second, as } = await twoPeople()
    await as(first).put('/api/foods/country', { code: 'AT' }).expect(200)
    expect((await as(second).get('/api/foods/country').expect(200)).body).toMatchObject({ code: 'AT', from: 'stored' })
    expect(await getInstanceSetting(orm.em.fork(), 'food_country')).toBe('AT')
    // Neither in the person's settings nor in their export.
    expect(await userEm(orm, first).count(UserSetting, { key: 'food_country' })).toBe(0)
    expect((await as(second).get('/api/export.json')).body.app_settings.map((row: { key: string }) => row.key)).not.toContain('food_country')
    expect((await as(first).get('/api/export.json')).body.app_settings.map((row: { key: string }) => row.key)).not.toContain('food_country')
    expect((await orm.em.fork().find(InstanceSetting, {}, { orderBy: { key: 'asc' } })).map((row) => row.key)).toEqual(['device_data_owner', 'food_country', 'setup_checked'])
  })

  test('getSetting and setSetting are the person’s of the EntityManager, and need one', async () => {
    const { orm, first, second } = await twoPeople()
    await setSetting(userEm(orm, first), 'units', 'imperial')
    expect(await getSetting(userEm(orm, first), 'units')).toBe('imperial')
    expect(await getSetting(userEm(orm, second), 'units')).toBeUndefined()
    await expect(getSetting(orm.em.fork(), 'units')).rejects.toThrow(NoUser)
    await expect(setSetting(orm.em.fork(), 'units', 'metric')).rejects.toThrow(NoUser)
  })
})
