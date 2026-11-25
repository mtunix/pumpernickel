// The training plan: muscle groups, exercises (which groups they train, what Today asks per set, archived) and the
// weekly plan entries (sets and reps as free text like "5–6"). What was done is in log.ts.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'

export const planSchema = `
  CREATE TABLE IF NOT EXISTS muscle_groups (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> '')
  );
  CREATE TABLE IF NOT EXISTS exercises (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (name <> ''),
    measure TEXT NOT NULL DEFAULT 'reps' CHECK (measure IN ('reps', 'seconds')), -- what set_details.reps counts
    archived INTEGER NOT NULL DEFAULT 0 -- hidden from plan and pickers, history kept
  ); -- plus track, easier, activity_code, minutes_per_set (see addedColumns in db.ts)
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
`

export const planTables = ['muscle_groups', 'exercises', 'exercise_groups', 'plan_entries']

export function registerPlanRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/groups', (_req, res) => {
    res.json(db.prepare('SELECT id, name FROM muscle_groups ORDER BY id').all())
  })

  app.post('/api/groups', (req, res) => {
    const { name } = req.body
    const { lastInsertRowid } = db.prepare('INSERT INTO muscle_groups (name) VALUES (?)').run(name)
    res.status(201).json({ id: Number(lastInsertRowid), name })
  })

  app.put('/api/groups/:id', (req, res) => {
    const id = Number(req.params.id)
    const { name } = req.body
    db.prepare('UPDATE muscle_groups SET name = ? WHERE id = ?').run(name, id)
    res.json({ id, name })
  })

  app.delete('/api/groups/:id', (req, res) => {
    db.prepare('DELETE FROM muscle_groups WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })

  function setExerciseGroups(exerciseId: number, groupIds: number[]) {
    db.prepare('DELETE FROM exercise_groups WHERE exercise_id = ?').run(exerciseId)
    const insert = db.prepare('INSERT INTO exercise_groups (exercise_id, group_id) VALUES (?, ?)')
    for (const groupId of groupIds) insert.run(exerciseId, groupId)
  }

  const tracks = ['sets', 'amount', 'weighted']

  app.get('/api/exercises', (_req, res) => {
    const exercises = db.prepare('SELECT id, name, measure, track, easier, archived FROM exercises ORDER BY id').all()
    const links = db.prepare('SELECT exercise_id, group_id FROM exercise_groups ORDER BY group_id').all()
    res.json(
      exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        groupIds: links.filter((link) => link.exercise_id === exercise.id).map((link) => link.group_id),
        measure: exercise.measure,
        track: exercise.track,
        easier: exercise.easier,
        archived: exercise.archived === 1,
      })),
    )
  })

  app.post('/api/exercises', (req, res) => {
    const { name, groupIds } = req.body
    const id = Number(db.prepare('INSERT INTO exercises (name) VALUES (?)').run(name).lastInsertRowid)
    setExerciseGroups(id, groupIds)
    res.status(201).json({ id, name, groupIds, measure: 'reps', track: 'sets', easier: null, archived: false })
  })

  app.put('/api/exercises/:id', (req, res) => {
    const id = Number(req.params.id)
    const { name, groupIds, measure, archived } = req.body
    if (req.body.track !== undefined && !tracks.includes(req.body.track))
      return res.status(400).json({ error: `track must be one of ${tracks.join(', ')}.` })
    if (req.body.easier !== undefined && req.body.easier !== null && typeof req.body.easier !== 'string')
      return res.status(400).json({ error: 'easier must be a name or null.' })
    // Left out: stays as it is. A blank easier variation is none.
    const easierGiven = req.body.easier !== undefined
    const { track, easier } = db
      .prepare(
        `UPDATE exercises SET name = ?, measure = ?, track = coalesce(?, track), easier = CASE WHEN ? THEN ? ELSE easier END,
                archived = ? WHERE id = ? RETURNING track, easier`,
      )
      .get(name, measure, req.body.track ?? null, easierGiven ? 1 : 0, req.body.easier?.trim() || null, archived ? 1 : 0, id) ?? {
      track: undefined,
      easier: undefined,
    }
    setExerciseGroups(id, groupIds)
    // An archived exercise leaves the plan; its logged sets stay.
    if (archived) db.prepare('DELETE FROM plan_entries WHERE exercise_id = ?').run(id)
    res.json({ id, name, groupIds, measure, track, easier, archived })
  })

  // Its groups, plan entries and logged sets go with it (ON DELETE CASCADE).
  app.delete('/api/exercises/:id', (req, res) => {
    db.prepare('DELETE FROM exercises WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })

  const planColumns = 'id, weekday, exercise_id AS exerciseId, sets, reps, notes, optional'

  // SQLite stores booleans as 0/1.
  function withBooleanOptional(row: Record<string, unknown>) {
    return { ...row, optional: row.optional === 1 }
  }

  app.get('/api/plan', (_req, res) => {
    const rows = db.prepare(`SELECT ${planColumns} FROM plan_entries ORDER BY weekday, id`).all()
    res.json(rows.map(withBooleanOptional))
  })

  app.post('/api/plan', (req, res) => {
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    const { lastInsertRowid } = db
      .prepare('INSERT INTO plan_entries (weekday, exercise_id, sets, reps, notes, optional) VALUES (?, ?, ?, ?, ?, ?)')
      .run(weekday, exerciseId, sets, reps, notes, optional ? 1 : 0)
    res.status(201).json({ id: Number(lastInsertRowid), weekday, exerciseId, sets, reps, notes, optional })
  })

  app.put('/api/plan/:id', (req, res) => {
    const id = Number(req.params.id)
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    db.prepare(
      'UPDATE plan_entries SET weekday = ?, exercise_id = ?, sets = ?, reps = ?, notes = ?, optional = ? WHERE id = ?',
    ).run(weekday, exerciseId, sets, reps, notes, optional ? 1 : 0, id)
    res.json({ id, weekday, exerciseId, sets, reps, notes, optional })
  })

  app.delete('/api/plan/:id', (req, res) => {
    db.prepare('DELETE FROM plan_entries WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })
}
