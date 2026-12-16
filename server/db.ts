// Opening training.db for the app (main.ts): the database DATABASE_URL (or DB_PATH) names, its tables brought up to
// date (orm.ts: the migrations, an old SQLite file adopted first), and what every start checks.
import { openPostgres, openSqlite, type DatabaseConfig, type Orm } from './orm.ts'
import { getSetting, setSetting } from './settings.ts'
import { markSetupDoneIfUsed } from './setup.ts'
import { ensurePlan } from './training/plan.ts'

/**
 * Opens the database (a SQLite file's path, or databaseConfig()'s answer), brings its tables up to date and runs what
 * every start checks; returns the ORM on it. A SQLite file from before the ORM is adopted first; one that is not this
 * app's is refused, and closed. log hears what the migrations did.
 */
export async function openDatabase(database: string | DatabaseConfig, log: (message: string) => void = () => {}) {
  const config: DatabaseConfig = typeof database === 'string' ? { kind: 'sqlite', path: database } : database
  const orm = config.kind === 'sqlite' ? await openSqlite(config.path, log) : await openPostgres(config.url, log)
  try {
    await startDatabase(orm)
  } catch (error) {
    await orm.close()
    throw error
  }
  return orm
}

/**
 * What every start does once the tables are up to date, all or nothing: the first plan, and once (setup_checked) the
 * setup wizard skipped for a database in use before it existed. (Also for tests that copy a migrated database.)
 */
export async function startDatabase(orm: Orm) {
  await orm.em.fork().transactional(async (em) => {
    await ensurePlan(em)
    // A marker of its own, not "the table is new": other settings (e.g. the food country) may have created
    // app_settings before this ran.
    if ((await getSetting(em, 'setup_checked')) === undefined) {
      await markSetupDoneIfUsed(em)
      await setSetting(em, 'setup_checked', true)
    }
  })
}
