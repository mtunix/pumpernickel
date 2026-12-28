// The server itself, for same.test.ts: AUTH=none, a new database in memory, on a port of its own. In a thread of its
// own, as the app without a server puts a stand-in where the server's code needs Node's AsyncLocalStorage.
import type { AddressInfo } from 'node:net'
import { parentPort, workerData } from 'node:worker_threads'
import { createApp } from '../../server/app.ts'
import { authSettings } from '../../server/auth/settings.ts'
import { openDatabase } from '../../server/db.ts'
import { now } from './clock.ts'
import { fakeOff } from './fake-off.ts'

// (The clock stands still here as vi.setSystemTime makes it stand there.)
globalThis.Date = class extends Date {
  constructor(...args: [] | [string | number | Date]) {
    super(...((args.length ? args : [now]) as [number]))
  }
  static override now = () => now
} as DateConstructor

const orm = await openDatabase(':memory:')
const query = (sql: string) => orm.em.getConnection().execute<Record<string, string>[]>(sql)
const app = createApp(
  orm,
  { fetch: fakeOff, dbPath: (workerData as { foods: string }).foods },
  { auth: authSettings({ AUTH: 'none' }), rateLimit: { scale: 0 }, log: () => {} },
)
const tables = await query('select type, name, sql from sqlite_master order by name')
const migrations = await query('select name from mikro_orm_migrations order by id')
const server = app.listen(0, '127.0.0.1', () => parentPort!.postMessage({ port: (server.address() as AddressInfo).port, tables, migrations }))
