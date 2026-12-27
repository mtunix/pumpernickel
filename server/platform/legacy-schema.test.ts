// SQLite files from before the ORM: adopted once (legacy-schema.ts), all or nothing; a file that isn't the app's is
// refused and left as it was.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import request from 'supertest'
import { openDatabase } from '../db.ts'
import { ontFixtureZip } from '../import-ont/fixture-zip.ts'
import { tablesIn } from './legacy-schema.ts'
import type { Migrator } from '@mikro-orm/migrations'
import { entities } from '../entities.ts'
import { sqliteConnection, sqliteOrm } from './orm.ts'
import { signInEntities } from '../auth/entities.ts'
import { appWithoutLogin, legacyDatabase } from '../testing/test-databases.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pumpernickel-adopt-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

/** Every row of every table with its rowid, as node:sqlite reads them (food_barcodes without the new barcode_key and position). */
function rowsOf(db: DatabaseSync) {
  return Object.fromEntries(
    [...tablesIn(db)]
      .filter((table) => table !== 'mikro_orm_migrations')
      .sort()
      .map((table) => {
        const owned = db.prepare("SELECT 1 FROM pragma_table_info(?) WHERE name = 'user_id'").get(table)
        const columns = table === 'food_barcodes' ? `barcode, food_id${owned ? ', user_id' : ''}` : '*'
        return [table, db.prepare(`SELECT rowid AS row_id_, ${columns} FROM ${table} ORDER BY rowid`).all()]
      }),
  )
}

/**
 * The tables and indexes as SQLite keeps them, their SQL without the spaces and the quotes around names: a table made
 * again and renamed (the rebuild) is kept as CREATE TABLE "name" where the migration wrote `name`.
 */
function schemaOf(db: DatabaseSync) {
  return db
    .prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE type IN ('table', 'index') ORDER BY type, name")
    .all()
    .map((row) => ({ ...row, sql: row.sql === null ? null : String(row.sql).replace(/[`"]/g, '').replace(/\s+/g, ' ') }))
}

/** openDatabase(path) as main.ts opens it, and the ORM's own connection, to look into the file with node:sqlite. */
async function opened(path: string, log?: (message: string) => void) {
  const orm = await openDatabase(path, log)
  return { orm, db: await sqliteConnection(orm) }
}

/** The schema of a file made by the migrations, to compare adopted ones with. */
async function freshSchema() {
  const fresh = await opened(join(dir, 'fresh.db'))
  try {
    return schemaOf(fresh.db)
  } finally {
    await fresh.orm.close()
  }
}

const migrationsOf = (db: DatabaseSync) =>
  db
    .prepare('SELECT name FROM mikro_orm_migrations')
    .all()
    .map((row) => String(row.name))

/** The migrations after the baseline, by the end of their names, in their order. */
const afterBaseline = [
  'barcode_position',
  'imported_weight_key',
  'users',
  'settings',
  'owners',
  'auth',
  'people',
  'identities',
  'passkeys',
  'switch_pin',
  'switched_in',
  'planned_minutes',
  'supplement_slots',
  'supplement_schedules',
  'supplement_slot_reminders',
  'sessions_way_in',
  'known_devices',
  'api_tokens',
  'bands',
  'band_sets',
  'holidays',
  'assisted',
  'weighted_bands',
  'library_id',
  'rest_seconds',
  'gyms',
  'secondary_groups',
  'climbs',
  'equipment',
  'swaps',
  'alcohol',
]
/** The log lines of the migrations after the baseline, for a file at path. */
const appliedAfterBaseline = (path: string) =>
  afterBaseline.map((name) => expect.stringMatching(new RegExp(`^${path}: applied migration Migration\\d+_${name}$`)))

// One row (two for the barcodes) in each of the 34 tables, the way v0.1.0 wrote them.
const everyTable = `
  INSERT INTO muscle_groups (name) VALUES ('Back');
  INSERT INTO exercises (name, measure, activity_code, minutes_per_set, track, easier, counts_reps, bodyweight, own_effort, timer, setting)
    VALUES ('Pull-ups', 'reps', '02054', 3, 'weighted', 'Band', 1, 1, 0, '{"seconds":7}', '{"name":"Hold"}');
  INSERT INTO exercise_groups VALUES (1, 1);
  INSERT INTO plans (starts_on, note) VALUES ('2026-01-05', 'first');
  INSERT INTO plan_entries (plan_id, weekday, position, exercise_id, sets, reps, notes, optional) VALUES (1, 1, 1, 1, '4', '5–8', '', 0);
  INSERT INTO set_logs VALUES ('2026-01-05', 1, 2);
  INSERT INTO set_details VALUES ('2026-01-05', 1, 1, 6, 10, 2, NULL);
  INSERT INTO skipped_exercises VALUES ('2026-01-06', 1);
  INSERT INTO day_notes VALUES ('2026-01-05', 'Strong');
  INSERT INTO day_efforts VALUES ('2026-01-05', 0, 7);
  INSERT INTO milestones (date, exercise_id, reps, weight_kg, note, level_up) VALUES ('2026-01-05', 1, 6, 10, '', 1);
  INSERT INTO setting_changes VALUES (1, '2026-01-05', 2.5);
  INSERT INTO profile (valid_from, sex, birth_date, height_cm, pal, goal, goal_mode, rate_pct, fixed_kcal, macro_mode, protein_per_kg,
    fat_per_kg, protein_pct, carbs_pct, fat_pct, activity_share, fibre_min_g, salt_max_g, sugar_max_pct, saturated_fat_max_pct, tdee_mode,
    adaptive_base_kcal, goal_weight_kg, adaptive_activity_kcal)
    VALUES ('2026-01-01', 'female', '1990-01-01', 170, 1.4, 'cut', 'rate', 0.5, 0, 'perKg', 2, 0.8, 30, 40, 30, 0.5, 30, 6, 10, 10,
    'adaptive', 2100.5, 60, 150);
  INSERT INTO weights VALUES ('2026-01-04', 70.6), ('2026-01-03', 70.9), ('2026-01-05', 70.3);
  DELETE FROM weights WHERE date = '2026-01-03'; -- rowids 1 and 3, the one imported is 3
  INSERT INTO waist VALUES ('2026-01-05', 80.5, 34);
  INSERT INTO activities (date, code, minutes, kcal, note) VALUES ('2026-01-05', '15537', 90, 420.5, 'gym');
  INSERT INTO training_minutes VALUES ('2026-01-05', '02054', 6);
  INSERT INTO foods (kind, ref_id, name, brand, unit, kcal, protein, carbs, sugar, fat, saturated_fat, fibre, salt, favourite, archived,
    created_at, updated_at, recipe_weight, recipe_portions)
    VALUES ('copy', 'off:4000417025005', 'Oats', 'Brand', 'g', 372, 13.5, 58.7, 0.7, 7, 1.3, 10, 0.01, 1, 0, '2026-01-01T08:00:00.000Z',
    '2026-01-01T08:00:00.000Z', NULL, NULL),
    ('recipe', NULL, 'Porridge', NULL, 'g', 120, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, '2026-01-02T08:00:00.000Z',
    '2026-01-02T08:00:00.000Z', 500, 2);
  INSERT INTO food_barcodes VALUES ('04000417025005', 1), ('20283360', 1);
  INSERT INTO food_portions (food_id, name, amount, position) VALUES (1, 'Cup', 80, 0);
  INSERT INTO meal_names VALUES ('snacks', 'Treats');
  INSERT INTO combos (name, favourite, archived, created_at, updated_at) VALUES ('Breakfast', 1, 0, '2026-01-03T08:00:00.000Z', '2026-01-03T08:00:00.000Z');
  INSERT INTO combo_items (combo_id, food_id, amount, portion_name, portion_count, position) VALUES (1, 1, 80, 'Cup', 1, 0);
  INSERT INTO diary_entries (date, meal, food_id, name, brand, amount, unit, portion_name, portion_count, kcal, protein, carbs, sugar, fat,
    saturated_fat, fibre, salt, created_at, sort, combo_id)
    VALUES ('2026-01-05', 'breakfast', 1, 'Oats', 'Brand', 80, 'g', 'Cup', 1, 297.6, 10.8, 47, 0.6, 5.6, 1, 8, 0, '2026-01-05T08:00:00.000Z', 1, 1);
  INSERT INTO day_status VALUES ('2026-01-05', 1);
  INSERT INTO recipe_ingredients (recipe_id, food_id, amount, portion_name, portion_count, position) VALUES (2, 1, 100, NULL, NULL, 0);
  INSERT INTO imported_items VALUES ('ont', 'weight', '2026-01-05', 3, '2026-01-06T08:00:00.000Z');
  INSERT INTO idempotency_keys VALUES ('key-1', 'PUT', '/api/weights/2026-01-05', 200, '{"date":"2026-01-05"}', '2026-01-05T08:00:00.000Z');
  INSERT INTO reminder_settings (id, enabled, server_url, topic, weigh_in_by, logged_by) VALUES (1, 1, NULL, 'training', '09:00', NULL);
  INSERT INTO reminders_sent VALUES ('2026-01-05', 'weighIn', '2026-01-05T09:00:00.000Z');
  INSERT INTO supplements (name, dose, unit, water_kg, archived, position, step, remind_at) VALUES ('Creatine', 5, 'g', 1.5, 0, 0, 1, '08:00');
  INSERT INTO supplement_intake VALUES (1, '2026-01-05', 5);
  INSERT INTO supplement_reminders_sent VALUES ('2026-01-05', 1, '2026-01-05T08:00:00.000Z');
  INSERT INTO app_settings VALUES ('setup_checked', 'true'), ('units', '"metric"'), ('food_country', '"AT"'), ('language', '"en-US"');
`

test('a file from v0.1.0 with rows in every table: adopted once, made as the migrations make it, every row and rowid kept, the barcodes keyed', async () => {
  const path = join(dir, 'training.db')
  const old = legacyDatabase(path)
  old.exec(everyTable)
  const before = rowsOf(old)
  old.close()
  // Really every table (but users, the settings in app_settings then, and the sign-in tables; the supplement reminders
  // sent then are now two tables, the reminder times per time of day and the ones sent; the bands, the exercises
  // kept apart on holidays and the gyms with their colours and the boulders climbed came later).
  expect(Object.keys(before)).toHaveLength(entities.length - 8 - signInEntities.length)
  for (const [table, rows] of Object.entries(before)) expect(rows, table).not.toHaveLength(0)

  const log: string[] = []
  const { orm, db } = await opened(path, (message) => log.push(message))
  expect(log).toEqual([
    `${path}: adopted the tables made before the migrations: made again as the baseline makes them, rows kept`,
    ...appliedAfterBaseline(path),
  ])
  // Every row kept, but the imported weigh-in's rowid: its key, the date, says which it is.
  const importedWeight = { ...before.imported_items[0], row_id: null }
  const { users, user_settings, instance_settings, devices, sessions, invites, identities, passkeys, known_devices, api_tokens, ...after } = rowsOf(db)
  const {
    app_settings,
    supplement_reminders_sent: [sent],
    ...kept
  } = before
  expect(users).toEqual([expect.objectContaining({ username: 'admin', role: 'admin' })]) // the first user, new
  expect([devices, sessions, invites, identities, passkeys, known_devices, api_tokens]).toEqual([[], [], [], [], [], [], []]) // nobody signed in yet
  // Every row of every table, with its rowid and its columns as they were, and now the first user's.
  const first = users[0].id
  expect(Object.keys(after).sort()).toEqual(
    [...Object.keys(kept), 'supplement_slot_reminders', 'supplement_slot_reminders_sent', 'bands', 'kept_apart', 'gyms', 'gym_colours', 'climbs'].sort(),
  )
  const owners = Object.entries(after).flatMap(([table, rows]) => rows.map((row) => [table, row.user_id]))
  expect(owners.filter(([, owner]) => owner !== first)).toEqual([])
  const withoutOwner = Object.fromEntries(Object.entries(after).map(([table, rows]) => [table, rows.map(({ user_id, ...row }) => row)]))
  // A plan entry's minutes came later (planned_minutes), a supplement's time of day and how often too
  // (supplement_slots, supplement_schedules): none, any time and every day on the rows from before. Its reminder at
  // 08:00 became its time's (any time), the reminder sent that day the time's (supplement_slot_reminders). A set's
  // bands came later too (band_sets): none. So did holidays: every plan from before is a usual one, without an end; and
  // assisted exercises, and those of the library: none is; and an exercise's rest: none has one. Nor is a muscle group
  // a secondary one of an exercise, and what an exercise needs is not said; nor what was done instead of a skipped one, or a food's alcohol.
  const planEntries = kept.plan_entries.map((row) => ({ ...row, minutes: null }))
  const supplements = kept.supplements.map(({ remind_at, ...row }) => ({ ...row, slot: 'any', schedule: 'daily', weekdays: null }))
  expect(sent).toMatchObject({ date: '2026-01-05', supplement_id: 1, sent_at: '2026-01-05T08:00:00.000Z' })
  expect(withoutOwner).toEqual({
    ...kept,
    imported_items: [importedWeight],
    plans: kept.plans.map((row) => ({ ...row, kind: 'usual', ends_on: null, equipment: null })),
    exercises: kept.exercises.map((row) => ({ ...row, assisted: 0, library_id: null, rest_seconds: null, equipment: null })),
    exercise_groups: kept.exercise_groups.map((row) => ({ ...row, secondary: 0 })),
    plan_entries: planEntries,
    set_details: kept.set_details.map((row) => ({ ...row, bands: null })),
    foods: kept.foods.map((row) => ({ ...row, alcohol: null })),
    skipped_exercises: kept.skipped_exercises.map((row) => ({ ...row, instead_id: null })),
    supplements,
    supplement_slot_reminders: [{ row_id_: 1, slot: 'any', remind_by: '08:00' }],
    supplement_slot_reminders_sent: [{ row_id_: 1, date: '2026-01-05', slot: 'any', sent_at: '2026-01-05T08:00:00.000Z' }],
    bands: [], // (new since)
    kept_apart: [],
    gyms: [],
    gym_colours: [],
    climbs: [],
  })
  // The settings split: the instance's, and the rest the first user's, each in the order they were stored.
  expect(app_settings.map((row) => row.key)).toEqual(['setup_checked', 'units', 'food_country', 'language'])
  expect(instance_settings).toEqual([
    { row_id_: 1, key: 'setup_checked', value: 'true' },
    { row_id_: 2, key: 'food_country', value: '"AT"' },
    { row_id_: 3, key: 'device_data_owner', value: JSON.stringify(first) }, // (db.ts: at the first start)
  ])
  expect(user_settings).toEqual([
    { row_id_: 1, user_id: users[0].id, key: 'units', value: '"metric"' },
    { row_id_: 2, user_id: users[0].id, key: 'language', value: '"en-US"' },
  ])
  expect(migrationsOf(db)).toEqual(['baseline', ...afterBaseline].map((name) => expect.stringMatching(new RegExp(`^Migration\\d+_${name}$`))))
  expect(schemaOf(db)).toEqual(await freshSchema())
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(db.prepare('PRAGMA integrity_check').get()).toEqual({ integrity_check: 'ok' })
  expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })
  expect(db.prepare('SELECT barcode, barcode_key FROM food_barcodes ORDER BY barcode').all()).toEqual([
    { barcode: '04000417025005', barcode_key: '4000417025005' },
    { barcode: '20283360', barcode_key: '20283360' },
  ])
  // The old index on ltrim(barcode, '0') is gone; the unique one on barcode_key does its job.
  expect(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'food_barcodes' AND sql IS NOT NULL ORDER BY name").all()).toEqual([
    { name: 'food_barcodes_barcode_key_unique' },
    { name: 'food_barcodes_food' },
  ])
  const app = appWithoutLogin(orm)
  await request(app)
    .get('/api/foods/barcode/4000417025005')
    .expect(200)
    .expect((res) => expect(res.body.name).toBe('Oats'))
  const food = { name: 'Other', unit: 'g', nutrients: { kcal: 100 }, barcodes: ['4000417025005'] }
  await request(app).post('/api/your-foods').send(food).expect(400, { error: 'Barcode 4000417025005 already belongs to Oats.' })
  await request(app)
    .post('/api/your-foods')
    .send({ ...food, barcodes: ['0020283361'] })
    .expect(201)
  expect(db.prepare("SELECT barcode_key FROM food_barcodes WHERE barcode = '0020283361'").get()).toEqual({ barcode_key: '20283361' })
  const written = rowsOf(db)
  await orm.close()

  // Opened again: nothing left to do.
  const again = await opened(path, (message) => log.push(message))
  expect(log).toHaveLength(1 + afterBaseline.length)
  expect(migrationsOf(again.db)).toHaveLength(1 + afterBaseline.length)
  expect(rowsOf(again.db)).toEqual(written)
  await again.orm.close()
})

test("a food's barcodes keep the order they were entered in (their rowids' before the column for it), in an old file and in one at the baseline", async () => {
  const oldPath = join(dir, 'old.db')
  const old = legacyDatabase(oldPath)
  const baselinePath = join(dir, 'baseline.db')
  const baselineOrm = sqliteOrm(baselinePath)
  const migrator = baselineOrm.migrator as Migrator
  await migrator.up({ to: (await migrator.getPending())[0].name }) // a file the ORM made before the barcodes' positions
  await baselineOrm.close()
  const baseline = new DatabaseSync(baselinePath)
  for (const db of [old, baseline]) {
    const keyed = db === baseline
    db.exec(
      `INSERT INTO foods (kind, name, unit, kcal, created_at, updated_at) VALUES ('own', 'Oats', 'g', 370, 't', 't'), ('own', 'Milk', 'ml', 47, 't', 't')`,
    )
    // Two foods' barcodes interleaved, neither in the order of their digits.
    for (const [code, food] of [
      ['5000', 1],
      ['7000', 2],
      ['0012345678905', 1],
      ['3000', 1],
      ['6000', 2],
    ] as const)
      db.prepare(`INSERT INTO food_barcodes (barcode, food_id${keyed ? ', barcode_key' : ''}) VALUES (?, ?${keyed ? ', ?' : ''})`).run(
        code,
        food,
        ...(keyed ? [code.replace(/^0+/, '')] : []),
      )
    db.close()
  }
  for (const path of [oldPath, baselinePath]) {
    const { orm, db } = await opened(path)
    expect(db.prepare('SELECT food_id, barcode, position FROM food_barcodes ORDER BY rowid').all(), path).toEqual([
      { food_id: 1, barcode: '5000', position: 0 },
      { food_id: 2, barcode: '7000', position: 0 },
      { food_id: 1, barcode: '0012345678905', position: 1 },
      { food_id: 1, barcode: '3000', position: 2 },
      { food_id: 2, barcode: '6000', position: 1 },
    ])
    const app = appWithoutLogin(orm)
    expect((await request(app).get('/api/your-foods/1').expect(200)).body.barcodes, path).toEqual(['5000', '0012345678905', '3000'])
    expect((await request(app).get('/api/your-foods/2').expect(200)).body.barcodes, path).toEqual(['7000', '6000'])
    await orm.close()
  }
})

test("an ONT import's weigh-ins, remembered by their rowid before: by their date now, in an old file and in one the ORM made before", async () => {
  const oldPath = join(dir, 'old.db')
  const old = legacyDatabase(oldPath)
  const ormPath = join(dir, 'orm.db')
  const madeOrm = sqliteOrm(ormPath)
  const migrator = madeOrm.migrator as Migrator
  await migrator.up({ to: (await migrator.getPending())[1].name }) // the baseline and the barcodes' positions
  await madeOrm.close()
  const made = new DatabaseSync(ormPath)
  for (const db of [old, made]) {
    // As the import wrote them: the weigh-ins (not in the order of their dates; one corrected by hand since), and per
    // weigh-in its rowid; an entry with its id.
    db.exec(`
      INSERT INTO weights VALUES ('2026-10-07', 82.6), ('2026-10-05', 82.4), ('2026-10-06', 81);
      INSERT INTO imported_items VALUES ('ont', 'food', 'gone', 3, ''), ('ont', 'intake', 'some-intake', 7, '2026-10-08T08:00:00.000Z');
      DELETE FROM imported_items WHERE key = 'gone'; -- a gap in the rowids, which stay
      INSERT INTO imported_items SELECT 'ont', 'weight', date, rowid, '2026-10-08T08:00:00.000Z' FROM weights ORDER BY date;
    `)
    db.close()
  }
  for (const path of [oldPath, ormPath]) {
    const { orm, db } = await opened(path)
    expect(db.prepare('SELECT rowid, kind, key, row_id FROM imported_items ORDER BY rowid').all(), path).toEqual([
      { rowid: 2, kind: 'intake', key: 'some-intake', row_id: 7 },
      { rowid: 3, kind: 'weight', key: '2026-10-05', row_id: null },
      { rowid: 4, kind: 'weight', key: '2026-10-06', row_id: null },
      { rowid: 5, kind: 'weight', key: '2026-10-07', row_id: null },
    ])
    // Importing the export again: the weigh-ins count as imported, so the one corrected by hand stays, also with replace.
    const app = appWithoutLogin(orm)
    const upload = (query: string) =>
      request(app).post(`/api/import/ont${query}`).set('Content-Type', 'application/zip').set('X-Pumpernickel', '1').send(ontFixtureZip())
    expect((await upload('?dryRun=1').expect(200)).body.weights, path).toMatchObject({ new: 0, alreadyImported: 3, conflictDates: [] })
    expect((await upload('?weights=replace').expect(200)).body.weights, path).toBe(0)
    expect((await request(app).get('/api/weights?from=2026-10-05&to=2026-10-07')).body.weighIns, path).toEqual([
      { date: '2026-10-05', kg: 82.4 },
      { date: '2026-10-06', kg: 81 },
      { date: '2026-10-07', kg: 82.6 },
    ])
    await orm.close()
  }
})

test('a file made by an older version (tables of an older shape, built by hand): adopted, what they lacked added and said', async () => {
  const path = join(dir, 'training.db')
  const old = new DatabaseSync(path)
  // As the first versions made them: no CHECKs, set_logs without its foreign key, plan_entries without plan or position.
  old.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE set_logs (date TEXT NOT NULL, exercise_id INTEGER NOT NULL, sets_done INTEGER NOT NULL, PRIMARY KEY (date, exercise_id));
    CREATE TABLE plan_entries (id INTEGER PRIMARY KEY, weekday INTEGER NOT NULL, exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
      sets TEXT NOT NULL, reps TEXT NOT NULL, notes TEXT NOT NULL, optional INTEGER NOT NULL);
    INSERT INTO exercises (name) VALUES ('Dips'), ('Squat');
    INSERT INTO set_logs VALUES ('2026-01-05', 2, 3);
    INSERT INTO plan_entries (weekday, exercise_id, sets, reps, notes, optional) VALUES (1, 2, '4', '', '', 0), (1, 1, '3', '', '', 1);
  `)
  old.close()

  const log: string[] = []
  const { orm, db } = await opened(path, (message) => log.push(message))
  expect(log[0]).toBe(`${path}: adopted the tables made before the migrations: made again as the baseline makes them, rows kept`)
  expect(log[1]).toBe(
    `${path}: added what tables of an older version lacked: ` +
      "exercises checks: easier <> '' | measure IN ('reps', 'seconds') | minutes_per_set >= 0 | track IN ('sets', 'amount', 'weighted'), " +
      "expected easier <> '' | measure IN ('reps', 'seconds') | minutes_per_set >= 0 | name <> '' | track IN ('sets', 'amount', 'weighted'); " +
      'plan_entries checks: none, expected weekday BETWEEN 1 AND 7; ' +
      'set_logs foreign keys: none, expected (exercise_id) → exercises (id) on delete cascade on update no action',
  )
  expect(log.slice(2)).toEqual(appliedAfterBaseline(path))
  expect(migrationsOf(db)).toHaveLength(1 + afterBaseline.length)
  // The rows, with the columns added since and their one-time defaults (Dips push the body plus kg).
  expect(db.prepare('SELECT id, name, bodyweight, track FROM exercises').all()).toEqual([
    { id: 1, name: 'Dips', bodyweight: 1, track: 'sets' },
    { id: 2, name: 'Squat', bodyweight: 0, track: 'sets' },
  ])
  expect(db.prepare('SELECT date, exercise_id, sets_done FROM set_logs').all()).toEqual([{ date: '2026-01-05', exercise_id: 2, sets_done: 3 }])
  expect(db.prepare('SELECT id, plan_id, position FROM plan_entries').all()).toEqual([
    { id: 1, plan_id: 1, position: 1 },
    { id: 2, plan_id: 1, position: 2 },
  ])
  expect(schemaOf(db)).toEqual(await freshSchema())
  // What was added holds from now on: the CHECK, and the foreign key (with its cascade).
  expect(() => db.exec("UPDATE exercises SET name = '' WHERE id = 1")).toThrow('CHECK constraint failed: exercises_name_check')
  db.exec('DELETE FROM exercises WHERE id = 2')
  expect(db.prepare('SELECT count(*) AS n FROM set_logs').get()).toEqual({ n: 0 })
  await orm.close()
})

test('a file whose rows break what an older version lacked: refused, naming table, constraint and rows, and left as it was', async () => {
  const path = join(dir, 'training.db')
  const old = new DatabaseSync(path)
  old.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
    CREATE TABLE set_logs (date TEXT NOT NULL, exercise_id INTEGER NOT NULL, sets_done INTEGER NOT NULL, PRIMARY KEY (date, exercise_id));
    CREATE TABLE weights (date TEXT PRIMARY KEY, kg REAL NOT NULL);
    INSERT INTO exercises (name) VALUES ('Dips'), ('');
    INSERT INTO set_logs VALUES ('2026-01-05', 7, 3), ('2026-01-06', 7, 2), ('2026-01-06', 1, 2);
    INSERT INTO weights VALUES (NULL, 70), ('2026-01-05', 10);
  `)
  old.close()
  const bytes = readFileSync(path)

  await expect(openDatabase(path)).rejects.toThrow(
    "Rows of the database break what the app's tables require, so it was left as it was: " +
      "exercises: 1 row breaks exercises_name_check (name <> ''); " +
      'set_logs: 2 rows break the foreign key (exercise_id) → exercises (id); ' +
      'weights: 1 row breaks date NOT NULL; weights: 1 row breaks weights_kg_check (kg BETWEEN 20 AND 400)',
  )
  expect(readFileSync(path).equals(bytes)).toBe(true)
})

test('a fresh file: the baseline makes the tables, nothing is adopted', async () => {
  const log: string[] = []
  const path = join(dir, 'training.db')
  const { orm, db } = await opened(path, (message) => log.push(message))
  expect(log).toEqual([expect.stringMatching(new RegExp(`^${path}: applied migration Migration\\d+_baseline$`)), ...appliedAfterBaseline(path)])
  expect(tablesIn(db)).toEqual(new Set([...entities.map((entity) => entity.meta.tableName), 'mikro_orm_migrations']))
  await orm.close()
})

test("a file that isn't the app's: refused, and left exactly as it was", async () => {
  const path = join(dir, 'other.db')
  const other = new DatabaseSync(path)
  other.exec("CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT); INSERT INTO notes (text) VALUES ('mine')")
  other.close()
  const bytes = readFileSync(path)

  await expect(openDatabase(path)).rejects.toThrow(`${path} has tables, but none of Pumpernickel's: is it the right file? Nothing was changed.`)
  expect(readFileSync(path).equals(bytes)).toBe(true)
})

test('a file whose tables differ from what the app would have made: refused with what differs, all of it undone', async () => {
  const path = join(dir, 'training.db')
  const old = legacyDatabase(path)
  // A column the app never had, and one of another type.
  old.exec(`
    ALTER TABLE weights ADD COLUMN source TEXT NOT NULL DEFAULT 'scale';
    DROP TABLE waist; CREATE TABLE waist (date TEXT PRIMARY KEY, cm TEXT NOT NULL, neck_cm REAL);
  `)
  old.close()
  const bytes = readFileSync(path)

  await expect(openDatabase(path)).rejects.toThrow(
    "The database's tables don't match Pumpernickel's, so it was left as it was: waist.cm: text not null, expected real not null; weights.source: text not null default 'scale', expected missing",
  )
  expect(readFileSync(path).equals(bytes)).toBe(true) // no barcode_key, no migrations table: the transaction was undone
})

// What the columns added in the versions before the ORM got once, from the rows there were (legacy-schema.ts).

test('exercises with reps or kg noted before keep asking for them: their track from what was noted', async () => {
  const path = join(dir, 'training.db')
  const db = legacyDatabase(path)
  db.exec(`
    INSERT INTO exercises (name) VALUES ('Dips'), ('L-sit'), ('Bouldering');
    INSERT INTO set_logs VALUES ('2026-11-17', 1, 2), ('2026-11-17', 2, 1), ('2026-11-17', 3, 1);
    INSERT INTO set_details (date, exercise_id, set_number, reps, weight_kg)
    VALUES ('2026-11-17', 1, 1, 12, NULL), ('2026-11-17', 1, 2, NULL, 10), ('2026-11-17', 2, 1, 20, NULL);
    ALTER TABLE exercises DROP COLUMN track;
  `)
  db.close()
  const { orm, db: adopted } = await opened(path)
  expect(adopted.prepare('SELECT name, track FROM exercises ORDER BY id').all()).toEqual([
    { name: 'Dips', track: 'weighted' },
    { name: 'L-sit', track: 'amount' },
    { name: 'Bouldering', track: 'sets' },
  ])
  await orm.close()
})

/** A file whose exercises have no activity yet, as before the activity columns: the names and measures given. */
function beforeActivities(path: string, rows: string, more = '') {
  const old = new DatabaseSync(path)
  old.exec(`
    CREATE TABLE exercises (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
      measure TEXT NOT NULL DEFAULT 'reps', archived INTEGER NOT NULL DEFAULT 0);
    INSERT INTO exercises (name, measure) VALUES ${rows};
    ${more}
  `)
  old.close()
}

const activitiesIn = (db: DatabaseSync) => db.prepare('SELECT id, activity_code, minutes_per_set FROM exercises ORDER BY id').all()

test('existing exercises get an activity and minutes per set once, when the columns are added; opening again keeps what was changed since', async () => {
  const path = join(dir, 'training.db')
  beforeActivities(path, "('Push-ups', 'reps'), ('Bouldering', 'reps'), ('Light hangs', 'seconds'), ('Max hangs', 'seconds'), ('Hollow hold', 'seconds')")
  const first = await opened(path)
  expect(activitiesIn(first.db)).toEqual([
    { id: 1, activity_code: '02054', minutes_per_set: 3 },
    { id: 2, activity_code: '15537', minutes_per_set: 90 },
    { id: 3, activity_code: '02024', minutes_per_set: 10 },
    { id: 4, activity_code: '02022', minutes_per_set: 3.5 },
    { id: 5, activity_code: '02024', minutes_per_set: 2 },
  ])
  first.db.exec("UPDATE exercises SET activity_code = '02050', minutes_per_set = 4 WHERE id = 1")
  await first.orm.close()

  const again = await opened(path)
  expect(activitiesIn(again.db)[0]).toEqual({ id: 1, activity_code: '02050', minutes_per_set: 4 })
  await again.orm.close()
})

test('adding the activity columns fails half-way: nothing is left behind, so the next start adds them with their defaults', async () => {
  const path = join(dir, 'training.db')
  beforeActivities(path, "('Hollow hold', 'seconds')", "CREATE TRIGGER fail BEFORE UPDATE ON exercises BEGIN SELECT RAISE(ABORT, 'crash'); END;")
  await expect(openDatabase(path)).rejects.toThrow('crash') // after the columns were added, before the defaults
  const check = new DatabaseSync(path)
  expect(check.prepare("SELECT 1 FROM pragma_table_info('exercises') WHERE name = 'activity_code'").get()).toBeUndefined()
  check.exec('DROP TRIGGER fail')
  check.close()

  const { orm, db } = await opened(path)
  expect(activitiesIn(db)).toEqual([{ id: 1, activity_code: '02024', minutes_per_set: 2 }])
  await orm.close()
})
