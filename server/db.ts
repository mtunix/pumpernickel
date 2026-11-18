import { DatabaseSync } from 'node:sqlite'
import { activitySchema, setExerciseActivityDefaults } from './activities/activities.ts'
import { bodySchema } from './body.ts'
import { comboSchema } from './diary/combos.ts'
import { diarySchema } from './diary/diary.ts'
import { foodSchema } from './diary/foods.ts'
import { mealSchema } from './diary/meals.ts'
import { recipeSchema } from './diary/recipes.ts'
import { importSchema } from './import-ont/import.ts'
import { idempotencySchema } from './idempotency.ts'
import { reminderSchema } from './reminders.ts'
import { waistSchema } from './waist.ts'

const schema = `
  CREATE TABLE IF NOT EXISTS muscle_groups (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> '')
  );
  CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> ''),
    measure TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps', 'seconds')), -- what set_details.reps counts
    archived INTEGER NOT NULL DEFAULT 0 -- hidden from plan and pickers, history kept
  ); -- plus track (see addedColumns)
  CREATE TABLE IF NOT EXISTS exercise_groups (
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    group_id INTEGER NOT NULL REFERENCES muscle_groups ON DELETE CASCADE,
    PRIMARY KEY (exercise_id, group_id)
  );
  -- The plan repeats every week. sets and reps are free text such as "5–6" or "~10 min".
  CREATE TABLE IF NOT EXISTS plan_entries (
    id INTEGER PRIMARY KEY,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7), -- 1 = Monday
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    sets TEXT NOT NULL,
    reps TEXT NOT NULL,
    notes TEXT NOT NULL,
    optional INTEGER NOT NULL
  );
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
    PRIMARY KEY (date, exercise_id, set_number),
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
`

// Columns added after a table was first created: CREATE TABLE IF NOT EXISTS leaves existing tables as they are.
const addedColumns = [
  ['exercises', 'measure', "TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps', 'seconds'))"],
  ['exercises', 'archived', 'INTEGER NOT NULL DEFAULT 0'],
  ['exercises', 'activity_code', "TEXT DEFAULT '02054'"], // Compendium code its sets count as; NULL = not counted
  ['exercises', 'minutes_per_set', 'REAL NOT NULL DEFAULT 3 CHECK (minutes_per_set >= 0)'], // incl. rest
  // What Today asks for per done set: just the count, its reps (or seconds, see measure), or those and the kg.
  ['exercises', 'track', "TEXT NOT NULL DEFAULT 'sets' CHECK (track IN ('sets', 'amount', 'weighted'))"],
  ['foods', 'recipe_weight', 'REAL CHECK (recipe_weight > 0)'], // recipes: cooked weight in g; NULL = sum of the ingredients
  ['foods', 'recipe_portions', 'REAL CHECK (recipe_portions > 0)'], // recipes: number of portions; NULL = none
  ['profile', 'goal_weight_kg', 'REAL CHECK (goal_weight_kg BETWEEN 20 AND 400)'], // optional, for the forecast only
  ['diary_entries', 'combo_id', 'INTEGER REFERENCES combos ON DELETE SET NULL'], // logged as part of this combo
  ['waist', 'neck_cm', 'REAL CHECK (neck_cm BETWEEN 20 AND 80)'], // optional, for the Navy body fat estimate
]

/** Once, when exercises.track is added: exercises keep asking for what was already noted for their sets. */
function trackWhatWasLogged(db: DatabaseSync) {
  db.exec(`
    UPDATE exercises SET track = 'amount' WHERE id IN (SELECT exercise_id FROM set_details WHERE reps IS NOT NULL);
    UPDATE exercises SET track = 'weighted' WHERE id IN (SELECT exercise_id FROM set_details WHERE weight_kg IS NOT NULL);
  `)
}

export function openDatabase(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON') // outside the transaction: inside one it does nothing
  // All or nothing: a crash half-way would otherwise leave added columns without their one-time defaults.
  db.exec('BEGIN')
  try {
    db.exec(schema)
    for (const moduleSchema of [bodySchema, activitySchema, foodSchema, mealSchema, diarySchema, recipeSchema, comboSchema, importSchema]) db.exec(moduleSchema)
    for (const moduleSchema of [idempotencySchema, waistSchema, reminderSchema]) db.exec(moduleSchema)
    const added = []
    for (const [table, column, definition] of addedColumns) {
      const exists = db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column)
      if (exists) continue
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
      added.push(`${table}.${column}`)
    }
    if (added.includes('exercises.activity_code')) setExerciseActivityDefaults(db) // once, for the existing exercises
    if (added.includes('exercises.track')) trackWhatWasLogged(db)
    db.exec('CREATE INDEX IF NOT EXISTS diary_entries_combo ON diary_entries (combo_id)') // after combo_id was added
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    db.close()
    throw error
  }
  return db
}
