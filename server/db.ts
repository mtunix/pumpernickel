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
import { getSetting, setSetting, settingsSchema } from './settings.ts'
import { markSetupDoneIfUsed } from './setup.ts'
import { supplementSchema } from './supplements.ts'
import { inTransaction } from './transaction.ts'
import { logSchema } from './training/log.ts'
import { ensurePlan, planSchema } from './training/plan.ts'
import { recordSchema } from './training/records.ts'
import { settingSchema } from './training/setting.ts'
import { waistSchema } from './waist.ts'
import { weightSchema } from './weight.ts'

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

export function openDatabase(path: string) {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON') // outside the transaction: inside one it does nothing
  // All or nothing: a crash half-way would otherwise leave added columns without their one-time defaults.
  try {
    inTransaction(db, () => {
      for (const moduleSchema of [planSchema, logSchema, bodySchema, weightSchema, activitySchema, foodSchema, mealSchema, diarySchema, recipeSchema, comboSchema, importSchema]) db.exec(moduleSchema)
      for (const moduleSchema of [idempotencySchema, waistSchema, reminderSchema, supplementSchema, recordSchema, settingSchema, settingsSchema]) db.exec(moduleSchema)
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
      ensurePlan(db)
      // Once (setup_checked): a database in use before the wizard existed skips it. A marker of its own, not "the
      // table is new": other settings (e.g. the food country) may have created app_settings before this ran.
      if (getSetting(db, 'setup_checked') === undefined) {
        markSetupDoneIfUsed(db)
        setSetting(db, 'setup_checked', true)
      }
    })
  } catch (error) {
    db.close()
    throw error
  }
  return db
}
