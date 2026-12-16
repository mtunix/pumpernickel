// The ORM (MikroORM 7): which database (DATABASE_URL, else DB_PATH as before), the entities of all tables of training.db,
// opening it, its migrations, and the EntityManager of each request (request-em.ts). foods.db (reference foods, FTS5)
// is not the ORM's: it stays node:sqlite (foods/).
//
// The move from node:sqlite is done in steps: first all entities and the baseline migration (this), then module by
// module the queries. Until the last step, node:sqlite and the ORM share the SQLite file on ONE connection (db.ts
// opens it; ormOn(db) runs the ORM on it), so neither locks the other out ("database is locked"), and both see each
// other's writes at once. With DATABASE_URL=postgres://… only the tables whose module has moved are used in Postgres;
// every other module still reads and writes its tables in the SQLite file at DB_PATH. That is not a setup to run on
// yet, only to test the moved modules on.
//
// How the modules use it (the rules for moving a module's queries):
// - The EntityManager: in a route, requestEm() (request-em.ts: a fork per request, which throws outside one). Data
//   functions take it as a parameter (putWeighIn(em, …)) so they work without a request too. Work outside requests
//   (reminders, completing past days, the food import) takes orm.em.fork() of its own, never orm.em itself.
// - Transactions: em.transactional(async (em) => …), and use the em it hands in (or requestEm(), which inside it is
//   that em), never a new orm.em.fork(): on SQLite that fork waits for the one connection the transaction holds, so
//   it would wait forever. Nested ones are savepoints, as inTransaction (transaction.ts) was: a caught inner failure
//   keeps the outer work. The ORM's writes elsewhere (other requests) wait until the transaction is over on SQLite
//   and are not part of it. node:sqlite's do not wait: until node:sqlite is gone it shares the connection, so what it
//   writes meanwhile becomes part of the transaction, and is rolled back with it. So await only the database inside
//   one, never a fetch or a timer (orm.test.ts shows all of this).
// - Ids of new rows: em.insert() returns it (an INTEGER PRIMARY KEY in SQLite, a serial in Postgres); a created
//   entity has it after flush. Never rowid or lastInsertRowid: Postgres has none. Their users today have to move to
//   explicit ids or columns: imported_items.row_id holds a weigh-in's rowid (import-ont/import.ts joins on t.rowid;
//   the weigh-in's key is its date). (food_barcodes were listed ORDER BY rowid: the order they were entered in is
//   food_barcodes.position now.)
// - Upserts: em.upsert(Entity, data) is INSERT … ON CONFLICT (key) DO UPDATE of the columns in data; columns not in
//   data keep their value (INSERT OR REPLACE deleted the row first: other columns went back to their defaults).
//   INSERT OR IGNORE: em.insert in a try, or the query builder's .onConflict().ignore().
// - Foreign keys: a relation property holds the other row's id (mapToPk: exerciseId is a number). Both databases
//   enforce them, with the same ON DELETE (CASCADE, SET NULL or refusing): db.ts switches SQLite's foreign_keys on
//   for its one connection. (A file adopted from before the ORM may lack some of them, see legacy-schema.ts.)
// - Flags (favourite, archived, …) are the numbers 0 and 1 on both databases (FlagType in orm-types.ts): compare and
//   write 0/1, as before. Dates are YYYY-MM-DD strings (DayType), timestamps ISO strings in text columns, kg and kcal
//   numbers (RealType). JSON (exercises.timer, .setting, app_settings.value, idempotency_keys.body) is text on both,
//   stored and handed back as written: JSON.parse/stringify in the module, as before.
// - Order: text compares byte by byte on both (SQLite's BINARY; in Postgres every text column is COLLATE "C",
//   see forPostgres below), so ORDER BY name gives the same order. NULLs do not: in ascending order SQLite sorts
//   them first, Postgres last. Ordering by a column that may be NULL (plan_entries.position, …) says where they go
//   (orderBy { position: 'asc nulls first' }, NULLS FIRST in SQL), or sorts in TypeScript. Without an ORDER BY the
//   order is undefined on both; tests on SQLite won't notice. That includes /api/export.json: today SELECT * of each
//   table, in rowid order with the columns in the table's order; moved, it names its columns (barcode_key stays out)
//   and orders every table by its key.
// - Numbers: SQLite's round() rounds halves away from zero, Postgres's round(double precision) to even; count() and
//   sum() of integers are bigint in Postgres, which pg hands back as strings ("3"). So round and add up in
//   TypeScript (as weight.ts's mean does), or Number() what an aggregate returns (em.count() already does). Sums of REAL in SQL may differ in the last digits
//   between the two (the order of adding); where that can show, add up in TypeScript.
// - Text matching: no $ilike: it is a syntax error on SQLite (MikroORM sends ILIKE as it is). LIKE ($like) is
//   case-insensitive in SQLite (ASCII only) and case-sensitive in Postgres, and Postgres's treats \ as its escape
//   character. No module of training.db matches text in SQL yet; the first that does needs a helper for both.
// - Dates in conditions: Postgres refuses what isn't a date ('2026-13-01', 'abc') with an error where SQLite simply
//   found nothing. Check every date from a request (isDate) before it goes into a query.
// - Raw SQL (em.execute, em.getKysely) only where the ORM can't say it, with a comment why, and the same on both
//   databases. The query builder (em.createQueryBuilder) only with `await qb.applyFilters()` before running it: it
//   doesn't apply filters by itself, and the later owner filter (one user's rows) must apply to every query.
import type { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { MikroORM, ReferenceKind, type MetadataStorage, type Options, type Platform } from '@mikro-orm/core'
import { Migrator } from '@mikro-orm/migrations'
import { SqlitePlatform, type AbstractSqlDriver } from '@mikro-orm/sql'
import { Activity, TrainingMinutes } from './activities/activities.ts'
import { Profile } from './body.ts'
import { Combo, ComboItem } from './diary/combos.ts'
import { DayStatus, DiaryEntry } from './diary/diary.ts'
import { Food, FoodBarcode, FoodPortion } from './diary/foods.ts'
import { MealName } from './diary/meals.ts'
import { RecipeIngredient } from './diary/recipes.ts'
import { IdempotencyKey } from './idempotency.ts'
import { ImportedItem } from './import-ont/import.ts'
import { adoptLegacyFile, tablesIn } from './legacy-schema.ts'
import { NodeSqliteDriver, nodeSqliteDialect } from './orm-sqlite.ts'
import { ReminderSent, ReminderSettings } from './reminders.ts'
import { AppSetting } from './settings.ts'
import { Supplement, SupplementIntake, SupplementReminderSent } from './supplements.ts'
import { DayEffort, DayNote, SetDetail, SetLog, SkippedExercise } from './training/log.ts'
import { Exercise, ExerciseGroup, MuscleGroup, Plan, PlanEntry } from './training/plan.ts'
import { Milestone } from './training/records.ts'
import { SettingChange } from './training/setting.ts'
import { Waist } from './waist.ts'
import { Weight } from './weight.ts'

export type DatabaseConfig = { kind: 'sqlite'; path: string } | { kind: 'postgres'; url: string }

/**
 * DATABASE_URL: sqlite:///absolute/path.db or postgres://user:password@host:port/database. Without it, the SQLite
 * file at DB_PATH (default data/training.db), as before DATABASE_URL existed. Throws on anything else.
 */
export function databaseConfig(env: Record<string, string | undefined> = process.env): DatabaseConfig {
  const url = env.DATABASE_URL
  if (!url) return { kind: 'sqlite', path: env.DB_PATH ?? 'data/training.db' }
  if (/^postgres(ql)?:\/\//.test(url)) return { kind: 'postgres', url }
  // sqlite:///data/training.db: three slashes, the path is absolute. sqlite://data/... would make "data" a host.
  if (url.startsWith('sqlite:///')) return { kind: 'sqlite', path: decodeURIComponent(new URL(url).pathname) }
  throw new Error('DATABASE_URL must be sqlite:///absolute/path.db or postgres://user:password@host:port/database.')
}

/** The tables of training.db: one entity each, defined next to the code that uses them. */
export const entities = [
  MuscleGroup,
  Exercise,
  ExerciseGroup,
  Plan,
  PlanEntry,
  SetLog,
  SetDetail,
  SkippedExercise,
  DayNote,
  DayEffort,
  Milestone,
  SettingChange,
  Profile,
  Weight,
  Waist,
  Activity,
  TrainingMinutes,
  Food,
  FoodBarcode,
  FoodPortion,
  MealName,
  DiaryEntry,
  DayStatus,
  RecipeIngredient,
  Combo,
  ComboItem,
  ImportedItem,
  IdempotencyKey,
  ReminderSettings,
  ReminderSent,
  Supplement,
  SupplementIntake,
  SupplementReminderSent,
  AppSetting,
]

export type Orm = MikroORM<AbstractSqlDriver>

// (Not new URL(…, import.meta.url): in the client's tests, jsdom's URL is not one fileURLToPath reads.)
const migrationsPath = (kind: DatabaseConfig['kind']) => join(import.meta.dirname, 'migrations', kind === 'sqlite' ? 'sqlite' : 'postgres')

/**
 * What only Postgres needs, set here once for all entities (SQLite has no collation "C" and no TRIM(BOTH FROM …)):
 * - every text column is COLLATE "C": compared and ordered byte by byte, as SQLite's BINARY does, whatever the
 *   database's own collation is. So ORDER BY name, min(), unique names and comparisons come out as in SQLite (with a
 *   language's collation "b" < "B" < "c", and the order would change with the server's locale);
 * - a CHECK's trim(x) is written as TRIM(BOTH FROM x), the same function, which is how Postgres hands it back: else the
 *   drift check and every new migration would see the CHECK as changed.
 */
function forPostgres(storage: MetadataStorage, platform: Platform) {
  if (platform instanceof SqlitePlatform) return
  for (const meta of storage.getAll().values()) {
    for (const prop of meta.props) if (prop.kind === ReferenceKind.SCALAR && prop.columnTypes?.[0] === 'text') prop.collation = 'C'
    for (const check of meta.checks)
      if (typeof check.expression === 'string') check.expression = check.expression.replace(/\btrim\((\w+)\)/g, 'TRIM(BOTH FROM $1)')
  }
}

/**
 * What both databases share: the entities, the migrations (one folder per database, made from the same entities).
 * Tests and scripts/migrations.ts add other drivers (PGlite) to it.
 */
export function baseOptions(kind: DatabaseConfig['kind']) {
  const path = migrationsPath(kind)
  return {
    entities,
    extensions: [Migrator],
    discovery: { afterDiscovered: forPostgres },
    migrations: {
      path,
      pathTs: path,
      // One snapshot per folder, named the same whatever the database is called: npm run migrations -- check compares
      // the entities with it, without a database.
      snapshotName: 'schema',
      // Not rewritten when migrations run: in the image the folder is read-only, and in a checkout it is tracked.
      snapshotOnMigrate: false,
      silent: true, // migrate says what it did, for whoever opens the database to log (main.ts)
    },
  } satisfies Partial<Options>
}

/** The options of an ORM on db's own connection. */
export function sqliteOptions(db: DatabaseSync) {
  return {
    ...baseOptions('sqlite'),
    driver: NodeSqliteDriver,
    dbName: db.location() ?? ':memory:',
    driverOptions: nodeSqliteDialect(db),
  } satisfies Partial<Options>
}

/** The options of an ORM on the Postgres database at url; its driver (and pg) is loaded only when it is used. */
export async function postgresOptions(url: string): Promise<Partial<Options>> {
  const { PostgreSqlDriver } = await import('@mikro-orm/postgresql')
  return { ...baseOptions('postgres'), driver: PostgreSqlDriver, clientUrl: url }
}

const ormsOn = new WeakMap<DatabaseSync, Orm>()

/**
 * The ORM on db's own connection: one per connection, made (synchronously) the first time it is asked for. db.ts opens
 * the file with it (migrate), and createApp without an ORM of its own uses the same one. Closing it leaves db open.
 */
export function ormOn(db: DatabaseSync): Orm {
  let orm = ormsOn.get(db)
  if (!orm) {
    orm = new MikroORM(sqliteOptions(db)) as Orm
    ormsOn.set(db, orm)
  }
  return orm
}

/** Opens the Postgres database at url and brings its tables up to date (migrate); log hears what was done. */
export async function openPostgres(url: string, log: (message: string) => void = () => {}) {
  const orm = (await MikroORM.init(await postgresOptions(url))) as Orm
  try {
    for (const done of await migrate(orm)) log(`Postgres: ${done}`)
  } catch (error) {
    await orm.close()
    throw error
  }
  return orm
}

const isSqlite = (orm: Orm) => orm.em.getPlatform() instanceof SqlitePlatform

/**
 * Runs the migrations that haven't run, and says what it did. An empty database gets them all, starting with the
 * baseline (all tables). A SQLite file from before the ORM (db is its connection) has tables but no migrations table:
 * it is adopted first (legacy-schema.ts), so the baseline counts as run on it.
 */
export async function migrate(orm: Orm, db?: DatabaseSync) {
  const migrator = orm.migrator as Migrator
  const done = []
  if (isSqlite(orm)) {
    if (!db) throw new Error('migrate needs the SQLite connection of the ORM (ormOn(db)).')
    const tables = tablesIn(db)
    // Asked only when the table is there: asking makes it, and a file that is refused must stay as it was.
    const migrated = tables.delete('mikro_orm_migrations') && (await migrator.getExecuted()).length > 0
    if (!migrated && tables.size > 0) {
      const added = await adoptLegacyFile(orm, db)
      done.push('adopted the tables made before the migrations: made again as the baseline makes them, rows kept')
      if (added.length) done.push(`added what tables of an older version lacked: ${added.join('; ')}`)
    }
  }
  for (const migration of await migrator.up()) done.push(`applied migration ${migration.name}`)
  return done
}
