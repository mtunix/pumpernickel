// /api/export.json on every database (test-databases.ts): the same rows and columns. Their order: SQLite lists a
// table without an id in the order its rows were written (rowid), as the export always did; Postgres has no such
// order and lists them by key.
import request from 'supertest'
import { exportColumns, exportTables } from './export.ts'
import { migrate, sqliteConnection, sqliteOrm } from '../platform/orm.ts'
import { appWithoutLogin, describeDatabases, testApp, type TestDatabase, testDatabases } from '../testing/test-databases.ts'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-07T12:00:00') })
})
afterEach(() => vi.useRealTimers())

/** The export after rows were written out of the order of their keys, in tables with and without an id. */
async function exported(database: TestDatabase) {
  const { orm } = await database.open()
  const app = appWithoutLogin(orm)
  const put = (path: string, body: object) => request(app).put(path).send(body).expect(200)
  const post = (path: string, body: object) => request(app).post(path).send(body).expect(201)
  for (const date of ['2026-11-09', '2026-11-03', '2026-11-07']) await put(`/api/weights/${date}`, { kg: 80 })
  await put('/api/weights/2026-11-03', { kg: 81 }) // changed in place: keeps its place
  await put('/api/settings', { units: 'imperial', language: 'de-DE', theme: 'pumpernickel' })
  await put('/api/profile', { validFrom: '2026-11-20', sex: 'male', birthDate: '1990-05-17', heightCm: 181, pal: 1.5, goal: 'maintain' })
  await put('/api/profile', { validFrom: '2026-10-20', sex: 'male', birthDate: '1990-05-17', heightCm: 180, pal: 1.4, goal: 'maintain' })
  await put('/api/profile', { validFrom: '2026-11-20', sex: 'male', birthDate: '1990-05-17', heightCm: 182, pal: 1.5, goal: 'maintain' }) // saved again: last
  const food = { unit: 'g', nutrients: { kcal: 100 } }
  const oats = (await post('/api/your-foods', { ...food, name: 'Oats', barcodes: ['5000', '3000'] })).body.foodId
  await post('/api/your-foods', { ...food, name: 'Milk', barcodes: ['7000'] })
  await put(`/api/your-foods/${oats}`, { ...food, name: 'Oats', barcodes: ['4000', '5000'] }) // its barcodes written again: after Milk's
  const response = await request(app).get('/api/export.json').expect(200)
  expect(response.headers['content-disposition']).toBe('attachment; filename=training-2026-12-07.json')
  return JSON.parse(response.text) as Record<string, Record<string, unknown>[]>
}

describeDatabases(testDatabases)('on $name', (database) => {
  test('every table with its columns in their order, a table with an id by id, the others in the order written (SQLite) or by key', async () => {
    const data = await exported(database)
    expect(Object.keys(data)).toEqual(exportTables)
    const sqlite = database.kind === 'sqlite'
    expect(data.weights).toEqual(
      sqlite
        ? [
            { date: '2026-11-09', kg: 80 },
            { date: '2026-11-03', kg: 81 },
            { date: '2026-11-07', kg: 80 },
          ]
        : [
            { date: '2026-11-03', kg: 81 },
            { date: '2026-11-07', kg: 80 },
            { date: '2026-11-09', kg: 80 },
          ],
    )
    expect(data.profile.map((row) => [row.valid_from, row.height_cm])).toEqual([
      ['2026-10-20', 180],
      ['2026-11-20', 182],
    ])
    // The person's settings (user_settings), by their old name; setup_checked is the instance's, not in it.
    expect(data.app_settings).toEqual(
      (sqlite ? ['units', 'language', 'theme'] : ['language', 'theme', 'units']).map((key) => ({ key, value: expect.any(String) })),
    )
    expect(data.food_barcodes).toEqual(
      sqlite
        ? [
            { barcode: '7000', food_id: 2 },
            { barcode: '4000', food_id: 1 },
            { barcode: '5000', food_id: 1 },
          ]
        : [
            { barcode: '4000', food_id: 1 },
            { barcode: '5000', food_id: 1 },
            { barcode: '7000', food_id: 2 },
          ],
    )
    expect(data.foods.map((row) => [row.id, row.name, row.favourite, row.created_at])).toEqual([
      [1, 'Oats', 0, '2026-12-07T11:00:00.000Z'],
      [2, 'Milk', 0, '2026-12-07T11:00:00.000Z'],
    ])
  })
})

test("the exports are named by the day it is here, also in the night's first hours, when it is still yesterday in UTC", async () => {
  const { app } = await testApp()
  vi.setSystemTime(new Date('2026-12-08T00:30:00'))
  const names = []
  for (const path of ['export.json', 'export-diary.csv', 'export.csv'])
    names.push((await request(app).get(`/api/${path}`).expect(200)).headers['content-disposition'])
  expect(names).toEqual(
    ['training-2026-12-08.json', 'training-diary-2026-12-08.csv', 'training-sets-2026-12-08.csv'].map((name) => `attachment; filename=${name}`),
  )
})

// SQLite in memory is the reference: compared with every other database.
describeDatabases(testDatabases.slice(1))('on $name', (database) => {
  test('the same rows as SQLite in memory, also in the tables whose order differs', async () => {
    const sort = (rows: Record<string, unknown>[]) => rows.map((row) => JSON.stringify(row)).sort()
    const mine = await exported(database)
    const reference = await exported(testDatabases[0])
    for (const table of exportTables) expect(sort(mine[table]), table).toEqual(sort(reference[table]))
  })
})

test("the columns are the tables' own, in their order, but user_id and the ones added since the export got its shape", async () => {
  const orm = sqliteOrm(':memory:')
  await migrate(orm)
  const db = await sqliteConnection(orm)
  for (const name of exportTables) {
    const table = name === 'app_settings' ? 'user_settings' : name
    const meta = [...orm.getMetadata().getAll().values()].find((candidate) => candidate.tableName === table)!
    const columns = db
      .prepare('SELECT name FROM pragma_table_info(?)')
      .all(table)
      .map((row) => String(row.name))
    expect(exportColumns(meta), table).toEqual(table === 'food_barcodes' ? ['barcode', 'food_id'] : columns.filter((column) => column !== 'user_id'))
  }
  await orm.close()
})
