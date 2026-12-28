// training.db without a server: the ORM on whatever connection to SQLite it is given (wasm-sqlite.ts), its tables brought
// up to date by the server's own migrations, then what every start does (server/start.ts). The file is a server's, and
// a server's is this one's: the same tables, the same list of migrations run.
import { MikroORM, type Options } from '@mikro-orm/core'
import type { Dialect } from 'kysely'
import type { Orm } from '../server/platform/orm.ts'
import { commonOptions } from '../server/platform/orm-options.ts'
import { TrainingSqliteDriver } from '../server/platform/sqlite-driver.ts'
import { startDatabase } from '../server/start.ts'
import { CannotStart } from './open.ts'

/** The server's SQLite migrations, in their order: built in, as there is no folder to read them from. */
const migrationFiles = import.meta.glob<Record<string, never>>('../server/migrations/sqlite/Migration*.ts', { eager: true })
const migrations = Object.entries(migrationFiles)
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .flatMap(([, module]) => Object.values(module))

/** Those of the migrations a database has had (mikro_orm_migrations) that this version doesn't know: a newer one's. */
export function unknownMigrations(run: string[]) {
  const known = new Set(Object.keys(migrationFiles).map((file) => file.slice(file.lastIndexOf('/') + 1, -'.ts'.length)))
  return run.filter((name) => !known.has(name))
}

/**
 * Throws CannotStart newer if the database has been brought up to date by a newer version of the app than this one,
 * which would read and write tables it doesn't know: an old page beside a new one, or from a cache.
 */
async function notNewer(orm: Orm) {
  const later = unknownMigrations((await orm.migrator.getExecuted()).map(({ name }) => name))
  if (later.length) throw new CannotStart('newer', new Error(`A newer version of the app has changed the database: ${later.join(', ')}`))
}

/** Opens the database behind dialect; closed again when it can't be brought up to date. */
export async function openDatabase(dialect: Dialect): Promise<Orm> {
  const orm = new MikroORM({
    ...commonOptions(),
    driver: TrainingSqliteDriver,
    dbName: 'training.db',
    driverOptions: dialect,
    migrations: { migrationsList: migrations, silent: true, snapshot: false },
  } satisfies Partial<Options> as never) as Orm
  try {
    await notNewer(orm)
    await orm.migrator.up()
    await startDatabase(orm)
  } catch (error) {
    await orm.close()
    throw error
  }
  return orm
}
