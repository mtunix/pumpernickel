// Admins manage accounts, never anyone's data: being an admin opens no route of someone else's data. An admin's
// export, reads and writes are their own as a member's are (the owner filter is the same for both: owner.ts, no role
// in it); the admin's management (auth/people.ts) answers accounts only. On every database.
import request from 'supertest'
import { createApp } from './app.ts'
import { signedInCookie, testDatabases } from './test-databases.ts'
import { createUser, firstUserId } from './users.ts'

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test("an admin's export and answers hold only the admin's own rows; a member's ids are no rows to the admin", async () => {
    const { orm } = await database.open()
    const admin = await firstUserId(orm.em.fork())
    const member = await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' })
    const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: () => {} })
    const as = (cookie: string) => ({
      get: (path: string) => request(app).get(path).set('Cookie', cookie),
      post: (path: string, body: object) => request(app).post(path).set('Cookie', cookie).send(body),
      put: (path: string, body: object) => request(app).put(path).set('Cookie', cookie).send(body),
    })
    const ann = as(await signedInCookie(orm, admin))
    const bea = as(await signedInCookie(orm, member))
    async function seed(who: ReturnType<typeof as>, name: string, kg: number) {
      await who.put('/api/weights/2026-12-01', { kg }).expect(200)
      const food = (await who.post('/api/your-foods', { name: `${name} Skyr`, unit: 'g', nutrients: { kcal: 63 } }).expect(201)).body.foodId
      const exercise = (await who.post('/api/exercises', { name: `${name} Squat`, groupIds: [] }).expect(201)).body.id
      await who.put('/api/settings', { units: 'metric' }).expect(200)
      return { food, exercise }
    }
    await seed(ann, 'Ann', 80)
    const beas = await seed(bea, 'Bea', 60)

    const exported = (await ann.get('/api/export.json').expect(200)).text
    expect(exported).toContain('Ann Skyr')
    expect(exported).not.toMatch(/Bea/)
    expect(JSON.parse(exported).weights.map((row: { kg: number }) => row.kg)).toEqual([80])
    expect((await ann.get('/api/weight/2026-12-01').expect(200)).body.weighIn).toBe(80)
    // Bea's rows by their ids: answered as rows nobody has (an id no row has: the same answer).
    const probes = (exercise: number, food: number) => [
      () => ann.get(`/api/exercises/${exercise}/sessions`),
      () => ann.put(`/api/exercises/${exercise}`, { name: 'Taken', groupIds: [] }),
      () => ann.get(`/api/your-foods/${food}`),
    ]
    const nobodys = probes(99_999, 99_999)
    for (const [i, probe] of probes(beas.exercise, beas.food).entries()) {
      const [theirs, none] = [await probe(), await nobodys[i]()]
      expect([theirs.status, theirs.text]).toEqual([none.status, none.text])
    }
    // What the admin's management answers: accounts, nothing of Bea's data.
    const answers = [(await ann.get('/api/admin/users').expect(200)).text, (await ann.get('/api/admin/invites').expect(200)).text]
    for (const text of answers) expect(text).not.toMatch(/Skyr|Squat|weigh|kg/i)
    // And Bea's data is as she left it.
    expect((await bea.get('/api/weight/2026-12-01').expect(200)).body.weighIn).toBe(60)
    expect((await bea.get('/api/export.json').expect(200)).text).not.toMatch(/Ann/)
  })
})

