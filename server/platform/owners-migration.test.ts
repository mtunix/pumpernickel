// The migrations that brought people into the data (users, settings, owners), on a database the ORM made before them
// with a row in every table, on SQLite (a file, opened as main.ts opens it) and on Postgres (PGlite): every row kept
// as it was, now the first user's; the settings split. (A file from before the ORM: legacy-schema.test.ts; an empty
// database: every other test.)
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MikroORM } from '@mikro-orm/core'
import type { Migrator } from '@mikro-orm/migrations'
import { PgliteDriver } from '@mikro-orm/pglite'
import request from 'supertest'
import { startDatabase } from '../start.ts'
import { entities } from '../entities.ts'
import { baseOptions, migrate, sqliteOrm, type Orm } from './orm.ts'
import { signInEntities } from '../auth/entities.ts'
import { createApp } from '../app.ts'
import { appWithoutLogin, signedInCookie } from '../testing/test-databases.ts'

/** One row (two for weights, barcodes and settings) in every table, as the version before people wrote them. */
const everyTable = `
  INSERT INTO muscle_groups (name) VALUES ('Back');
  INSERT INTO exercises (name, measure, activity_code, minutes_per_set, track, easier, counts_reps, bodyweight, own_effort, timer, setting)
    VALUES ('Pull-ups', 'reps', '02054', 3, 'weighted', 'Band', 1, 1, 0, '{"seconds":7}', '{"name":"Hold"}');
  INSERT INTO exercise_groups (exercise_id, group_id) VALUES (1, 1);
  INSERT INTO plans (starts_on, note) VALUES ('2026-01-05', 'first');
  INSERT INTO plan_entries (plan_id, weekday, position, exercise_id, sets, reps, notes, optional) VALUES (1, 1, 1, 1, '4', '5–8', '', 0);
  INSERT INTO set_logs (date, exercise_id, sets_done) VALUES ('2026-01-05', 1, 2);
  INSERT INTO set_details (date, exercise_id, set_number, reps, weight_kg, easier_reps, timed_reps) VALUES ('2026-01-05', 1, 1, 6, 10, 2, NULL);
  INSERT INTO skipped_exercises (date, exercise_id) VALUES ('2026-01-06', 1);
  INSERT INTO day_notes (date, note) VALUES ('2026-01-05', 'Strong');
  INSERT INTO day_efforts (date, exercise_id, rpe) VALUES ('2026-01-05', 0, 7);
  INSERT INTO milestones (date, exercise_id, reps, weight_kg, note, level_up) VALUES ('2026-01-05', 1, 6, 10, '', 1);
  INSERT INTO setting_changes (exercise_id, date, value) VALUES (1, '2026-01-05', 2.5);
  INSERT INTO profile (valid_from, sex, birth_date, height_cm, pal, goal, goal_mode, rate_pct, fixed_kcal, macro_mode, protein_per_kg,
    fat_per_kg, protein_pct, carbs_pct, fat_pct, activity_share, fibre_min_g, salt_max_g, sugar_max_pct, saturated_fat_max_pct, tdee_mode,
    adaptive_base_kcal, goal_weight_kg, adaptive_activity_kcal)
    VALUES ('2026-01-01', 'female', '1990-01-01', 170, 1.4, 'cut', 'rate', 0.5, 0, 'perKg', 2, 0.8, 30, 40, 30, 0.5, 30, 6, 10, 10,
    'adaptive', 2100.5, 60, 150);
  INSERT INTO weights (date, kg) VALUES ('2026-01-04', 70.6), ('2026-01-05', 70.3);
  INSERT INTO waist (date, cm, neck_cm) VALUES ('2026-01-05', 80.5, 34);
  INSERT INTO activities (date, code, minutes, kcal, note) VALUES ('2026-01-05', '15537', 90, 420.5, 'gym');
  INSERT INTO training_minutes (date, activity_code, minutes) VALUES ('2026-01-05', '02054', 6);
  INSERT INTO foods (kind, ref_id, name, brand, unit, kcal, protein, carbs, sugar, fat, saturated_fat, fibre, salt, favourite, archived,
    created_at, updated_at, recipe_weight, recipe_portions)
    VALUES ('copy', 'off:4000417025005', 'Oats', 'Brand', 'g', 372, 13.5, 58.7, 0.7, 7, 1.3, 10, 0.01, 1, 0, '2026-01-01T08:00:00.000Z',
    '2026-01-01T08:00:00.000Z', NULL, NULL),
    ('recipe', NULL, 'Porridge', NULL, 'g', 120, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, 0, '2026-01-02T08:00:00.000Z',
    '2026-01-02T08:00:00.000Z', 500, 2);
  INSERT INTO food_barcodes (barcode, food_id, barcode_key, position) VALUES ('04000417025005', 1, '4000417025005', 0), ('20283360', 1, '20283360', 1);
  INSERT INTO food_portions (food_id, name, amount, position) VALUES (1, 'Cup', 80, 0);
  INSERT INTO meal_names (meal, name) VALUES ('snacks', 'Treats');
  INSERT INTO combos (name, favourite, archived, created_at, updated_at) VALUES ('Breakfast', 1, 0, '2026-01-03T08:00:00.000Z', '2026-01-03T08:00:00.000Z');
  INSERT INTO combo_items (combo_id, food_id, amount, portion_name, portion_count, position) VALUES (1, 1, 80, 'Cup', 1, 0);
  INSERT INTO diary_entries (date, meal, food_id, name, brand, amount, unit, portion_name, portion_count, kcal, protein, carbs, sugar, fat,
    saturated_fat, fibre, salt, created_at, sort, combo_id)
    VALUES ('2026-01-05', 'breakfast', 1, 'Oats', 'Brand', 80, 'g', 'Cup', 1, 297.6, 10.8, 47, 0.6, 5.6, 1, 8, 0, '2026-01-05T08:00:00.000Z', 1, 1);
  INSERT INTO day_status (date, complete) VALUES ('2026-01-05', 1);
  INSERT INTO recipe_ingredients (recipe_id, food_id, amount, portion_name, portion_count, position) VALUES (2, 1, 100, NULL, NULL, 0);
  INSERT INTO imported_items (source, kind, key, row_id, imported_at) VALUES ('ont', 'intake', 'some-intake', 1, '2026-01-06T08:00:00.000Z');
  INSERT INTO idempotency_keys (key, method, path, status, body, created_at) VALUES ('key-1', 'PUT', '/api/weights/2026-01-05', 200, '{"date":"2026-01-05"}', '2026-01-05T08:00:00.000Z');
  INSERT INTO reminder_settings (id, enabled, server_url, topic, weigh_in_by, logged_by) VALUES (1, 1, NULL, 'training', '09:00', NULL);
  INSERT INTO reminders_sent (date, kind, sent_at) VALUES ('2026-01-05', 'weighIn', '2026-01-05T09:00:00.000Z');
  INSERT INTO supplements (name, dose, unit, water_kg, archived, position, step, remind_at) VALUES ('Creatine', 5, 'g', 1.5, 0, 0, 1, '08:00');
  INSERT INTO supplement_intake (supplement_id, date, amount) VALUES (1, '2026-01-05', 5);
  INSERT INTO supplement_reminders_sent (date, supplement_id, sent_at) VALUES ('2026-01-05', 1, '2026-01-05T08:00:00.000Z');
  INSERT INTO app_settings (key, value) VALUES ('setup_checked', 'true'), ('units', '"imperial"'), ('food_country', '"AT"'), ('language', '"en-US"');
`

// (Not the sign-in tables either: made by a later migration, and nobody's.)
const notData = ['users', 'user_settings', 'instance_settings', ...signInEntities.map((entity) => entity.meta.tableName)]
const dataTables = entities.map((entity) => entity.meta.tableName).filter((table) => !notData.includes(table))
/**
 * The tables before people: the reminders per time of day (supplement_slot_reminders) replaced the ones sent per
 * supplement; the bands and the exercises kept apart on holidays came later.
 */
const laterTables = ['supplement_slot_reminders', 'supplement_slot_reminders_sent', 'bands', 'kept_apart', 'gyms', 'gym_colours', 'climbs']
const tablesBefore = [...dataTables.filter((table) => !laterTables.includes(table)), 'supplement_reminders_sent']

/** The keys of tables no entity has any more. */
const oldKeys: Record<string, string[]> = { supplement_reminders_sent: ['date', 'supplement_id'] }

/** Every row of the tables, by their keys (so the same on both databases), as plain objects; user_id kept apart. */
async function rowsOf(orm: Orm, tables: string[]) {
  const connection = orm.em.getConnection()
  const result: Record<string, Record<string, unknown>[]> = {}
  for (const table of tables) {
    const meta = [...orm.getMetadata().getAll().values()].find((candidate) => candidate.tableName === table)
    const keys = meta ? meta.getPrimaryProps().flatMap((prop) => prop.fieldNames) : (oldKeys[table] ?? ['key'])
    const order = keys
      .filter((key: string) => key !== 'user_id')
      .map((key: string) => `"${key}"`)
      .join(', ')
    result[table] = (await connection.execute(`select * from "${table}" order by ${order}`)).map((row: Record<string, unknown>) => ({ ...row }))
  }
  return result
}

/** SQLite: a file at the state before people; Postgres: PGlite at that state. Each with every table filled. */
const kinds = {
  async SQLite() {
    const dir = mkdtempSync(join(tmpdir(), 'pumpernickel-owners-'))
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
    return sqliteOrm(join(dir, 'training.db'))
  },
  async 'Postgres (PGlite)'() {
    return (await MikroORM.init({ ...baseOptions('postgres'), driver: PgliteDriver, dbName: 'memory://' })) as Orm
  },
}

test.each(Object.keys(kinds) as (keyof typeof kinds)[])(
  'on %s: a database the ORM made before people, a row in every table: every row kept, the first user’s; the settings split',
  async (kind) => {
    const orm = await kinds[kind]()
    onTestFinished(() => orm.close())
    const migrator = orm.migrator as Migrator
    const pending = await migrator.getPending()
    await migrator.up({ to: pending.find((migration) => migration.name.endsWith('_imported_weight_key'))!.name })
    const connection = orm.em.getConnection()
    for (const statement of everyTable
      .split(';')
      .map((sql) => sql.trim())
      .filter(Boolean))
      await connection.execute(statement)
    const before = await rowsOf(orm, [...tablesBefore, 'app_settings'])
    for (const [table, rows] of Object.entries(before)) expect(rows, table).not.toHaveLength(0)

    await migrate(orm)
    await startDatabase(orm)
    const users = await connection.execute('select * from users')
    expect(users).toEqual([expect.objectContaining({ username: 'admin', role: 'admin', password_hash: null })])
    const first = String(users[0].id)
    const after = await rowsOf(orm, dataTables)
    const owners = Object.entries(after).flatMap(([table, rows]) => rows.filter((row) => row.user_id !== first).map(() => table))
    expect(owners).toEqual([])
    const withoutOwner = Object.fromEntries(Object.entries(after).map(([table, rows]) => [table, rows.map(({ user_id, ...row }) => row)]))
    const {
      app_settings,
      supplement_reminders_sent: [sent],
      ...data
    } = before
    // A plan entry's minutes came after people (planned_minutes), a supplement's time of day and how often too
    // (supplement_slots, supplement_schedules): none, any time and every day on the rows from before. The supplement's
    // reminder at 08:00 became its time's (any time), and the reminder sent that day the time's (supplement_slot_reminders).
    // A set's bands came later too (band_sets): none. So did holidays: every plan from before is a usual one, without an
    // end; assisted exercises, and those of the library: none is; and an exercise's rest: none has one. Nor is
    // a muscle group a secondary one, and what an exercise needs is not said; nor what was done instead of a skipped one, or a food's alcohol.
    expect(withoutOwner).toEqual({
      ...data,
      plans: data.plans.map((row) => ({ ...row, kind: 'usual', ends_on: null, equipment: null })),
      exercises: data.exercises.map((row) => ({ ...row, assisted: 0, library_id: null, rest_seconds: null, equipment: null })),
      exercise_groups: data.exercise_groups.map((row) => ({ ...row, secondary: 0 })),
      plan_entries: data.plan_entries.map((row) => ({ ...row, minutes: null })),
      set_details: data.set_details.map((row) => ({ ...row, bands: null })),
      foods: data.foods.map((row) => ({ ...row, alcohol: null })),
      skipped_exercises: data.skipped_exercises.map((row) => ({ ...row, instead_id: null })),
      supplements: data.supplements.map(({ remind_at, ...row }) => ({ ...row, slot: 'any', schedule: 'daily', weekdays: null })),
      supplement_slot_reminders: [{ slot: 'any', remind_by: '08:00' }],
      supplement_slot_reminders_sent: [{ date: sent.date, slot: 'any', sent_at: '2026-01-05T08:00:00.000Z' }],
      bands: [], // (new since)
      kept_apart: [],
      gyms: [],
      gym_colours: [],
      climbs: [],
    })
    // The settings: the instance's, the rest the first user's.
    expect(await connection.execute('select key, value from instance_settings order by key')).toEqual([
      { key: 'device_data_owner', value: JSON.stringify(first) }, // (db.ts: at the first start)
      { key: 'food_country', value: '"AT"' },
      { key: 'setup_checked', value: 'true' },
    ])
    expect(await connection.execute('select user_id, key, value from user_settings order by key')).toEqual([
      { user_id: first, key: 'language', value: '"en-US"' },
      { user_id: first, key: 'units', value: '"imperial"' },
    ])
    expect(app_settings).toHaveLength(4)

    // The app sees all of it as the first user's, and goes on writing (a second reminder settings row needs a new id).
    const offline = {
      fetch: (async () => {
        throw new Error('no network in tests')
      }) as typeof fetch,
    }
    const app = appWithoutLogin(orm, offline)
    await request(app)
      .get('/api/settings')
      .expect(200, { units: 'imperial', language: 'en-US', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 })
    expect((await request(app).get('/api/reminders').expect(200)).body).toMatchObject({ enabled: true, weighInBy: '09:00', loggedBy: null })
    await request(app).put('/api/reminders').send({ enabled: false, serverUrl: null, topic: 'mine', weighInBy: null, loggedBy: null }).expect(200)
    expect(await connection.execute('select id, topic from reminder_settings')).toEqual([{ id: 1, topic: 'mine' }])
    await connection.execute(
      `insert into users (id, username, display_name, role, created_at) values ('${crypto.randomUUID()}', 'second', 'Second', 'member', 'z')`,
    )
    const second = String((await connection.execute("select id from users where username = 'second'"))[0].id)
    const asSecond = createApp(orm, offline) // signing in (AUTH=accounts), as the second person
    const secondCookie = await signedInCookie(orm, second)
    await request(asSecond)
      .put('/api/reminders')
      .set('Cookie', secondCookie)
      .send({ enabled: true, serverUrl: null, topic: 'theirs', weighInBy: null, loggedBy: null })
      .expect(200)
    // (Its id is whatever comes next: on Postgres an upsert that updated used one up too.)
    expect(await connection.execute('select id, topic from reminder_settings order by id')).toEqual([
      { id: 1, topic: 'mine' },
      { id: expect.any(Number), topic: 'theirs' },
    ])
    expect((await request(app).get('/api/foods/barcode/4000417025005').expect(200)).body.name).toBe('Oats')
    await request(asSecond).get('/api/foods/barcode/4000417025005').set('Cookie', secondCookie).expect(404)
  },
  120_000,
)
