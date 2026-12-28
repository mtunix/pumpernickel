// The database read without SQLite (rescue.ts), from files as SQLite's own pool wrote them (testing/fake-opfs.ts).
import { rescueBackups, savedDatabase } from './rescue.ts'
import { FakeOpfs, loadBrowserSqlite } from './testing/fake-opfs.ts'
import { openInBrowser } from './wasm-sqlite.ts'

test('the database comes out as SQLite wrote it, and the journal of a change cut short with it', async () => {
  const disk = new FakeOpfs().use()
  const sqlite3 = await loadBrowserSqlite()
  const { db } = await openInBrowser(sqlite3)
  db.exec("CREATE TABLE a (x); INSERT INTO a VALUES ('mine')")
  const bytes = sqlite3.capi.sqlite3_js_db_export(db)
  const { database, journal } = (await savedDatabase(Promise.resolve(disk.root)))!
  expect(new Uint8Array(await database.arrayBuffer())).toEqual(bytes)
  expect(journal).toBeUndefined()

  // (A page cache of one page, so the change is written before it ends.)
  db.exec("PRAGMA cache_size = 1; BEGIN; UPDATE a SET x = 'half'; CREATE TABLE b (y); INSERT INTO b SELECT randomblob(9000) FROM a")
  expect((await savedDatabase(Promise.resolve(disk.root)))!.journal!.size).toBeGreaterThan(0)
})

test('no database, no copy', async () => {
  expect(await savedDatabase(Promise.resolve(new FakeOpfs().root))).toBeUndefined()
})

test('no restore while another tab has the database', async () => {
  const request = (_name: string, _options: unknown, work: (lock: null) => unknown) => Promise.resolve(work(null))
  await expect(rescueBackups({ request } as unknown as LockManager)).rejects.toMatchObject({ problem: 'held' })
})
