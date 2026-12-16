// training.db when it is SQLite: opening the file, bringing its tables up to date (the ORM's migrations, orm.ts) and
// what every start checks. node:sqlite and the ORM share this one connection until all modules have moved to the ORM.
import { DatabaseSync } from 'node:sqlite'
import { migrate, ormOn } from './orm.ts'
import { getSettingSync as getSetting, setSettingSync as setSetting } from './settings.ts'
import { markSetupDoneIfUsed } from './setup.ts'
import { inTransaction } from './transaction.ts'
import { ensurePlan } from './training/plan.ts'

/**
 * Opens the SQLite file at path (':memory:' for a database that lives as long as the connection), brings its tables up
 * to date and returns the connection; ormOn(db) is the ORM on it. A file from before the ORM is adopted first
 * (legacy-schema.ts); one that is not this app's is refused, and closed. log hears what the migrations did.
 */
export async function openDatabase(path: string, log: (message: string) => void = () => {}) {
  const db = new DatabaseSync(path)
  try {
    db.exec('PRAGMA foreign_keys = ON') // outside a transaction: inside one it does nothing
    for (const done of await migrate(ormOn(db), db)) log(`${path}: ${done}`)
    startDatabase(db)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

/**
 * What every start does once the tables are up to date, all or nothing: the first plan, and once (setup_checked) the
 * setup wizard skipped for a database in use before it existed. (Also for tests that copy a migrated database.)
 */
export function startDatabase(db: DatabaseSync) {
  inTransaction(db, () => {
    ensurePlan(db)
    // A marker of its own, not "the table is new": other settings (e.g. the food country) may have created
    // app_settings before this ran.
    if (getSetting(db, 'setup_checked') === undefined) {
      markSetupDoneIfUsed(db)
      setSetting(db, 'setup_checked', true)
    }
  })
}
