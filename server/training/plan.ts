// The training plan: muscle groups, exercises (which groups they train, what Today asks per set, archived), the plans
// (each from a start date until the next one starts, with an optional note) and their weekly entries (sets and reps as
// free text like "5–6"). What was done is in log.ts.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { addDays, isDate, localDate } from '../dates.ts'
import { inTransaction } from '../transaction.ts'
import { isSetting, isTimer, type Setting, type Timer } from './rules.ts'
import { pickSetting, syncLevelUps } from './setting.ts'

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
  ); -- plus track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer, setting, counts_reps (see addedColumns in db.ts)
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
    position INTEGER, -- its place within the day (lowest first); see addedColumns in db.ts
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    sets TEXT NOT NULL,
    reps TEXT NOT NULL,
    notes TEXT NOT NULL,
    optional INTEGER NOT NULL
  );
`

export const planTables = ['muscle_groups', 'exercises', 'exercise_groups', 'plans', 'plan_entries']

/**
 * On every start: there is always a plan, and every entry belongs to one. The first plan of an existing log starts
 * on its first logged day (it applies to the days before it anyway); of a new one today.
 */
export function ensurePlan(db: DatabaseSync) {
  if (!db.prepare('SELECT 1 FROM plans').get()) {
    const first = db.prepare('SELECT min(date) AS date FROM set_logs').get()?.date
    db.prepare("INSERT INTO plans (starts_on, note) VALUES (?, '')").run(
      typeof first === 'string' ? first : localDate(),
    )
  }
  db.prepare(
    'UPDATE plan_entries SET plan_id = (SELECT id FROM plans ORDER BY starts_on LIMIT 1) WHERE plan_id IS NULL',
  ).run()
}

/** The plan that applies on date: the last one started by then, else the first one. */
export function planIdOn(db: DatabaseSync, date: string): number {
  const row =
    db.prepare('SELECT id FROM plans WHERE starts_on <= ? ORDER BY starts_on DESC LIMIT 1').get(date) ??
    db.prepare('SELECT id FROM plans ORDER BY starts_on LIMIT 1').get()
  return Number(row?.id)
}

type PlanRow = { id: number; starts_on: string; note: string }

/** The plans oldest first, each with the day it ends (the day before the next one starts; null: still going). */
export function plansOf(db: DatabaseSync) {
  const rows = db.prepare('SELECT id, starts_on, note FROM plans ORDER BY starts_on').all() as PlanRow[]
  return rows.map((row, index) => ({
    id: row.id,
    startsOn: row.starts_on,
    endsOn: index + 1 < rows.length ? addDays(rows[index + 1].starts_on, -1) : null,
    note: row.note,
  }))
}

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

  const exerciseColumns = 'id, name, measure, track, easier, archived, bodyweight, own_effort, timer, setting, counts_reps'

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
      setting: row.setting === null ? null : (JSON.parse(String(row.setting)) as Setting),
      countsReps: row.counts_reps === 1,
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
  // variation, the activity it counts as and its minutes, % of body weight, own effort, timer, what its setting is
  // called and whether it counts reps in the time. Not its plan entries, logged sets, setting values or milestones.
  app.post('/api/exercises/:id/copy', (req, res) => {
    const from = Number(req.params.id)
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''
    if (!name) return res.status(400).json({ error: 'Give the copy a name.' })
    if (!db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(from)) return res.status(404).json({ error: 'There is no such exercise.' })
    const id = inTransaction(db, () => {
      const id = Number(
        db
          .prepare(
            `INSERT INTO exercises (name, measure, track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer, setting, counts_reps)
             SELECT ?, measure, track, easier, activity_code, minutes_per_set, bodyweight, own_effort, timer, setting, counts_reps
             FROM exercises WHERE id = ?`,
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
    for (const flag of ['bodyweight', 'ownEffort', 'countsReps'])
      if (req.body[flag] !== undefined && typeof req.body[flag] !== 'boolean') return res.status(400).json({ error: `${flag} is true or false.` })
    if (req.body.timer !== undefined && req.body.timer !== null && !isTimer(req.body.timer))
      return res.status(400).json({ error: 'The timer has hang seconds (or none: count up), reps, and rests in seconds.' })
    if (req.body.setting !== undefined && req.body.setting !== null && !isSetting(req.body.setting))
      return res.status(400).json({ error: 'The setting has a name (up to 40 characters), a unit (up to 12) and harder: less or more.' })
    // Left out: stays as it is. A blank easier variation is none.
    const given = (field: string) => (req.body[field] !== undefined ? 1 : 0)
    const flag = (field: string) => (req.body[field] === undefined ? null : req.body[field] ? 1 : 0)
    const timer = req.body.timer ? JSON.stringify(pickTimer(req.body.timer)) : null
    const setting = req.body.setting ? JSON.stringify(pickSetting(req.body.setting)) : null
    const row = db
      .prepare(
        `UPDATE exercises SET name = ?, measure = ?, track = coalesce(?, track), easier = CASE WHEN ? THEN ? ELSE easier END,
                archived = ?, bodyweight = coalesce(?, bodyweight), own_effort = coalesce(?, own_effort),
                timer = CASE WHEN ? THEN ? ELSE timer END, setting = CASE WHEN ? THEN ? ELSE setting END,
                counts_reps = coalesce(?, counts_reps)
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
        given('setting'),
        setting,
        flag('countsReps'),
        id,
      )
    if (!row) return res.status(404).json({ error: 'There is no such exercise.' })
    setExerciseGroups(id, groupIds)
    if (req.body.setting !== undefined) syncLevelUps(db, id) // renamed, turned around or removed: its level-ups follow
    // An archived exercise leaves the plan of today and later ones; earlier plans and its logged sets keep it.
    if (archived) {
      const today = localDate()
      db.prepare(
        'DELETE FROM plan_entries WHERE exercise_id = ? AND (plan_id = ? OR plan_id IN (SELECT id FROM plans WHERE starts_on > ?))',
      ).run(id, planIdOn(db, today), today)
    }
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

  const planExists = (id: unknown) => !!db.prepare('SELECT 1 FROM plans WHERE id = ?').get(Number(id))

  app.get('/api/plans', (_req, res) => {
    res.json(plansOf(db))
  })

  // A new plan starts after the last one, as a copy of its entries, so only what changes needs editing.
  app.post('/api/plans', (req, res) => {
    const { startsOn } = req.body ?? {}
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : ''
    if (!isDate(startsOn)) return res.status(400).json({ error: 'A plan needs the date it starts on.' })
    const plans = plansOf(db)
    const last = plans[plans.length - 1]
    if (startsOn <= last.startsOn)
      return res.status(409).json({
        error: `A new plan starts after the last one (${last.startsOn}).`,
      })
    const id = inTransaction(db, () => {
      const id = Number(
        db.prepare('INSERT INTO plans (starts_on, note) VALUES (?, ?)').run(startsOn, note).lastInsertRowid,
      )
      db.prepare(
        `INSERT INTO plan_entries (plan_id, weekday, position, exercise_id, sets, reps, notes, optional)
         SELECT ?, weekday, position, exercise_id, sets, reps, notes, optional FROM plan_entries WHERE plan_id = ? ORDER BY id`,
      ).run(id, last.id)
      return id
    })
    res.status(201).json(plansOf(db).find((plan) => plan.id === id))
  })

  // Its start date (between the plans before and after it) and note.
  app.put('/api/plans/:id', (req, res) => {
    const plans = plansOf(db)
    const index = plans.findIndex((plan) => plan.id === Number(req.params.id))
    if (index < 0) return res.status(404).json({ error: 'There is no such plan.' })
    const plan = plans[index]
    const startsOn = req.body?.startsOn ?? plan.startsOn
    const note = typeof req.body?.note === 'string' ? req.body.note.trim() : plan.note
    if (!isDate(startsOn)) return res.status(400).json({ error: 'A plan needs the date it starts on.' })
    const before = plans[index - 1]
    const after = plans[index + 1]
    if ((before && startsOn <= before.startsOn) || (after && startsOn >= after.startsOn))
      return res.status(409).json({
        error: 'A plan starts after the one before it and before the one after it.',
      })
    db.prepare('UPDATE plans SET starts_on = ?, note = ? WHERE id = ?').run(startsOn, note, plan.id)
    res.json(plansOf(db)[index])
  })

  // Only the last plan, and never the only one: the one before it then goes on again.
  app.delete('/api/plans/:id', (req, res) => {
    const plans = plansOf(db)
    const last = plans[plans.length - 1]
    if (!plans.some((plan) => plan.id === Number(req.params.id)))
      return res.status(404).json({ error: 'There is no such plan.' })
    if (plans.length === 1 || last.id !== Number(req.params.id))
      return res.status(409).json({
        error: 'Only the last plan can be deleted, and not the only one.',
      })
    inTransaction(db, () => {
      db.prepare('DELETE FROM plan_entries WHERE plan_id = ?').run(last.id)
      db.prepare('DELETE FROM plans WHERE id = ?').run(last.id)
    })
    res.status(204).end()
  })

  // The entries of ?plan, else of the plan that applies today.
  app.get('/api/plan', (req, res) => {
    if (req.query.plan !== undefined && !planExists(req.query.plan))
      return res.status(404).json({ error: 'There is no such plan.' })
    const planId = req.query.plan !== undefined ? Number(req.query.plan) : planIdOn(db, localDate())
    const rows = db
      .prepare(`SELECT ${planColumns} FROM plan_entries WHERE plan_id = ? ORDER BY weekday, position, id`)
      .all(planId)
    res.json(rows.map(withBooleanOptional))
  })

  /** The place after the last entry of a day. */
  const endOfDay = (planId: unknown, weekday: unknown) =>
    Number(
      db
        .prepare('SELECT coalesce(max(position), 0) + 1 AS position FROM plan_entries WHERE plan_id = ? AND weekday = ?')
        .get(Number(planId), Number(weekday))!.position,
    )

  // Into planId (else the plan that applies today), at the end of its day.
  app.post('/api/plan', (req, res) => {
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    if (req.body.planId !== undefined && !planExists(req.body.planId))
      return res.status(404).json({ error: 'There is no such plan.' })
    const planId = req.body.planId ?? planIdOn(db, localDate())
    const { lastInsertRowid } = db
      .prepare(
        'INSERT INTO plan_entries (plan_id, weekday, position, exercise_id, sets, reps, notes, optional) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(planId, weekday, endOfDay(planId, weekday), exerciseId, sets, reps, notes, optional ? 1 : 0)
    res.status(201).json({
      id: Number(lastInsertRowid),
      weekday,
      exerciseId,
      sets,
      reps,
      notes,
      optional,
    })
  })

  // Moved to another weekday, it goes to the end of that day.
  app.put('/api/plan/:id', (req, res) => {
    const id = Number(req.params.id)
    const { weekday, exerciseId, sets, reps, notes, optional } = req.body
    const before = db.prepare('SELECT plan_id, weekday FROM plan_entries WHERE id = ?').get(id)
    const moved = before && Number(before.weekday) !== Number(weekday)
    db.prepare(
      `UPDATE plan_entries SET weekday = ?, exercise_id = ?, sets = ?, reps = ?, notes = ?, optional = ?,
              position = CASE WHEN ? THEN ? ELSE position END
       WHERE id = ?`,
    ).run(weekday, exerciseId, sets, reps, notes, optional ? 1 : 0, moved ? 1 : 0, moved ? endOfDay(before.plan_id, weekday) : null, id)
    res.json({ id, weekday, exerciseId, sets, reps, notes, optional })
  })

  // The order of a day's entries: entryIds are all of them, first to last.
  app.put('/api/plans/:id/days/:weekday/order', (req, res) => {
    const planId = Number(req.params.id)
    const weekday = Number(req.params.weekday)
    if (!planExists(planId)) return res.status(404).json({ error: 'There is no such plan.' })
    const ids: unknown = req.body?.entryIds
    const day = db
      .prepare('SELECT id FROM plan_entries WHERE plan_id = ? AND weekday = ?')
      .all(planId, weekday)
      .map((row) => Number(row.id))
    if (
      !Array.isArray(ids) ||
      ids.length !== day.length ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => day.includes(id))
    )
      return res.status(400).json({ error: "The order needs each of the day's entries once." })
    inTransaction(db, () => {
      const update = db.prepare('UPDATE plan_entries SET position = ? WHERE id = ?')
      ids.forEach((id, index) => update.run(index + 1, id))
    })
    res.status(204).end()
  })

  app.delete('/api/plan/:id', (req, res) => {
    db.prepare('DELETE FROM plan_entries WHERE id = ?').run(Number(req.params.id))
    res.status(204).end()
  })
}
