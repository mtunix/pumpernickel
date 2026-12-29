// The settings split: a person's (language, theme, units, what they use the app for, their setup) are theirs alone;
// the instance's (the food country, setup_checked) are the same for everyone. On one database (the
// tables' keys on each: owner.test.ts).
import request from 'supertest'
import { createApp } from '../app.ts'
import { NoUser, userEm } from '../platform/owner.ts'
import { getSetting, setSetting } from './settings.ts'
import { signedInCookie, testDatabase } from '../testing/test-databases.ts'
import { createUser, firstUserId } from '../platform/users.ts'

describe('as several people', () => {
  /** The app, its requests as the first user or as a second person, each signed in (AUTH=accounts). */
  async function twoPeople() {
    const { orm } = await testDatabase()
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

  test("a person's settings are theirs: language, theme, units and rest timer, setup and uses", async () => {
    const { first, second, as } = await twoPeople()
    await as(first).put('/api/settings', { units: 'imperial', language: 'de-DE', theme: 'rye-field', restTimer: 'sound' }).expect(200)
    await as(first)
      .put('/api/setup', { done: true, uses: { training: true, nutrition: false } })
      .expect(200)
    await as(second)
      .get('/api/settings')
      .expect(200, { units: 'metric', language: 'auto', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 })
    expect((await as(second).get('/api/setup').expect(200)).body).toMatchObject({ needed: true, uses: null })
    // The same keys, each their own.
    await as(second).put('/api/settings', { units: 'metric', language: 'en-US' }).expect(200)
    await as(second)
      .get('/api/settings')
      .expect(200, { units: 'metric', language: 'en-US', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 })
    await as(first)
      .get('/api/settings')
      .expect(200, { units: 'imperial', language: 'de-DE', theme: 'rye-field', restTimer: 'sound', secondarySets: 'full', equipment: null, waistEvery: 7 })
    expect((await as(first).get('/api/setup').expect(200)).body).toMatchObject({ needed: false, uses: { training: true, nutrition: false } })
  })

  test("the instance's settings are everyone's: the food country (an admin's to change, admin.test.ts)", async () => {
    const { first, second, as } = await twoPeople()
    await as(first).put('/api/foods/country', { code: 'AT' }).expect(200)
    expect((await as(second).get('/api/foods/country').expect(200)).body).toMatchObject({ code: 'AT', from: 'stored' })
    // Not in a person's settings (their export's app_settings).
    expect((await as(second).get('/api/export.json')).body.app_settings.map((row: { key: string }) => row.key)).not.toContain('food_country')
    expect((await as(first).get('/api/export.json')).body.app_settings.map((row: { key: string }) => row.key)).not.toContain('food_country')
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
