// Opening training.db (database.ts). (That its tables are the server's: same.test.ts.)
import './node-globals.ts'

test('a database a newer version of the app has changed is left alone', async () => {
  const { openDatabase } = await import('./database.ts')
  const { loadSqlite, wasmDialect } = await import('./wasm-sqlite.ts')
  const sqlite3 = await loadSqlite()
  const db = new sqlite3.oo1.DB(':memory:')
  vi.spyOn(db, 'close').mockImplementation(() => db) // (closing the ORM closes it: it stays open for the second start)
  await (await openDatabase(wasmDialect(sqlite3, db))).close()
  db.exec("insert into mikro_orm_migrations (name, executed_at) values ('Migration29990101000000_later', 'then')")
  const before = db.selectValue('select count(*) from mikro_orm_migrations')
  await expect(openDatabase(wasmDialect(sqlite3, db))).rejects.toMatchObject({ problem: 'newer' })
  expect(db.selectValue('select count(*) from mikro_orm_migrations')).toBe(before)
})
