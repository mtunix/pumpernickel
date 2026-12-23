// The databases of the tests (test-databases.ts): the time a test has on each of them.
import { describeDatabases, longTest, testDatabases } from './test-databases.ts'

// A test's time and a longTest(30_000)'s on each database, by its name (docs/reference.md, "Database"): 15 s, room for
// a machine busy with other runs, and 4 times both on PGlite, which is slower still; a long test 10 times its time on a
// Postgres server, where every query is a round trip.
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
