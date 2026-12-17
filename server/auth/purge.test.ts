// Removing deleted accounts (purge.ts): only once their 30 days are over, with every row of theirs and nobody else's;
// an undone delete or a disabled account stays. On every database.
import request from 'supertest'
import { createApp } from '../app.ts'
import { startUser } from '../db.ts'
import { userEm } from '../owner.ts'
import { ownedEntities, type Orm } from '../orm.ts'
import { signedInCookie, testDatabases } from '../test-databases.ts'
import { createUser, firstUserId, User } from '../users.ts'
import { createInvite } from './links.ts'
import { keepDeletedMs } from './people.ts'
import { purgeDeletedAccounts, startPurgingDeletedAccounts } from './purge.ts'
import { Invite, Session } from './tables.ts'

/** Rows per table and person, whoever's (around the owner filter, as the tests may). */
async function rowsOf(orm: Orm) {
  const rows: Record<string, Record<string, number>> = {}
  for (const table of ownedEntities.map((entity) => entity.meta.tableName).sort()) {
    const counts: { user_id: string; n: unknown }[] = await orm.em.fork().getConnection().execute(`select user_id, count(*) as n from ${table} group by user_id`)
    rows[table] = Object.fromEntries(counts.map((row) => [row.user_id, Number(row.n)]))
  }
  return rows
}

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('a deleted account goes once its 30 days are over, every row of theirs with it, nobody else’s; the log counts', async () => {
    const { orm } = await database.open()
    const admin = await firstUserId(orm.em.fork())
    const app = createApp(orm, {}, { rateLimit: { scale: 0 }, log: () => {} })
    const people: Record<string, string> = { admin }
    for (const name of ['bea', 'cid', 'dan']) {
      people[name] = await createUser(orm.em.fork(), { username: name, displayName: name, role: 'member' })
      await startUser(userEm(orm, people[name])) // (as an invite does)
    }
    // Some data of everyone's, in several tables.
    for (const [name, id] of Object.entries(people)) {
      const cookie = await signedInCookie(orm, id)
      const send = (method: 'put' | 'post', path: string, body: object) => request(app)[method](path).set('Cookie', cookie).send(body).expect((r) => expect(r.status).toBeLessThan(300))
      await send('put', '/api/settings', { units: 'imperial' })
      await send('put', '/api/weights/2026-12-01', { kg: 70 })
      const food = (await send('post', '/api/your-foods', { name: `${name} Skyr`, unit: 'g', nutrients: { kcal: 63 } })).body.foodId
      await send('post', '/api/days/2026-12-01/diary', { meal: 'breakfast', foodId: food, amount: 100 })
      const exercise = (await send('post', '/api/exercises', { name: `${name} Squat`, groupIds: [] })).body.id
      await send('put', `/api/days/2026-12-01/exercises/${exercise}`, { setsDone: 1 })
      await send('post', '/api/supplements', { name: `${name} Creatine`, dose: 5, unit: 'g' })
    }
    const invite = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: people.bea })
    const deletedAt = new Date('2026-12-01T12:00:00.000Z')
    const deleteAfter = new Date(deletedAt.getTime() + keepDeletedMs).toISOString()
    await orm.em.fork().nativeUpdate(User, { id: people.bea }, { disabledAt: deletedAt.toISOString(), deleteAfter }) // deleted
    await orm.em.fork().nativeUpdate(User, { id: people.cid }, { disabledAt: deletedAt.toISOString() }) // disabled only
    const before = await rowsOf(orm)
    const hers = Object.keys(before).filter((table) => before[table][people.bea])
    expect(hers).toEqual(expect.arrayContaining(['diary_entries', 'exercises', 'foods', 'plans', 'supplements', 'user_settings', 'weights']))

    expect(await purgeDeletedAccounts(orm, new Date(Date.parse(deleteAfter) - 1))).toBe(0)
    expect(await rowsOf(orm)).toEqual(before)
    expect(await purgeDeletedAccounts(orm, new Date(deleteAfter))).toBe(1)

    const after = await rowsOf(orm)
    for (const [table, rows] of Object.entries(before)) {
      expect(after[table][people.bea], `${table}: bea's rows`).toBeUndefined()
      for (const name of ['admin', 'cid', 'dan']) expect(after[table][people[name]], `${table}: ${name}'s rows`).toBe(rows[people[name]])
    }
    expect((await orm.em.fork().find(User, {}, { orderBy: { username: 'asc' } })).map((user) => user.username)).toEqual(['admin', 'cid', 'dan'])
    expect(await orm.em.fork().count(Session, { personId: people.bea })).toBe(0)
    expect((await orm.em.fork().findOneOrFail(Invite, { tokenHash: invite.id })).createdBy).toBeNull() // her invite stays, without its maker
  })

  test('an undone delete stays; the job purges at start and logs only how many', async () => {
    const { orm } = await database.open()
    const [bea, cid] = [await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' }), await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'member' })]
    const past = new Date(Date.now() - 1000).toISOString()
    await orm.em.fork().nativeUpdate(User, { id: { $in: [bea, cid] } }, { disabledAt: past, deleteAfter: past })
    await orm.em.fork().nativeUpdate(User, { id: cid }, { disabledAt: null, deleteAfter: null }) // undone
    const logged: string[] = []
    const stop = startPurgingDeletedAccounts(orm, (line) => logged.push(line))
    onTestFinished(stop)
    await vi.waitFor(() => expect(logged).toEqual(['Removed 1 deleted account and all their data (30 days after the delete).']))
    expect((await orm.em.fork().find(User, { username: { $in: ['bea', 'cid'] } })).map((user) => user.username)).toEqual(['cid'])
    expect(await purgeDeletedAccounts(orm)).toBe(0)
  })
})
