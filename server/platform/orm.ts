// The ORM (MikroORM 7): which database (DATABASE_URL, else DB_PATH as before), the entities of all tables of training.db,
// opening it, its migrations, and the EntityManager of each request (request-em.ts). Every table of training.db is the
// ORM's, on SQLite (the default) and on Postgres alike. On SQLite the ORM has one connection to the file of its own
// (orm-sqlite.ts), which it opens when it connects and closes when it is closed. foods.db (reference foods, FTS5) is
// not the ORM's: it stays node:sqlite (foods/).
//
// How the modules use it:
// - The EntityManager: in a route, requestEm() (request-em.ts: a fork per request, which throws outside one, and is the
//   person's the request is for). Data functions take it as a parameter (putWeighIn(em, …)) so they work without a
//   request too. Work outside requests (reminders, completing past days, start-up) takes an EntityManager of each
//   person's own (owner.ts: userEm(orm, userId), or userEmIn(em, userId) inside a transaction), never orm.em itself.
// - Whose rows (owner.ts): every table of someone's data has user_id; every query of it is the person's of the
//   EntityManager (the filter "owner"), every row written gets their user_id, and an EntityManager without a person
//   refuses both. An id of another row a row is written with (exerciseId, groupId, …) must be one of the person's
//   rows: another person's is refused as an id no row has (the foreign keys are on the id alone and wouldn't). The
//   users table and instance-wide settings are nobody's; a route that changes the instance's is behind requireAdmin
//   (request-em.ts).
// - The person comes from the EntityManager, never from a request's body or query. A new table of someone's data:
//   `userId: () => owner()` first, first in its primary key and unique keys (an upsert's conflict target includes
//   it), listed in entities below; the migration gets the column, its foreign key and ON DELETE CASCADE from it.
//   isolation.test.ts fails for a route of it until the route is in its lists (docs/reference.md, "Users and ownership").
// - Transactions: em.transactional(async (em) => …), and use the em it hands in (or requestEm(), which inside it is
//   that em), never a new orm.em.fork(): on SQLite that fork waits for the one connection the transaction holds, so
//   it would wait forever. Nested ones are savepoints: a caught inner failure keeps the outer work. Writes elsewhere
//   (other requests) are not part of it; on SQLite they wait until it is over. So await only the database inside one,
//   never a fetch or a timer: on SQLite every other request waits meanwhile (orm.test.ts shows all of this).
// - Ids of new rows: em.insert() returns it (an INTEGER PRIMARY KEY in SQLite, a serial in Postgres); a created
//   entity has it after flush. Never rowid or lastInsertRowid: Postgres has none. (imported_items.row_id held a
//   weigh-in's rowid: NULL now, the weigh-in's key is its date. food_barcodes were listed ORDER BY rowid: the order
//   they were entered in is food_barcodes.position now.)
// - Upserts: em.upsert(Entity, data) is INSERT … ON CONFLICT (key) DO UPDATE of the columns in data; columns not in
//   data keep their value (INSERT OR REPLACE deleted the row first: other columns went back to their defaults).
//   INSERT OR IGNORE: em.insert in a try, or the query builder's .onConflict().ignore().
// - Foreign keys: a relation property holds the other row's id (mapToPk: exerciseId is a number). Both databases
//   enforce them, with the same ON DELETE (CASCADE, SET NULL or refusing): SQLite's foreign_keys is switched on for
//   the ORM's connection (orm-sqlite.ts). (A file adopted from before the ORM got them, see legacy-schema.ts.)
// - Flags (favourite, archived, …) are the numbers 0 and 1 on both databases (FlagType in orm-types.ts): compare and
//   write 0/1, as before. Dates are YYYY-MM-DD strings (DayType), timestamps ISO strings in text columns, kg and kcal
//   numbers (RealType). JSON (exercises.timer, .setting, user_settings.value, instance_settings.value, idempotency_keys.body) is text on both,
//   stored and handed back as written: JSON.parse/stringify in the module, as before.
// - Order: text compares byte by byte on both (SQLite's BINARY; in Postgres every text column is COLLATE "C",
//   see forPostgres below), so ORDER BY name gives the same order. NULLs do not: in ascending order SQLite sorts
//   them first, Postgres last. Ordering by a column that may be NULL (plan_entries.position, …) says where they go
//   (orderBy { position: 'asc nulls first' }, NULLS FIRST in SQL), or sorts in TypeScript. Without an ORDER BY the
//   order is undefined on both; tests on SQLite won't notice. (/api/export.json, export.ts, names its order: by id,
//   else SQLite's rowid, the order it always listed rows in, and Postgres's key.)
// - Numbers: SQLite's round() rounds halves away from zero, Postgres's round(double precision) to even; count() and
//   sum() of integers are bigint in Postgres, which pg hands back as strings ("3"). So round and add up in
//   TypeScript (as weight.ts's mean does), or Number() what an aggregate returns (em.count() already does). Sums of REAL in SQL may differ in the last digits
//   between the two (the order of adding); where that can show, add up in TypeScript.
// - Text matching: no $ilike: it is a syntax error on SQLite (MikroORM sends ILIKE as it is). LIKE ($like) is
//   case-insensitive in SQLite (ASCII only) and case-sensitive in Postgres, and Postgres's treats \ as its escape
//   character. No module of training.db matches text in SQL yet; the first that does needs a helper for both.
// - Dates in conditions: Postgres refuses what isn't a date ('2026-13-01', 'abc', the year 0) with an error where
//   SQLite simply found nothing. Check every date from a request (isDate, shared/dates.ts: 0100-01-01 to 9899-12-31)
//   before it goes into a query.
// - Whole numbers from a request: Postgres rounds 1.5 to 2 in an integer column (another row's id, another set) and
//   refuses what is beyond its integer, where SQLite stored it as it came. An id that names a row is looked up with
//   rowId (none for such a value); one written as another row's (a foreign key) goes through assertForeignIds, other
//   integers a request writes through storedAlike (orm-types.ts).
// - Raw SQL (em.execute, the connection, em.getKysely, raw(), node:sqlite): not on someone's data, as no filter reaches
//   it; elsewhere only where the ORM can't say it, with a comment why, the same on both databases. The query builder
//   (em.createQueryBuilder): call `await qb.applyFilters()` before running it. MikroORM's doesn't apply filters by
//   itself; the app's EntityManager (owner.ts) makes it apply them for someone's data before it runs anyway, but not
//   to its SQL taken as text (getQuery, getKnexQuery, …). Never `filters: false` or the owner filter switched off.
//   raw-sql.test.ts fails on all of these outside its allow-list of files, each with its reason.
import { join } from 'node:path'
import { MikroORM, ReferenceKind, type MetadataStorage, type Options, type Platform } from '@mikro-orm/core'
import { Migrator } from '@mikro-orm/migrations'
import { SqlitePlatform, type AbstractSqlDriver } from '@mikro-orm/sql'
import { Activity, TrainingMinutes } from '../activities/activities.ts'
import { Device, Identity, Invite, Passkey, Session } from '../auth/tables.ts'
import { Profile } from '../body.ts'
import { Combo, ComboItem } from '../diary/combos.ts'
import { DayStatus, DiaryEntry } from '../diary/diary.ts'
import { Food, FoodBarcode, FoodPortion } from '../diary/foods.ts'
import { MealName } from '../diary/meals.ts'
import { RecipeIngredient } from '../diary/recipes.ts'
import { IdempotencyKey } from './idempotency.ts'
import { ImportedItem } from '../import-ont/import.ts'
import { adoptLegacyFile, tablesIn } from './legacy-schema.ts'
import { NodeSqliteDialect, NodeSqliteDriver, writeAhead, type SqliteOpen } from './orm-sqlite.ts'
import { OwnedEntityManager, OwnerCheck, ownerFilter } from './owner.ts'
import { ReminderSent, ReminderSettings } from '../reminders.ts'
import { InstanceSetting, UserSetting } from '../settings.ts'
import { Supplement, SupplementIntake, SupplementSlotReminder, SupplementSlotReminderSent } from '../supplements.ts'
import { User } from './users.ts'
import { DayEffort, DayNote, SetDetail, SetLog, SkippedExercise } from '../training/log.ts'
import { Exercise, ExerciseGroup, MuscleGroup, Plan, PlanEntry } from '../training/plan.ts'
import { Milestone } from '../training/records.ts'
import { SettingChange } from '../training/setting.ts'
import { Waist } from '../waist.ts'
import { Weight } from '../weight.ts'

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
  User,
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
  SupplementSlotReminder,
  SupplementSlotReminderSent,
  UserSetting,
  InstanceSetting,
  Device,
  Session,
  Invite,
  Identity,
  Passkey,
]

export type Orm = MikroORM<AbstractSqlDriver>

/** The tables of someone's data: the entities with a user_id (owner.ts). */
export const ownedEntities = entities.filter((entity) => 'userId' in entity.meta.properties)

// (Not new URL(…, import.meta.url): in the client's tests, jsdom's URL is not one fileURLToPath reads.)
const migrationsPath = (kind: DatabaseConfig['kind']) => join(import.meta.dirname, '..', 'migrations', kind === 'sqlite' ? 'sqlite' : 'postgres')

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
    // Every query of someone's data only theirs, every new row theirs (owner.ts).
    // (A SqlEntityManager for both drivers: its type wants each driver's own subclass of it, which adds nothing used here.)
    entityManager: OwnedEntityManager as never,
    filters: { owner: ownerFilter(ownedEntities) },
    // Not a join to every referenced row to apply its filter (a set's exercise, a diary entry's food): each table has
    // its own user_id, which the filter checks; the joins only cost time (the history of 8 weeks took twice as long).
    autoJoinRefsForFilters: false,
    subscribers: [new OwnerCheck()],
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

/**
 * The options of an ORM on the SQLite file at path (':memory:': a database as long as the ORM is open), on a connection
 * of its own; open makes it (tests: a copy of a database in memory).
 */
export function sqliteOptions(path: string, open: SqliteOpen = path) {
  return {
    ...baseOptions('sqlite'),
    driver: NodeSqliteDriver,
    dbName: path,
    driverOptions: new NodeSqliteDialect(open),
  } satisfies Partial<Options>
}

/** An ORM on the SQLite file at path (see sqliteOptions); it connects, and so opens the file, at its first query. */
export const sqliteOrm = (path: string, open?: SqliteOpen) => new MikroORM(sqliteOptions(path, open)) as Orm

/**
 * The node:sqlite connection of a SQLite ORM, connected first if it isn't yet: for adopting a file from before the ORM
 * (legacy-schema.ts), which works on the file's tables before the migrations know them, and for tests. Nothing else
 * goes around the ORM.
 */
export async function sqliteConnection(orm: Orm) {
  await orm.em.getConnection().execute('select 1')
  const dialect = orm.config.get('driverOptions') as NodeSqliteDialect
  return dialect.connection!
}

/** The options of an ORM on the Postgres database at url; its driver (and pg) is loaded only when it is used. */
export async function postgresOptions(url: string): Promise<Partial<Options>> {
  const { PostgreSqlDriver } = await import('@mikro-orm/postgresql')
  return { ...baseOptions('postgres'), driver: PostgreSqlDriver, clientUrl: url }
}

/**
 * Opens the SQLite file at path (made when it isn't there) and brings its tables up to date (migrate): a file from
 * before the ORM is adopted first, one that isn't this app's is refused, and closed. Then it writes ahead (WAL,
 * writeAhead in orm-sqlite.ts). log hears what was done.
 */
export async function openSqlite(path: string, log: (message: string) => void = () => {}) {
  const orm = sqliteOrm(path)
  try {
    for (const done of await migrate(orm)) log(`${path}: ${done}`)
    writeAhead(await sqliteConnection(orm))
  } catch (error) {
    await orm.close()
    throw error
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
 * baseline (all tables). A SQLite file from before the ORM has tables but no migrations table: it is adopted first
 * (legacy-schema.ts), so the baseline counts as run on it.
 */
export async function migrate(orm: Orm) {
  const migrator = orm.migrator as Migrator
  const done = []
  if (isSqlite(orm)) {
    const db = await sqliteConnection(orm)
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
