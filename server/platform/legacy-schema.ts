// SQLite files from before the ORM (v0.1.0 and every install until the move): their tables were made and upgraded by
// db.ts on every start (CREATE TABLE IF NOT EXISTS, then the columns added since, then one-time fix-ups). A file
// like that has tables but no migrations table. Adopting it (adoptLegacyFile, run once by orm.ts's migrate) brings it
// to the last shape that code knew, with exactly that code (frozen here, never to change again), gives the
// barcodes their barcode_key, checks every table against the baseline migration's (differences), makes every table
// again exactly as the baseline migration makes it, with the file's rows (rebuildTables), and marks the baseline as
// run, all in one transaction. After that the file is the same as one the baseline made, and the migrations after it
// run on it as on any other database. It reads and changes the file's tables with node:sqlite, on the ORM's own
// connection (orm.ts, sqliteConnection), before any migration runs: the one place outside tests that goes around
// the ORM in training.db.
// Nothing else uses this module (and tests, to make such files).
import type { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import type { Migration, Migrator } from '@mikro-orm/migrations'
import { DatabaseSchema, type AbstractSqlConnection, type AbstractSqlPlatform, type DatabaseTable } from '@mikro-orm/sql'
import type { Orm } from './orm.ts'
import { checksIn } from './sqlite-driver.ts'

// The tables as each module created them, in the order db.ts ran them.
// As it was in training/plan.ts:
const planSchema = `
  CREATE TABLE IF NOT EXISTS muscle_groups (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> '')
  );
  CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> ''),
    measure TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps', 'seconds')), -- what set_details.reps counts
    archived INTEGER NOT NULL DEFAULT 0 -- hidden from plan and pickers, history kept
  ); -- plus track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer, setting, counts_reps (see addedColumns)
  CREATE TABLE IF NOT EXISTS exercise_groups (
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES muscle_groups ON DELETE CASCADE,
    PRIMARY KEY (exercise_id, group_id)
  );
  -- A plan applies from starts_on until the day before the next plan starts; the first one also to the days before it.
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY,
    starts_on TEXT NOT NULL UNIQUE, -- YYYY-MM-DD
    note TEXT NOT NULL DEFAULT '' -- why it changed, optional
  );
  -- A plan repeats every week. sets and reps are free text such as "5–6" or "~10 min".
  CREATE TABLE IF NOT EXISTS plan_entries (
    id INTEGER PRIMARY KEY,
    plan_id INTEGER REFERENCES plans ON DELETE CASCADE, -- set for every entry (see ensurePlan)
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7), -- 1 = Monday
    position INTEGER, -- its place within the day (lowest first); see addedColumns
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    sets TEXT NOT NULL,
    reps TEXT NOT NULL,
    notes TEXT NOT NULL,
    optional INTEGER NOT NULL
  );
`

// As it was in training/log.ts:
const logSchema = `
  CREATE TABLE IF NOT EXISTS set_logs (
    date TEXT NOT NULL, -- YYYY-MM-DD
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    sets_done INTEGER NOT NULL,
    PRIMARY KEY (date, exercise_id)
  );
  -- Optional reps/weight of single done sets. Removed with their day's log entry.
  CREATE TABLE IF NOT EXISTS set_details (
    date TEXT NOT NULL,
    exercise_id INTEGER NOT NULL,
    set_number INTEGER NOT NULL, -- 1 = first set of that exercise on that date
    reps INTEGER, -- or seconds, see exercises.measure
    weight_kg REAL,
    PRIMARY KEY (date, exercise_id, set_number),  -- plus easier_reps, timed_reps (see addedColumns)
    FOREIGN KEY (date, exercise_id) REFERENCES set_logs (date, exercise_id) ON DELETE CASCADE
  );
  -- Planned exercises left out on purpose on one date.
  CREATE TABLE IF NOT EXISTS skipped_exercises (
    date TEXT NOT NULL,
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    PRIMARY KEY (date, exercise_id)
  );
  CREATE TABLE IF NOT EXISTS day_notes (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    note TEXT NOT NULL
  );
  -- How hard a day's training felt (session RPE, 1–10): per exercise with its own effort (exercises.own_effort, e.g.
  -- bouldering), and exercise_id 0 for all the others together. Removed with their exercise (plan.ts).
  CREATE TABLE IF NOT EXISTS day_efforts (
    date TEXT NOT NULL, -- YYYY-MM-DD
    exercise_id INTEGER NOT NULL, -- 0 = the exercises without an effort of their own
    rpe INTEGER NOT NULL CHECK (rpe BETWEEN 1 AND 10),
    PRIMARY KEY (date, exercise_id)
  );
`

// As it was in body.ts:
const bodySchema = `
  -- Profile and goal settings. A row applies from valid_from until the next one, so a past day is
  -- always judged by the settings it had. Amounts: rate_pct is % body weight per week, fixed_kcal kcal
  -- per day; goal says whether they are lost or gained.
  CREATE TABLE IF NOT EXISTS profile (
    valid_from TEXT PRIMARY KEY, -- YYYY-MM-DD
    sex TEXT NOT NULL CHECK (sex IN ('male', 'female')),
    birth_date TEXT NOT NULL,
    height_cm REAL NOT NULL CHECK (height_cm BETWEEN 100 AND 250),
    pal REAL NOT NULL CHECK (pal BETWEEN 1 AND 2.5), -- activity level of a day without training
    goal TEXT NOT NULL CHECK (goal IN ('cut', 'maintain', 'gain')),
    goal_mode TEXT NOT NULL CHECK (goal_mode IN ('rate', 'kcal')),
    rate_pct REAL NOT NULL CHECK (rate_pct BETWEEN 0 AND 2),
    fixed_kcal REAL NOT NULL CHECK (fixed_kcal BETWEEN 0 AND 1500),
    macro_mode TEXT NOT NULL CHECK (macro_mode IN ('perKg', 'ratio')),
    protein_per_kg REAL NOT NULL CHECK (protein_per_kg >= 0),
    fat_per_kg REAL NOT NULL CHECK (fat_per_kg >= 0),
    protein_pct REAL NOT NULL,
    carbs_pct REAL NOT NULL,
    fat_pct REAL NOT NULL,
    activity_share REAL NOT NULL CHECK (activity_share BETWEEN 0 AND 1),
    fibre_min_g REAL NOT NULL,
    salt_max_g REAL NOT NULL,
    sugar_max_pct REAL NOT NULL,
    saturated_fat_max_pct REAL NOT NULL,
    tdee_mode TEXT NOT NULL CHECK (tdee_mode IN ('formula', 'adaptive')),
    adaptive_base_kcal REAL, -- accepted adaptive TDEE estimate, used while tdee_mode = 'adaptive'
    CHECK (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01)
  ); -- plus goal_weight_kg and adaptive_activity_kcal (see addedColumns)
`

// As it was in weight.ts:
const weightSchema = `
  -- One weigh-in per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS weights (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    kg REAL NOT NULL CHECK (kg BETWEEN 20 AND 400)
  );
`

// As it was in activities/activities.ts:
const activitySchema = `
  -- Activities entered by hand. kcal is a snapshot taken with the current weight when it was entered.
  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL, -- YYYY-MM-DD
    code TEXT NOT NULL, -- 2024 Adult Compendium code
    minutes REAL NOT NULL CHECK (minutes > 0),
    kcal REAL NOT NULL,
    note TEXT NOT NULL DEFAULT ''
  );
  -- Minutes of a training activity on one date set by hand, instead of done sets × minutes per set.
  CREATE TABLE IF NOT EXISTS training_minutes (
    date TEXT NOT NULL,
    activity_code TEXT NOT NULL,
    minutes REAL NOT NULL CHECK (minutes >= 0),
    PRIMARY KEY (date, activity_code)
  );
`

// As it was in diary/foods.ts:
const foodSchema = `
  -- Your foods: own ones (from a label), copies of reference foods (made the first time one is logged; editing
  -- a copy is your correction, an import never touches it) and recipes (kind 'recipe', their ingredients in
  -- recipe_ingredients, see recipes.ts). Nutrients per 100 g or 100 ml of unit; NULL = not known.
  CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('own', 'copy', 'recipe')),
    ref_id TEXT UNIQUE, -- copies: the reference food ("bls:C133000", "off:4000417025005")
    name TEXT NOT NULL CHECK (name <> ''),
    brand TEXT,
    unit TEXT NOT NULL CHECK (unit IN ('g', 'ml')),
    kcal REAL NOT NULL CHECK (kcal >= 0),
    protein REAL,
    carbs REAL,
    sugar REAL,
    fat REAL,
    saturated_fat REAL,
    fibre REAL,
    salt REAL,
    favourite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, -- hidden from search and pickers; logged entries keep their snapshot
    created_at TEXT NOT NULL, -- ISO timestamp
    updated_at TEXT NOT NULL
  );
  -- Barcodes as typed; the same code with or without leading zeros (UPC-A / EAN-13) is one barcode.
  CREATE TABLE IF NOT EXISTS food_barcodes (
    barcode TEXT PRIMARY KEY,
    food_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE
  );
  CREATE UNIQUE INDEX IF NOT EXISTS food_barcodes_key ON food_barcodes (ltrim(barcode, '0'));
  CREATE INDEX IF NOT EXISTS food_barcodes_food ON food_barcodes (food_id);
  -- "1 Scheibe = 40 g": amount in the food's unit.
  CREATE TABLE IF NOT EXISTS food_portions (
    id INTEGER PRIMARY KEY,
    food_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (name <> ''),
    amount REAL NOT NULL CHECK (amount > 0),
    position INTEGER NOT NULL,
    UNIQUE (food_id, name)
  );
`

// As it was in diary/meals.ts:
const mealSchema = `
  -- Display names of the meals, when changed from the default. Entries store the key, so renaming changes no day.
  CREATE TABLE IF NOT EXISTS meal_names (
    meal TEXT PRIMARY KEY, -- breakfast | lunch | dinner | snacks
    name TEXT NOT NULL CHECK (name <> '')
  );
`

// As it was in diary/diary.ts:
const diarySchema = `
  -- What was eaten. Each entry keeps a snapshot of the nutrients of the eaten amount, so changing or archiving
  -- the food (or a new import) never changes a logged day. Quick adds have no food and no amount.
  CREATE TABLE IF NOT EXISTS diary_entries (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL, -- YYYY-MM-DD
    meal TEXT NOT NULL, -- breakfast | lunch | dinner | snacks (names in meal_names)
    food_id INTEGER REFERENCES foods ON DELETE SET NULL,
    name TEXT NOT NULL CHECK (name <> ''), -- the food's name when logged
    brand TEXT,
    amount REAL CHECK (amount > 0), -- in unit; NULL for a quick add
    unit TEXT CHECK (unit IN ('g', 'ml')),
    portion_name TEXT, -- logged as portions: amount = portion_count × that portion
    portion_count REAL,
    kcal REAL NOT NULL CHECK (kcal >= 0),
    protein REAL, -- grams in this entry; NULL = not known (counts as 0 in totals)
    carbs REAL,
    sugar REAL,
    fat REAL,
    saturated_fat REAL,
    fibre REAL,
    salt REAL,
    created_at TEXT NOT NULL, -- ISO timestamp
    sort INTEGER NOT NULL -- order within the date's meal
  );
  CREATE INDEX IF NOT EXISTS diary_entries_date ON diary_entries (date, meal, sort);
  CREATE INDEX IF NOT EXISTS diary_entries_food ON diary_entries (food_id);
  CREATE INDEX IF NOT EXISTS diary_entries_food_date ON diary_entries (food_id, date);
  -- "I logged everything on this day" (the adaptive TDEE only uses complete days).
  CREATE TABLE IF NOT EXISTS day_status (
    date TEXT PRIMARY KEY,
    complete INTEGER NOT NULL DEFAULT 0
  );
`

// As it was in diary/recipes.ts:
const recipeSchema = `
  -- The ingredients of a recipe (foods.kind = 'recipe'). An ingredient is never a recipe itself. A food that is an
  -- ingredient is archived instead of deleted, so food_id always points to a food.
  CREATE TABLE IF NOT EXISTS recipe_ingredients (
    id INTEGER PRIMARY KEY,
    recipe_id INTEGER NOT NULL REFERENCES foods ON DELETE CASCADE,
    food_id INTEGER NOT NULL REFERENCES foods,
    amount REAL NOT NULL CHECK (amount > 0), -- in the ingredient's unit
    portion_name TEXT, -- entered as portions: amount = portion_count × that portion (just a label)
    portion_count REAL,
    position INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS recipe_ingredients_recipe ON recipe_ingredients (recipe_id, position);
  CREATE INDEX IF NOT EXISTS recipe_ingredients_food ON recipe_ingredients (food_id);
`

// As it was in diary/combos.ts:
const comboSchema = `
  CREATE TABLE IF NOT EXISTS combos (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL CHECK (name <> ''),
    favourite INTEGER NOT NULL DEFAULT 0,
    archived INTEGER NOT NULL DEFAULT 0, -- hidden from the add sheet
    created_at TEXT NOT NULL, -- ISO timestamp
    updated_at TEXT NOT NULL
  );
  -- A food that is in a combo is archived instead of deleted, so food_id always points to a food.
  CREATE TABLE IF NOT EXISTS combo_items (
    id INTEGER PRIMARY KEY,
    combo_id INTEGER NOT NULL REFERENCES combos ON DELETE CASCADE,
    food_id INTEGER NOT NULL REFERENCES foods,
    amount REAL NOT NULL CHECK (amount > 0), -- in the food's unit
    portion_name TEXT, -- entered as portions: amount = portion_count × that portion (just a label)
    portion_count REAL,
    position INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS combo_items_combo ON combo_items (combo_id, position);
  CREATE INDEX IF NOT EXISTS combo_items_food ON combo_items (food_id);
`

// As it was in import-ont/import.ts:
const importSchema = `
  -- Rows created by an import, by the key they had in the source, so importing the same file again skips them.
  CREATE TABLE IF NOT EXISTS imported_items (
    source TEXT NOT NULL, -- 'ont' (OpenNutriTracker)
    kind TEXT NOT NULL CHECK (kind IN ('intake', 'activity', 'food', 'weight')),
    key TEXT NOT NULL, -- the source's id (intake/activity id; custom:<code or name>, recipe:<id> for foods; the date for weights)
    row_id INTEGER NOT NULL, -- diary_entries.id, activities.id, foods.id or weights.rowid
    imported_at TEXT NOT NULL, -- ISO timestamp
    PRIMARY KEY (source, kind, key)
  );
`

// As it was in idempotency.ts:
const idempotencySchema = `
  -- Successful answers to writes sent with an Idempotency-Key, kept 7 days. A cache: not part of the export.
  CREATE TABLE IF NOT EXISTS idempotency_keys (
    key TEXT PRIMARY KEY,
    method TEXT NOT NULL,
    path TEXT NOT NULL,
    status INTEGER NOT NULL,
    body TEXT, -- the JSON answer; NULL for an empty one (204)
    created_at TEXT NOT NULL -- ISO timestamp
  );
`

// As it was in waist.ts:
const waistSchema = `
  -- One waist measurement per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS waist (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    cm REAL NOT NULL CHECK (cm BETWEEN 30 AND 250)
  ); -- plus neck_cm (see addedColumns): optional, measured with the waist
`

// As it was in reminders.ts:
const reminderSchema = `
  -- One row (id 1): the ntfy settings. Times are local "HH:MM" (TZ of the server); NULL switches that reminder off.
  CREATE TABLE IF NOT EXISTS reminder_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL DEFAULT 0,
    server_url TEXT, -- NULL = NTFY_URL from the environment
    topic TEXT NOT NULL DEFAULT 'training',
    weigh_in_by TEXT DEFAULT '10:00',
    logged_by TEXT DEFAULT '20:00'
  );
  -- Reminders sent, so each goes out at most once a day.
  CREATE TABLE IF NOT EXISTS reminders_sent (
    date TEXT NOT NULL, -- YYYY-MM-DD, local
    kind TEXT NOT NULL CHECK (kind IN ('weighIn', 'logged')),
    sent_at TEXT NOT NULL, -- ISO timestamp
    PRIMARY KEY (date, kind)
  );
`

// As it was in supplements.ts:
const supplementSchema = `
  CREATE TABLE IF NOT EXISTS supplements (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (trim(name) <> ''),
    dose REAL NOT NULL CHECK (dose > 0), -- the usual amount, in unit; a tick on Today logs this
    unit TEXT NOT NULL,
    water_kg REAL CHECK (water_kg BETWEEN 0 AND 3), -- creatine: kg of water held with full stores; NULL = holds none
    archived INTEGER NOT NULL DEFAULT 0, -- off Today; its intakes stay (and still count for the water)
    position INTEGER NOT NULL DEFAULT 0
  );
  -- One row per supplement and date it was taken: the amount that day, in the supplement's unit.
  CREATE TABLE IF NOT EXISTS supplement_intake (
    supplement_id INTEGER NOT NULL REFERENCES supplements ON DELETE CASCADE,
    date TEXT NOT NULL, -- YYYY-MM-DD
    amount REAL NOT NULL CHECK (amount > 0),
    PRIMARY KEY (supplement_id, date)
  );
  -- Supplement reminders sent, so each goes out at most once a day.
  CREATE TABLE IF NOT EXISTS supplement_reminders_sent (
    date TEXT NOT NULL, -- YYYY-MM-DD, local
    supplement_id INTEGER NOT NULL REFERENCES supplements ON DELETE CASCADE,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (date, supplement_id)
  );
`

// As it was in training/records.ts:
const recordSchema = `
  CREATE TABLE IF NOT EXISTS milestones (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL, -- YYYY-MM-DD
    exercise_id INTEGER REFERENCES exercises ON DELETE CASCADE, -- NULL: not about one exercise, the note says what
    reps INTEGER, -- or seconds, see exercises.measure
    weight_kg REAL,
    note TEXT NOT NULL DEFAULT ''
  );
`

// As it was in training/setting.ts:
const settingSchema = `
  CREATE TABLE IF NOT EXISTS setting_changes (
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    date TEXT NOT NULL, -- YYYY-MM-DD: the value applies from here until the next change
    value REAL NOT NULL,
    PRIMARY KEY (exercise_id, date)
  );
`

// As it was in settings.ts:
const settingsSchema = `
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL -- JSON
  );
`

const tableSchemas = [
  planSchema,
  logSchema,
  bodySchema,
  weightSchema,
  activitySchema,
  foodSchema,
  mealSchema,
  diarySchema,
  recipeSchema,
  comboSchema,
  importSchema,
  idempotencySchema,
  waistSchema,
  reminderSchema,
  supplementSchema,
  recordSchema,
  settingSchema,
  settingsSchema,
]

// Columns added after a table was first created: CREATE TABLE IF NOT EXISTS leaves existing tables as they are.
const addedColumns = [
  ['exercises', 'measure', "TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps', 'seconds'))"],
  ['exercises', 'archived', 'INTEGER NOT NULL DEFAULT 0'],
  ['exercises', 'activity_code', "TEXT DEFAULT '02054'"], // Compendium code its sets count as; NULL = not counted
  ['exercises', 'minutes_per_set', 'REAL NOT NULL DEFAULT 3 CHECK (minutes_per_set >= 0)'], // incl. rest
  // What Today asks for per done set: just the count, its reps (or seconds, see measure), or those and the kg.
  ['exercises', 'track', "TEXT NOT NULL DEFAULT 'sets' CHECK (track IN ('sets', 'amount', 'weighted'))"],
  // An easier variation each set ends with (pistols, then box pistols): its reps are noted per set too. NULL = none.
  ['exercises', 'easier', "TEXT CHECK (easier <> '')"],
  ['set_details', 'easier_reps', 'INTEGER'], // reps (or seconds) of the exercise's easier variation in that set
  // A held exercise that also counts reps in that time (side plank with hip dips): its sets note seconds and reps.
  ['exercises', 'counts_reps', 'INTEGER NOT NULL DEFAULT 0'],
  ['set_details', 'timed_reps', 'INTEGER'], // reps done within the set's seconds (exercises that count them)
  // Its kg are added to body weight (weighted pull-ups, hangs, dips): sets also show as % of body weight.
  ['exercises', 'bodyweight', 'INTEGER NOT NULL DEFAULT 0'],
  // Its own effort (RPE) per day, apart from the rest of the day's training (bouldering).
  ['exercises', 'own_effort', 'INTEGER NOT NULL DEFAULT 0'],
  ['plan_entries', 'plan_id', 'INTEGER REFERENCES plans ON DELETE CASCADE'], // the plan it belongs to (ensurePlan)
  ['plan_entries', 'position', 'INTEGER'], // its place within the day; existing entries keep the order they were added in
  ['exercises', 'timer', 'TEXT'], // the hang timer's settings as JSON (rules.ts Timer); NULL = from the plan's reps
  ['exercises', 'setting', 'TEXT'], // what makes it harder without kg, as JSON (rules.ts Setting); NULL = none
  ['milestones', 'level_up', 'INTEGER NOT NULL DEFAULT 0'], // 1: made from a harder setting (training/setting.ts)
  ['foods', 'recipe_weight', 'REAL CHECK (recipe_weight > 0)'], // recipes: cooked weight in g; NULL = sum of the ingredients
  ['foods', 'recipe_portions', 'REAL CHECK (recipe_portions > 0)'], // recipes: number of portions; NULL = none
  ['profile', 'goal_weight_kg', 'REAL CHECK (goal_weight_kg BETWEEN 20 AND 400)'], // optional, for the forecast only
  // Daily mean activity kcal in the window of the accepted adaptive estimate (see adaptiveBase); NULL = 0.
  ['profile', 'adaptive_activity_kcal', 'REAL CHECK (adaptive_activity_kcal >= 0)'],
  ['diary_entries', 'combo_id', 'INTEGER REFERENCES combos ON DELETE SET NULL'], // logged as part of this combo
  ['waist', 'neck_cm', 'REAL CHECK (neck_cm BETWEEN 20 AND 80)'], // optional, for the Navy body fat estimate
  ['supplements', 'step', 'REAL CHECK (step > 0)'], // amount one tap on Today adds; NULL = the whole dose
  ['supplements', 'remind_at', 'TEXT'], // local "HH:MM": a reminder when the dose isn't complete by then; NULL = none
]

/** Once, when exercises.activity_code and minutes_per_set are added: the defaults for the existing exercises. */
function setExerciseActivityDefaults(db: DatabaseSync) {
  db.exec(`
    UPDATE exercises SET activity_code = '02054', minutes_per_set = 3; -- resistance training, multiple exercises
    UPDATE exercises SET activity_code = '02024', minutes_per_set = 2 WHERE measure = 'seconds'; -- holds: calisthenics, light
    UPDATE exercises SET activity_code = '15537', minutes_per_set = 90 WHERE lower(name) LIKE '%boulder%'; -- 1 set = session
    UPDATE exercises SET activity_code = '02024', minutes_per_set = 10 WHERE lower(name) = 'light hangs';
    UPDATE exercises SET activity_code = '02022', minutes_per_set = 3.5 WHERE lower(name) = 'max hangs'; -- calisthenics, moderate
  `)
}

/** Once, when exercises.track is added: exercises keep asking for what was already noted for their sets. */
function trackWhatWasLogged(db: DatabaseSync) {
  db.exec(`
    UPDATE exercises SET track = 'amount' WHERE id IN (SELECT exercise_id FROM set_details WHERE reps IS NOT NULL);
    UPDATE exercises SET track = 'weighted' WHERE id IN (SELECT exercise_id FROM set_details WHERE weight_kg IS NOT NULL);
  `)
}

/** Once, when exercises.bodyweight is added: the usual exercises that hang or push the body plus kg. */
function markBodyweightExercises(db: DatabaseSync) {
  db.exec(`
    UPDATE exercises SET bodyweight = 1
    WHERE lower(name) LIKE '%pull-up%' OR lower(name) LIKE '%pull up%' OR lower(name) LIKE '%pullup%'
       OR lower(name) LIKE '%chin-up%' OR lower(name) LIKE '%hang%' OR lower(name) LIKE '%lock-off%'
       OR lower(name) LIKE '%dip%' OR lower(name) LIKE '%muscle-up%';
  `)
}

/**
 * What db.ts did to the tables on every start until the ORM: the file ends up with every table and column the
 * baseline makes, whatever version made it (only the barcode_key is new since). Without a transaction of its own:
 * adoptLegacyFile's holds it. (The rest of that start, ensurePlan and the setup_checked marker, runs on every start
 * still: db.ts.)
 */
export function upgradeLegacySchema(db: DatabaseSync) {
  for (const tableSchema of tableSchemas) db.exec(tableSchema)
  const added = []
  for (const [table, column, definition] of addedColumns) {
    const exists = db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column)
    if (exists) continue
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    added.push(`${table}.${column}`)
  }
  if (added.includes('exercises.activity_code')) setExerciseActivityDefaults(db) // once, for the existing exercises
  if (added.includes('exercises.track')) trackWhatWasLogged(db)
  if (added.includes('exercises.bodyweight')) markBodyweightExercises(db)
  if (added.includes('plan_entries.position')) db.exec('UPDATE plan_entries SET position = id')
  if (added.includes('exercises.own_effort')) db.exec("UPDATE exercises SET own_effort = 1 WHERE lower(name) LIKE '%boulder%'")
  db.exec('CREATE INDEX IF NOT EXISTS diary_entries_combo ON diary_entries (combo_id)') // after combo_id was added
  db.exec('CREATE INDEX IF NOT EXISTS plan_entries_plan ON plan_entries (plan_id, weekday)') // after plan_id was added
}

/**
 * New with the ORM: a barcode's digits without leading zeros are a column of their own (barcode_key, unique), instead
 * of the index on ltrim(barcode, '0'), which only SQLite has. Filled from the barcodes there (the same ltrim, so the
 * same keys, and unique as the old index made them), then the old index goes.
 */
function keyBarcodes(db: DatabaseSync, indexName: string) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('food_barcodes') WHERE name = 'barcode_key'").get())
    db.exec('ALTER TABLE food_barcodes ADD COLUMN barcode_key TEXT')
  db.exec(`
    UPDATE food_barcodes SET barcode_key = ltrim(barcode, '0');
    DROP INDEX IF EXISTS food_barcodes_key;
    CREATE UNIQUE INDEX IF NOT EXISTS "${indexName}" ON food_barcodes (barcode_key);
  `)
}

/** The names of the file's tables (not SQLite's own, sqlite_…). */
export function tablesIn(db: DatabaseSync) {
  const rows = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'").all()
  return new Set(rows.map((row) => String(row.name)))
}

/** How to make a SQLite database in memory to compare with (orm.ts's sqliteOrm and sqliteConnection, from migrate). */
type ScratchSqlite = { sqliteOrm: (path: string) => Orm; sqliteConnection: (orm: Orm) => Promise<DatabaseSync> }

/**
 * Adopts the SQLite file of db (see the top of this file); orm is the ORM whose connection db is (sqliteConnection). All or nothing: a
 * file whose tables don't match the baseline's, or whose rows break what the rebuilt tables require, is refused with
 * what is wrong, and left as it was. Returns what the rebuild added to the file's tables (differences' notes), to be
 * logged.
 */
export async function adoptLegacyFile(orm: Orm, db: DatabaseSync, scratch: ScratchSqlite) {
  const migrator = orm.migrator as Migrator
  const tables = tablesIn(db)
  // Off for the rebuild (tables are dropped while others still point to them), and only outside a transaction does
  // the pragma do anything. Checked at the end instead (foreign_key_check), and on again afterwards whatever happens.
  db.exec('PRAGMA foreign_keys = OFF')
  try {
    db.exec('BEGIN')
    // Asking for the migrations makes their table: in this transaction, so a file refused is left as it was.
    const [baseline] = await migrator.getPending()
    if (!baseline?.name.endsWith('_baseline') || !baseline.path) throw new Error(`The first migration must be the baseline, not ${baseline?.name}.`)
    const statements = await baselineSql(orm, baseline as { name: string; path: string })
    const target = await schemaMadeBy(statements, scratch)
    if (!target.getTables().some((table) => tables.has(table.name)))
      throw new Error(`${db.location() ?? 'This database'} has tables, but none of Pumpernickel's: is it the right file? Nothing was changed.`)
    upgradeLegacySchema(db)
    const barcodeKeyIndex = target
      .getTable('food_barcodes')!
      .getIndexes()
      .find((index) => index.columnNames.join() === 'barcode_key')!
    keyBarcodes(db, barcodeKeyIndex.keyName)
    const found = target.getTables().map((table) => differences(db, table))
    const problems = [
      ...found.flatMap((table) => table.problems),
      ...triggersAndViews(
        db,
        target.getTables().map((table) => table.name),
      ),
    ]
    if (problems.length) throw new Error(`The database's tables don't match Pumpernickel's, so it was left as it was: ${problems.join('; ')}`)
    await rebuildTables(db, statements)
    // The migrations table and the baseline in it, on this connection and so in this transaction.
    await migrator.getStorage().logMigration({ name: baseline.name })
    db.exec('COMMIT')
    return found.flatMap((table) => table.notes)
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK')
    throw error
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
}

/** The statements of the baseline migration (create table, create index), as it runs them on a new file. */
async function baselineSql(orm: Orm, baseline: { name: string; path: string }) {
  const module = await import(pathToFileURL(baseline.path).href)
  const migration: Migration = new module[baseline.name](orm.em.getDriver(), orm.config)
  await migration.up()
  return migration.getQueries().map(String)
}

/**
 * The tables and indexes the statements make (the baseline's), as MikroORM reads them from a database in memory made by
 * them: what an adopted file must match. Not the entities: they are the shape after every migration, and the ones
 * after the baseline run on the adopted file like on any other.
 */
async function schemaMadeBy(statements: string[], { sqliteOrm, sqliteConnection }: ScratchSqlite) {
  const orm = sqliteOrm(':memory:')
  try {
    const scratch = await sqliteConnection(orm)
    for (const statement of statements) scratch.exec(statement)
    const em = orm.em.fork()
    return await DatabaseSchema.create(em.getConnection() as AbstractSqlConnection, em.getPlatform() as AbstractSqlPlatform, orm.config)
  } finally {
    await orm.close()
  }
}

/** A trigger or a view on the app's tables: never made by the app, and the rebuild would lose it. */
function triggersAndViews(db: DatabaseSync, tables: string[]) {
  const rows = db.prepare(`SELECT type, name, tbl_name FROM sqlite_master WHERE type IN ('trigger', 'view')`).all() as {
    type: string
    name: string
    tbl_name: string
  }[]
  return rows
    .filter((row) => row.type === 'view' || tables.includes(row.tbl_name))
    .map((row) => `${row.tbl_name}: a ${row.type} (${row.name}) the app never made`)
}

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`

/**
 * Every table of the baseline made again exactly as the baseline makes it, with the file's rows: SQLite's way of
 * changing a table (sqlite.org/lang_altertable.html, "other kinds of table schema changes"): a new table, the rows
 * copied column by column, the old one dropped, the new one renamed, its indexes made. The rowids stay as they were
 * (imported_items.row_id held a weigh-in's until a later migration; the food_barcodes' rowids give the migration after
 * the baseline their order). The file's tables were checked against the baseline's before
 * (differences), so they have all the columns. What the new tables add (NOT NULL keys, CHECKs, foreign keys an older
 * version didn't make) is checked on the rows first: a file with rows that break it is refused, naming the table, the
 * constraint and how many rows.
 */
async function rebuildTables(db: DatabaseSync, statements: string[]) {
  const creates = new Map<string, string>()
  const indexes = new Map<string, string[]>()
  for (const statement of statements) {
    const table = /^create table `([^`]+)` /.exec(statement)?.[1]
    if (table) creates.set(table, statement)
    else {
      const indexed = /^create (?:unique )?index `[^`]+` on `([^`]+)`/.exec(statement)?.[1]
      if (!indexed) throw new Error(`The baseline has a statement adoption doesn't know: ${statement.slice(0, 80)}`)
      indexes.set(indexed, [...(indexes.get(indexed) ?? []), statement])
    }
  }

  // First all new tables, and what their rows would break.
  const newName = (table: string) => `${table}__adopted`
  const broken: string[] = []
  for (const [table, create] of creates) {
    db.exec(create.replace(`create table \`${table}\` `, `create table \`${newName(table)}\` `))
    broken.push(...brokenRows(db, table, newName(table)))
  }
  if (broken.length) throw new Error(`Rows of the database break what the app's tables require, so it was left as it was: ${broken.join('; ')}`)

  // Then the rows, and the new tables in place of the old.
  for (const [table] of creates) {
    const columns = db.prepare('SELECT name, type, pk FROM pragma_table_info(?)').all(newName(table)) as { name: string; type: string; pk: number }[]
    const keys = columns.filter((column) => column.pk > 0)
    // A single INTEGER PRIMARY KEY is the rowid itself; any other table keeps its rowids by copying them.
    const isRowid = keys.length === 1 && keys[0].type.toLowerCase() === 'integer'
    const names = [...(isRowid ? [] : ['rowid']), ...columns.map((column) => quoted(column.name))].join(', ')
    db.exec(`INSERT INTO ${quoted(newName(table))} (${names}) SELECT ${names} FROM ${quoted(table)}`)
    db.exec(`DROP TABLE ${quoted(table)}`)
    db.exec(`ALTER TABLE ${quoted(newName(table))} RENAME TO ${quoted(table)}`)
    for (const index of indexes.get(table) ?? []) db.exec(index)
  }
  const unmatched = db.prepare('PRAGMA foreign_key_check').all()
  if (unmatched.length) throw new Error(`After the rebuild, ${unmatched.length} rows point to rows that aren't there.`)
}

/** How the rows of table break the NOT NULLs, CHECKs and foreign keys of rebuilt (its new table), each as a message. */
function brokenRows(db: DatabaseSync, table: string, rebuilt: string) {
  const broken: string[] = []
  const count = (where: string) => Number(db.prepare(`SELECT count(*) AS n FROM ${quoted(table)} WHERE ${where}`).get()!.n)
  const report = (n: number, constraint: string) => {
    if (n > 0) broken.push(`${table}: ${n} ${n === 1 ? 'row breaks' : 'rows break'} ${constraint}`)
  }
  for (const column of db.prepare('SELECT name FROM pragma_table_info(?) WHERE "notnull" = 1').all(rebuilt) as { name: string }[])
    report(count(`${quoted(column.name)} IS NULL`), `${column.name} NOT NULL`)
  // A CHECK that comes out NULL is met (as SQLite has it).
  const sql = String(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(rebuilt)!.sql)
  for (const check of checksIn(sql)) report(count(`NOT (${check.expression})`), `${check.name ?? 'a CHECK'} (${check.expression})`)
  // A foreign key is met when one of its columns is NULL, or the row it points to is there.
  const rows = db.prepare('SELECT * FROM pragma_foreign_key_list(?)').all(rebuilt) as ForeignKeyRow[]
  for (const id of new Set(rows.map((row) => row.id))) {
    const parts = rows.filter((row) => row.id === id).sort((a, b) => a.seq - b.seq)
    const parent = parts[0].table
    const filled = parts.map((part) => `t.${quoted(part.from)} IS NOT NULL`).join(' AND ')
    const match = parts.map((part) => `p.${quoted(part.to!)} = t.${quoted(part.from)}`).join(' AND ')
    const n = Number(
      db.prepare(`SELECT count(*) AS n FROM ${quoted(table)} t WHERE ${filled} AND NOT EXISTS (SELECT 1 FROM ${quoted(parent)} p WHERE ${match})`).get()!.n,
    )
    report(n, `the foreign key (${parts.map((part) => part.from).join(', ')}) → ${parent} (${parts.map((part) => part.to).join(', ')})`)
  }
  return broken
}

type ColumnRow = { name: string; type: string; notnull: number; dflt_value: string | null; pk: number }
type IndexRow = { name: string; unique: number; origin: string }
type ForeignKeyRow = { id: number; seq: number; table: string; from: string; to: string | null; on_update: string; on_delete: string }

/**
 * How the file's table differs from the baseline's (table, as MikroORM reads it from a database the baseline made),
 * each as "table.what: found, expected wanted".
 * - problems, which refuse the file: the columns (type, NOT NULL, default; one too many or missing), the primary key
 *   (columns in order) and the unique indexes (their columns). The ORM's inserts and upserts rely on them
 *   (ON CONFLICT needs the unique index), so they must be as the baseline makes them.
 * - notes, which don't: the other indexes, the foreign keys (columns, the table and columns they point to, ON DELETE,
 *   ON UPDATE) and the CHECKs (their conditions, as text without the extra spaces). CREATE TABLE IF NOT EXISTS never
 *   changed a table made by an older version, so a file from then lacks what was added to them later (exercises
 *   without CHECK (name <> ''), set_logs without its foreign key, …). The rebuild adds them (if the rows meet them:
 *   rebuildTables), and says so.
 * A table that isn't the baseline's is left alone. Not compared: the order of the columns (a column added later comes
 * last), and the names of constraints and indexes (an old file's UNIQUE is SQLite's autoindex, its CHECKs have no
 * names).
 */
function differences(db: DatabaseSync, table: DatabaseTable) {
  const name = table.name
  const problems: string[] = []
  const notes: string[] = []
  if (!tablesIn(db).has(name)) return { problems: [`${name}: missing`], notes }
  const differ = (what: string, found: string, wanted: string, into = problems) => {
    if (found !== wanted) into.push(`${name}${what}: ${found || 'none'}, expected ${wanted || 'none'}`)
  }

  const columns = db.prepare('SELECT * FROM pragma_table_info(?)').all(name) as ColumnRow[]
  const primary = columns.filter((column) => column.pk > 0).sort((a, b) => a.pk - b.pk)
  // A primary key that isn't INTEGER may hold NULL in SQLite unless it says NOT NULL, which the old tables don't (the
  // baseline does). Never used: every key is checked before it is stored. So a primary key counts as NOT NULL.
  const describe = (type: string, notNull: boolean, value: string | null | undefined) =>
    `${type.toLowerCase()}${notNull ? ' not null' : ' null'}${value == null || value === 'null' ? '' : ` default ${value}`}`
  const found = new Map(columns.map((column) => [column.name, describe(column.type, !!column.notnull || column.pk > 0, column.dflt_value)]))
  const wanted = new Map(table.getColumns().map((column) => [column.name, describe(column.type, !column.nullable, column.default)]))
  for (const column of new Set([...found.keys(), ...wanted.keys()])) differ(`.${column}`, found.get(column) ?? 'missing', wanted.get(column) ?? 'missing')
  differ(' primary key', primary.map((column) => column.name).join(', '), table.getPrimaryKey()?.columnNames.join(', ') ?? '')

  // Indexes, unique or not: by their columns. The primary key's own (origin 'pk') is the primary key above.
  const indexes = (db.prepare('SELECT * FROM pragma_index_list(?)').all(name) as IndexRow[])
    .filter((index) => index.origin !== 'pk')
    .map((index) => {
      const names = db
        .prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno')
        .all(index.name)
        .map((row) => String(row.name))
      return { unique: !!index.unique, text: `(${names.join(', ')})` }
    })
  const targetIndexes = table
    .getIndexes()
    .filter((index) => !index.primary)
    .map((index) => ({ unique: index.unique, text: `(${index.columnNames.join(', ')})` }))
  const list = (all: { unique: boolean; text: string }[], unique: boolean) =>
    all
      .filter((index) => index.unique === unique)
      .map((index) => index.text)
      .sort()
      .join(', ')
  differ(' unique indexes', list(indexes, true), list(targetIndexes, true))
  differ(' other indexes', list(indexes, false), list(targetIndexes, false), notes)

  // Foreign keys. REFERENCES exercises without columns points to that table's primary key.
  const keyOf = (referenced: string) =>
    (db.prepare('SELECT name, pk FROM pragma_table_info(?) WHERE pk > 0 ORDER BY pk').all(referenced) as { name: string }[]).map((row) => row.name)
  const rows = db.prepare('SELECT * FROM pragma_foreign_key_list(?)').all(name) as ForeignKeyRow[]
  const keys = [...new Set(rows.map((row) => row.id))].map((id) => {
    const parts = rows.filter((row) => row.id === id).sort((a, b) => a.seq - b.seq)
    const to = parts[0].to === null ? keyOf(parts[0].table) : parts.map((part) => part.to)
    const rule = (text: string) => text.toLowerCase()
    return `(${parts.map((part) => part.from).join(', ')}) → ${parts[0].table} (${to.join(', ')}) on delete ${rule(parts[0].on_delete)} on update ${rule(parts[0].on_update)}`
  })
  const targetKeys = Object.values(table.getForeignKeys()).map(
    (key) =>
      `(${key.columnNames.join(', ')}) → ${key.referencedTableName} (${key.referencedColumnNames.join(', ')}) on delete ${key.deleteRule ?? 'no action'} on update ${key.updateRule ?? 'no action'}`,
  )
  differ(' foreign keys', keys.sort().join('; '), targetKeys.sort().join('; '), notes)

  // CHECKs: the conditions in the CREATE TABLE (a column's or the table's, named or not), against the baseline's.
  const sql = String(db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(name)!.sql)
  const targetChecks = table.getChecks().map((check) => String(check.expression))
  differ(
    ' checks',
    checksIn(sql)
      .map((check) => spaced(check.expression))
      .sort()
      .join(' | '),
    targetChecks.map(spaced).sort().join(' | '),
    notes,
  )
  return { problems, notes }
}

const spaced = (text: string) => text.replace(/\s+/g, ' ').trim()
