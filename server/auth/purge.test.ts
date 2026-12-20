// Removing deleted accounts (purge.ts): who goes and when. Only once their 30 days are over; an undone delete or a
// disabled account stays; links they made for others stay, without their maker. On every database (delete_after is
// compared there). What goes with a person, every row of theirs and nobody else's: isolation.test.ts; their sessions,
// links and API tokens: entities.test.ts.
import { testDatabases } from '../testing/test-databases.ts'
import { createUser, User } from '../platform/users.ts'
import { createInvite } from './links.ts'
import { keepDeletedMs } from './people.ts'
import { purgeDeletedAccounts, startPurgingDeletedAccounts } from './purge.ts'
import { Invite } from './entities.ts'

describe.each(testDatabases)('on $name', (database) => {
  beforeAll(() => database.prepare(), 120_000)

  test('a deleted account goes once its 30 days are over, a disabled one stays; the count; the links they made stay, without their maker', async () => {
    const { orm } = await database.open()
    const people: Record<string, string> = {}
    for (const name of ['bea', 'cid', 'dan']) people[name] = await createUser(orm.em.fork(), { username: name, displayName: name, role: 'member' })
    const invite = await createInvite(orm.em.fork(), { role: 'member', note: null, createdBy: people.bea })
    const deletedAt = new Date('2026-12-01T12:00:00.000Z')
    const deleteAfter = new Date(deletedAt.getTime() + keepDeletedMs).toISOString()
    await orm.em.fork().nativeUpdate(User, { id: people.bea }, { disabledAt: deletedAt.toISOString(), deleteAfter }) // deleted
    await orm.em.fork().nativeUpdate(User, { id: people.cid }, { disabledAt: deletedAt.toISOString() }) // disabled only
    const usernames = async () => (await orm.em.fork().find(User, {}, { orderBy: { username: 'asc' } })).map((user) => user.username)

    expect(await purgeDeletedAccounts(orm, new Date(Date.parse(deleteAfter) - 1))).toBe(0)
    expect(await usernames()).toEqual(['admin', 'bea', 'cid', 'dan'])
    expect(await purgeDeletedAccounts(orm, new Date(deleteAfter))).toBe(1)
    expect(await usernames()).toEqual(['admin', 'cid', 'dan'])
    expect((await orm.em.fork().findOneOrFail(Invite, { tokenHash: invite.id })).createdBy).toBeNull() // her invite stays, without its maker
  })

  test('an undone delete stays; the job purges at start and logs only how many', async () => {
    const { orm } = await database.open()
    const [bea, cid] = [
      await createUser(orm.em.fork(), { username: 'bea', displayName: 'Bea', role: 'member' }),
      await createUser(orm.em.fork(), { username: 'cid', displayName: 'Cid', role: 'member' }),
    ]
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
