// The training plan: muscle groups, exercises (which groups they train, what Today asks per set, archived) and the
// weekly plan entries (sets and reps as free text like "5–6"). What was done is in log.ts.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { inTransaction } from '../transaction.ts'
import { isTimer, type Timer } from './rules.ts'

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
  ); -- plus track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer (see addedColumns in db.ts)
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

/** Only the timer's own fields are stored. */
const pickTimer = ({ work, reps, restRep, restSet }: Timer): Timer => ({ work, reps, restRep, restSet })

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

  const exerciseColumns = 'id, name, measure, track, easier, archived, bodyweight, own_effort, timer'

  /** An exercise as the API sends it. */
  function exerciseOf(row: Record<string, unknown>, groupIds: number[]) {
    return {
      id: row.id,
      name: row.name,
      groupIds,
      measure: row.measure,
      track: row.track,
      easier: row.easier,
      archived: row.archived === 1,
      bodyweight: row.bodyweight === 1,
      ownEffort: row.own_effort === 1,
      timer: row.timer === null ? null : (JSON.parse(String(row.timer)) as Timer),
    }
  }

  const groupIdsOf = (exerciseId: number) =>
    db
      .prepare('SELECT group_id FROM exercise_groups WHERE exercise_id = ? ORDER BY group_id')
      .all(exerciseId)
      .map((link) => Number(link.group_id))

  app.get('/api/exercises', (_req, res) => {
    const exercises = db.prepare(`SELECT ${exerciseColumns} FROM exercises ORDER BY id`).all()
    const links = db.prepare('SELECT exercise_id, group_id FROM exercise_groups ORDER BY group_id').all()
    res.json(
      exercises.map((exercise) =>
        exerciseOf(
          exercise,
          links.filter((link) => link.exercise_id === exercise.id).map((link) => Number(link.group_id)),
        ),
      ),
    )
  })

  app.post('/api/exercises', (req, res) => {
    const { name, groupIds } = req.body
    const id = Number(db.prepare('INSERT INTO exercises (name) VALUES (?)').run(name).lastInsertRowid)
    setExerciseGroups(id, groupIds)
    res.status(201).json(exerciseOf(db.prepare(`SELECT ${exerciseColumns} FROM exercises WHERE id = ?`).get(id)!, groupIds))
  })

  // A new exercise like an existing one under another name: its groups, what Today asks per set, the easier
  // variation, the activity it counts as and its minutes, % of body weight, own effort and timer. Not its plan
  // entries, logged sets or milestones.
  app.post('/api/exercises/:id/copy', (req, res) => {
    const from = Number(req.params.id)
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name) return res.status(400).json({ error: 'Give the copy a name.' })
    if (!db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(from)) return res.status(404).json({ error: 'There is no such exercise.' })
    const id = inTransaction(db, () => {
      const id = Number(
        db
          .prepare(
            `INSERT INTO exercises (name, measure, track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer)
             SELECT ?, measure, track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer FROM exercises WHERE id = ?`,
          )
          .run(name, from).lastInsertRowid,
      )
      setExerciseGroups(id, groupIdsOf(from))
      return id
    })
    res.status(201).json(exerciseOf(db.prepare(`SELECT ${exerciseColumns} FROM exercises WHERE id = ?`).get(id)!, groupIdsOf(id)))
  })

  app.put('/api/exercises/:id', (req, res) => {
    const id = Number(req.params.id)
    const { name, groupIds, measure, archived } = req.body
    if (req.body.track !== undefined && !tracks.includes(req.body.track))
      return res.status(400).json({ error: `track must be one of ${tracks.join(', ')}.` })
    if (req.body.easier !== undefined && req.body.easier !== null && typeof req.body.easier !== 'string')
      return res.status(400).json({ error: 'easier must be a name or null.' })
    for (const flag of ['bodyweight', 'ownEffort'])
      if (req.body[flag] !== undefined && typeof req.body[flag] !== 'boolean') return res.status(400).json({ error: `${flag} is true or false.` })
    if (req.body.timer !== undefined && req.body.timer !== null && !isTimer(req.body.timer))
      return res.status(400).json({ error: 'The timer has hang seconds (or none: count up), reps, and rests in seconds.' })
    // Left out: stays as it is. A blank easier variation is none.
    const given = (field: string) => (req.body[field] !== undefined ? 1 : 0)
    const flag = (field: string) => (req.body[field] === undefined ? null : req.body[field] ? 1 : 0)
    const timer = req.body.timer ? JSON.stringify(pickTimer(req.body.timer)) : null
    const row = db
      .prepare(
        `UPDATE exercises SET name = ?, measure = ?, track = coalesce(?, track), easier = CASE WHEN ? THEN ? ELSE easier END,
                archived = ?, bodyweight = coalesce(?, bodyweight), own_effort = coalesce(?, own_effort),
                timer = CASE WHEN ? THEN ? ELSE timer END
         WHERE id = ? RETURNING ${exerciseColumns}`,
      )
      .get(
        name,
        measure,
        req.body.track ?? null,
        given('easier'),
        req.body.easier?.trim() || null,
        archived ? 1 : 0,
        flag('bodyweight'),
        flag('ownEffort'),
        given('timer'),
        timer,
        id,
      )
    if (!row) return res.status(404).json({ error: 'There is no such exercise.' })
    setExerciseGroups(id, groupIds)
    // An archived exercise leaves the plan; its logged sets stay.
    if (archived) db.prepare('DELETE FROM plan_entries WHERE exercise_id = ?').run(id)
    res.json(exerciseOf(row, groupIds))
  })

  // Its groups, plan entries and logged sets go with it (ON DELETE CASCADE).
  app.delete('/api/exercises/:id', (req, res) => {
    const id = Number(req.params.id)
    inTransaction(db, () => {
      db.prepare('DELETE FROM day_efforts WHERE exercise_id = ?').run(id) // its own effort (0 is the rest's)
      db.prepare('DELETE FROM exercises WHERE id = ?').run(id)
    })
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
