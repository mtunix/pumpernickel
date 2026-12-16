// training.db when it is SQLite: opening the file, bringing its tables up to date (the ORM's migrations, orm.ts) and
// what every start checks. node:sqlite and the ORM share this one connection until all modules have moved to the ORM.
import { DatabaseSync } from 'node:sqlite'
import { migrate, ormOn, type Orm } from './orm.ts'
import { getSetting, setSetting } from './settings.ts'
import { markSetupDoneIfUsed } from './setup.ts'
import { ensurePlan } from './training/plan.ts'

/**
 * Opens the SQLite file at path (':memory:' for a database that lives as long as the connection), brings its tables up
 * to date and returns the connection; ormOn(db) is the ORM on it. A file from before the ORM is adopted first
 * (legacy-schema.ts); one that is not this app's is refused, and closed. log hears what the migrations did. orm: the
 * ORM of the tables that have moved to it, when that is not the file's own (Postgres, main.ts): what every start
 * checks then looks there.
 */
export async function openDatabase(path: string, log: (message: string) => void = () => {}, orm?: Orm) {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys = ON') // outside a transaction: inside one it does nothing
    for (const done of await migrate(ormOn(db), db)) log(`${path}: ${done}`)
    await startDatabase(db, orm ?? ormOn(db))
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

/**
 * What every start does once the tables are up to date, all or nothing: the first plan, and once (setup_checked) the
 * setup wizard skipped for a database in use before it existed. (Also for tests that copy a migrated database.) The
 * plan is still node:sqlite's (training/plan.ts): on SQLite its writes are part of the ORM's transaction, as they
 * share the connection.
 */
export async function startDatabase(db: DatabaseSync, orm: Orm) {
  await orm.em.fork().transactional(async (em) => {
    ensurePlan(db)
    // A marker of its own, not "the table is new": other settings (e.g. the food country) may have created
    // app_settings before this ran.
    if ((await getSetting(em, 'setup_checked')) === undefined) {
      await markSetupDoneIfUsed(em)
      await setSetting(em, 'setup_checked', true)
    }
  })
}
