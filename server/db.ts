// Opening training.db for the app (main.ts): the database DATABASE_URL (or DB_PATH) names, its tables brought up to
// date (orm.ts: the migrations, an old SQLite file adopted first), and what every start does (start.ts).
import { openPostgres, openSqlite, type DatabaseConfig } from './platform/orm.ts'
import { startDatabase } from './start.ts'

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
