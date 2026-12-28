// The foods' files as the app opens them (browser.ts), on SQLite's own code for a browser's files.
import { FakeOpfs, loadBrowserSqlite } from '../testing/fake-opfs.ts'
import { memoryCache } from '../testing/food-packs.ts'
import { browserTools } from './browser.ts'
import { openFoodsFile } from './sqlite.ts'

test('a database whose files the browser deleted counts as none, not as an empty one', async () => {
  new FakeOpfs().use()
  vi.stubGlobal('caches', { open: async () => memoryCache() })
  const sqlite3 = await loadBrowserSqlite()
  const { databases } = await browserTools(sqlite3)
  const filled = await openFoodsFile(sqlite3, 'de-1')
  filled.db.exec("PRAGMA journal_mode = OFF; CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO meta VALUES ('country', 'DE')")
  filled.close()
  const { close } = await databases.open('de-1')
  close()
  await expect(databases.open('de-2')).rejects.toThrow('no such table: meta')
  await expect(databases.open('de-2')).rejects.toThrow('no such table: meta') // (and lets go of the files it made)
})
