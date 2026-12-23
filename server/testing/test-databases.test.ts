// The databases of the tests (test-databases.ts): the time a test has on each of them, and that what a test still
// sends once it is over reaches no other test.
import { MuscleGroup } from '../training/entities.ts'
import { describeDatabases, firstUserEm, longTest, refusal, testDatabases } from './test-databases.ts'

// A test's time and a longTest(30_000)'s on each database, by its name (docs/reference/database.md, "Database"): 15 s,
// room for a machine busy with other runs, and 4 times both on PGlite, which is slower still; a long test 10 times its
// time on a Postgres server, where every query is a round trip.
const times: Record<string, { test: number; long: number }> = {
  SQLite: { test: 15_000, long: 30_000 },
  'Postgres (PGlite)': { test: 60_000, long: 120_000 },
  'Postgres (TEST_DATABASE_URL)': { test: 15_000, long: 300_000 },
}

describeDatabases(testDatabases)('on $name', (database) => {
  test("a test has the database's time, and a long test its time for a long one", ({ task }) => {
    expect(task.timeout).toBe(times[database.name].test)
    expect(longTest(30_000, database)).toBe(times[database.name].long)
  })
})

// testDatabase()'s: SQLite in memory, or the one TEST_DATABASE_URL names.
const ofTheEnvironment = { '': 'SQLite', pglite: 'Postgres (PGlite)' }[process.env.TEST_DATABASE_URL ?? ''] ?? 'Postgres (TEST_DATABASE_URL)'

test("any other test of a file that uses the databases has the time of a test on testDatabase()'s, a long one its time for a long one", ({ task }) => {
  expect(task.timeout).toBe(times[ofTheEnvironment].test)
  expect(longTest(30_000)).toBe(times[ofTheEnvironment].long)
})

// A test that runs out of time is failed and the next one starts, but its code goes on (vitest can't stop it). On
// Postgres the next test empties the same tables and uses them: what the first still sends must not get there. So the
// first test here leaves work waiting, as a slow request of a test that timed out goes on into the next one: a write
// that waits for the next test to have opened its database, and a transaction that has written and waits a moment
// (the next test's emptying waits for it on Postgres). The second test is the first one's next: they run together.
// The transaction writes into a table of its own, which the emptying leaves alone: what it committed stays to be seen.
// What became of each is kept as it comes, as a message (a refusal that came before the second test looked would be
// an unhandled rejection).
const outcome = (work: Promise<unknown>) =>
  work.then(
    () => 'done',
    (error: Error) => error.message,
  )

describeDatabases(testDatabases)('on $name', (database) => {
  let goOn = () => {}
  let late = Promise.resolve('')
  let lateInTransaction = Promise.resolve('')

  test('a test leaves work going on, as one does that ran out of time', async () => {
    const { orm } = await database.open()
    await orm.em.getConnection().execute('create table late_writes (name text)')
    // As a request does: the first person asked for again (on Postgres the next test's is another).
    late = outcome(new Promise<void>((resolve) => (goOn = resolve)).then(async () => (await firstUserEm(orm)).insert(MuscleGroup, { name: 'Late' })))
    let begun = () => {}
    const written = new Promise<void>((resolve) => (begun = resolve))
    lateInTransaction = outcome(
      orm.em.fork().transactional(async (tx) => {
        await tx.execute("insert into late_writes (name) values ('Early')")
        begun()
        await new Promise((resolve) => setTimeout(resolve, 200))
        await tx.execute("insert into late_writes (name) values ('Late')")
      }),
    )
    await written
  })

  test('once it is over, none of what it still sends reaches the next test: its database refuses it', async () => {
    const { orm } = await database.open()
    goOn()
    const [lateWrite, lateTransaction] = await Promise.all([late, lateInTransaction])
    // Not in this test's tables;
    expect((await (await firstUserEm(orm)).find(MuscleGroup, {})).map((group) => group.name)).toEqual([])
    // the transaction rolled back (on Postgres, where the tables are the first test's too; on SQLite each test has a
    // copy of its own);
    if (database.kind === 'postgres') {
      const committed = await orm.em.getConnection().execute<{ name: string }[]>('select name from late_writes order by name')
      expect(committed.map((row) => row.name)).toEqual([])
    }
    // refused.
    expect(lateWrite).toMatch(/^The test this database was opened for is over/)
    expect(lateTransaction).toMatch(/^The test this database was opened for is over/)
  })
})

test("a MikroORM whose connection has other ways in fails at a test's start, rather than letting a test that is over through", () => {
  const connection = { ensureConnection: async () => {}, connect: async () => {} }
  expect(() => refusal(connection)).toThrow("MikroORM's connection has no getClient: closeAfterTest (test-databases.ts) can't close it for good.")
})
