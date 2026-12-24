// The migration that lets an exercise track climbs: the wider CHECK makes SQLite build the exercises table again, so
// every exercise and every row that points to one must come through it, forth and back. (Every table with a row in it
// through every migration, on both databases: platform/owners-migration.test.ts.)
import type { Migrator } from '@mikro-orm/migrations'
import { sqliteConnection, sqliteOrm } from '../platform/orm.ts'

const before = 'Migration20261224214734_secondary_groups'
const climbs = 'Migration20261224215310_climbs'

test('SQLite builds the exercises again with every row, and every row that points to one stays and still does', async () => {
  const orm = sqliteOrm(':memory:')
  onTestFinished(() => orm.close())
  const migrator = orm.migrator as Migrator
  await migrator.up({ to: before })
  const db = await sqliteConnection(orm)
  const { id: user } = db.prepare('SELECT id FROM users').get() as { id: string }
  db.exec(`
    INSERT INTO muscle_groups (id, name, user_id) VALUES (1, 'Forearms', '${user}');
    INSERT INTO exercises (id, name, measure, archived, activity_code, minutes_per_set, track, easier, counts_reps, bodyweight, own_effort, timer, setting, assisted, library_id, rest_seconds, user_id)
      VALUES (3, 'Bouldering', 'reps', 0, '15537', 90, 'sets', NULL, 0, 0, 1, NULL, NULL, 0, 'bouldering', NULL, '${user}'),
        (7, 'Deadlift', 'seconds', 1, '02050', 2.5, 'weighted_bands', 'Rack pull', 1, 1, 1, '{"work":7}', '{"name":"Box"}', 1, 'deadlift', 150, '${user}');
    INSERT INTO exercise_groups (exercise_id, group_id, secondary, user_id) VALUES (3, 1, 0, '${user}'), (7, 1, 1, '${user}');
    INSERT INTO plans (id, kind, starts_on, ends_on, note, user_id) VALUES (1, 'usual', '2026-01-05', NULL, '', '${user}'), (2, 'holiday', '2026-02-02', '2026-02-08', '', '${user}');
    INSERT INTO plan_entries (id, plan_id, weekday, position, exercise_id, sets, reps, notes, optional, minutes, user_id) VALUES (1, 1, 2, 0, 3, '1', 'session', '', 0, 165, '${user}');
    INSERT INTO kept_apart (plan_id, exercise_id, user_id) VALUES (2, 7, '${user}');
    INSERT INTO set_logs (date, exercise_id, sets_done, user_id) VALUES ('2026-01-06', 3, 1, '${user}'), ('2026-01-06', 7, 2, '${user}');
    INSERT INTO set_details (date, exercise_id, set_number, reps, weight_kg, bands, user_id) VALUES ('2026-01-06', 7, 1, 5, 60, '1', '${user}');
    INSERT INTO skipped_exercises (date, exercise_id, user_id) VALUES ('2026-01-13', 3, '${user}');
    INSERT INTO day_efforts (date, exercise_id, rpe, user_id) VALUES ('2026-01-06', 3, 8, '${user}');
    INSERT INTO milestones (id, date, exercise_id, note, user_id) VALUES (1, '2026-01-06', 3, 'First roof', '${user}');
    INSERT INTO setting_changes (exercise_id, date, value, user_id) VALUES (7, '2026-01-06', 30, '${user}');
  `)
  const tables = [
    ...['exercises', 'exercise_groups', 'plan_entries', 'kept_apart', 'set_logs', 'set_details', 'skipped_exercises'],
    ...['day_efforts', 'milestones', 'setting_changes'],
  ]
  const rows = () => Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]))
  const logged = rows()
  // Every column has a value of its own in one of them: one that a later migration adds must be given here too.
  expect(Object.entries(logged.exercises[1]!).filter(([, value]) => value === null || value === 0)).toEqual([])

  await migrator.up({ to: climbs })
  expect(rows()).toEqual(logged)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 })

  // Back: the older version knows no climbs, so such an exercise logs just its sessions again, with every set it has.
  db.exec("UPDATE exercises SET track = 'climbs' WHERE id = 3")
  await migrator.down({ to: before })
  expect(rows()).toEqual(logged)
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])

  db.exec('DELETE FROM exercises WHERE id = 3')
  expect(db.prepare('SELECT exercise_id FROM set_logs').all()).toEqual([{ exercise_id: 7 }]) // the keys still delete along
})
