// The IndexedDB helpers (idb.ts): moving one database into another.
import { databaseName, deleteDatabase, getAll, moveDatabase, put, setDatabasePerson } from './idb.ts'

afterEach(async () => {
  setDatabasePerson('tests')
})

/** Puts records into person's database (made if need be). */
async function fill(person: string, store: 'queue' | 'data', records: object[]) {
  setDatabasePerson(person)
  for (const record of records) await put(store, record)
}

test('a move into a database with changes waiting keeps them all, the moved ones first (older), none overwritten', async () => {
  await fill('old', 'queue', [
    { seq: 1, url: '/api/weights/2026-12-01' },
    { seq: 2, url: '/api/weights/2026-12-02' },
  ])
  await fill('ann', 'queue', [{ seq: 1, url: '/api/days/2026-12-03/diary' }])
  await fill('ann', 'data', [{ key: 'foods', value: 'ann' }])
  setDatabasePerson(null)

  await moveDatabase(databaseName('old'), databaseName('ann'))

  setDatabasePerson('ann')
  expect(await getAll('queue')).toEqual([
    { seq: 1, url: '/api/weights/2026-12-01' },
    { seq: 2, url: '/api/weights/2026-12-02' },
    { seq: 3, url: '/api/days/2026-12-03/diary' },
  ])
  expect(await getAll('data')).toEqual([{ key: 'foods', value: 'ann' }])
  await deleteDatabase()
})

test('a database deleted elsewhere (signing out in another tab) is not made again by a late change', async () => {
  await fill('ann', 'data', [{ key: 'foods', value: 'ann' }])
  await new Promise((resolve) => (indexedDB.deleteDatabase(databaseName('ann')).onsuccess = resolve)) // the other tab
  await expect(put('data', { key: 'foods', value: 'late' })).rejects.toThrow()
  expect((await indexedDB.databases()).map((db) => db.name)).not.toContain(databaseName('ann'))
})
