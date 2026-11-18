import express, { type NextFunction, type Request, type Response } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { registerActivityRoutes } from './activities/activities.ts'
import { registerAdaptiveRoutes } from './adaptive.ts'
import { registerBodyRoutes } from './body.ts'
import { csvField } from './csv.ts'
import { addDays, weekdayOf, weekOf } from './dates.ts'
import { comboTables, registerComboRoutes } from './diary/combos.ts'
import { diaryTables, registerDiaryRoutes } from './diary/diary.ts'
import { yourFoodsHook } from './diary/foods.ts'
import { recipeTables, registerRecipeRoutes } from './diary/recipes.ts'
import { registerEnergyRoutes } from './energy-api.ts'
import { registerFoodRoutes, type FoodOptions } from './foods/routes.ts'
import { importTables } from './import-ont/import.ts'
import { registerOntImportRoutes } from './import-ont/routes.ts'
import { registerNutritionHistoryRoutes } from './nutrition-history.ts'
import { idempotency } from './idempotency.ts'
import { registerReminderRoutes, reminderTables } from './reminders.ts'
import { registerWaistRoutes, waistTables } from './waist.ts'

/** Lower end of planned sets like "5–6"; mirrors setRange in client/sets.ts. */
function minSets(sets: string) {
  return Number(sets.match(/\d+/)?.[0] ?? 1)
}

export function createApp(db: DatabaseSync, foods: FoodOptions = {}) {
  const app = express()
  app.use(express.json())
  app.use(idempotency(db)) // replayed offline writes are answered from the table instead of run twice

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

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
    const exercises = db.prepare('SELECT id, name, measure, track, archived FROM exercises ORDER BY id').all()
    const links = db.prepare('SELECT exercise_id, group_id FROM exercise_groups ORDER BY group_id').all()
    res.json(
      exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        groupIds: links.filter((link) => link.exercise_id === exercise.id).map((link) => link.group_id),
        measure: exercise.measure,
        track: exercise.track,
        archived: exercise.archived === 1,
      })),
    )
  })

  app.post('/api/exercises', (req, res) => {
    const { name, groupIds } = req.body
    const id = Number(db.prepare('INSERT INTO exercises (name) VALUES (?)').run(name).lastInsertRowid)
    setExerciseGroups(id, groupIds)
    res.status(201).json({ id, name, groupIds, measure: 'reps', track: 'sets', archived: false })
  })

  app.put('/api/exercises/:id', (req, res) => {
    const id = Number(req.params.id)
    const { name, groupIds, measure, archived } = req.body
    if (req.body.track !== undefined && !tracks.includes(req.body.track))
      return res.status(400).json({ error: `track must be one of ${tracks.join(', ')}.` })
    // Left out: stays as it is.
    const { track } = db
      .prepare('UPDATE exercises SET name = ?, measure = ?, track = coalesce(?, track), archived = ? WHERE id = ? RETURNING track')
      .get(name, measure, req.body.track ?? null, archived ? 1 : 0, id) ?? { track: undefined }
    setExerciseGroups(id, groupIds)
    // An archived exercise leaves the plan; its logged sets stay.
    if (archived) db.prepare('DELETE FROM plan_entries WHERE exercise_id = ?').run(id)
    res.json({ id, name, groupIds, measure, track, archived })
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

  const detailColumns = 'set_number AS setNumber, reps, weight_kg AS weightKg'

  /** Reps/weight of the done sets of one exercise on one date. */
  function setDetails(date: SQLInputValue, exerciseId: SQLInputValue) {
    return db
      .prepare(`SELECT ${detailColumns} FROM set_details WHERE date = ? AND exercise_id = ? ORDER BY set_number`)
      .all(date, exerciseId)
  }

  /** The last session before date with reps or weight noted, to repeat or beat. */
  function previousSession(date: string, exerciseId: SQLInputValue) {
    const row = db.prepare('SELECT max(date) AS date FROM set_details WHERE date < ? AND exercise_id = ?').get(date, exerciseId)
    return row?.date ? { date: row.date, details: setDetails(row.date, exerciseId) } : null
  }

  /** Per muscle group: sets of required, not skipped plan entries from..end that are not done yet. */
  function setsStillPlanned(from: string, end: string) {
    const groupsOf = db.prepare('SELECT group_id FROM exercise_groups WHERE exercise_id = ?')
    const entriesOn = db.prepare(
      `SELECT p.exercise_id AS exerciseId, p.sets, coalesce(l.sets_done, 0) AS setsDone
       FROM plan_entries p
       LEFT JOIN set_logs l ON l.exercise_id = p.exercise_id AND l.date = ?
       WHERE p.weekday = ? AND p.optional = 0
         AND p.exercise_id NOT IN (SELECT exercise_id FROM skipped_exercises WHERE date = ?)`,
    )
    const planned = new Map<unknown, number>()
    for (let date = from; date <= end; date = addDays(date, 1)) {
      for (const entry of entriesOn.all(date, weekdayOf(date), date)) {
        const left = Math.max(0, minSets(String(entry.sets)) - Number(entry.setsDone))
        for (const { group_id } of groupsOf.all(entry.exerciseId)) planned.set(group_id, (planned.get(group_id) ?? 0) + left)
      }
    }
    return planned
  }

  function groupTotals(start: string, end: string) {
    return db
      .prepare(
        `SELECT g.id, g.name, coalesce(sum(l.sets_done), 0) AS setsDone
         FROM muscle_groups g
         LEFT JOIN exercise_groups eg ON eg.group_id = g.id
         LEFT JOIN set_logs l ON l.exercise_id = eg.exercise_id AND l.date BETWEEN ? AND ?
         GROUP BY g.id
         ORDER BY g.id`,
      )
      .all(start, end)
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

  app.get('/api/days/:date', (req, res) => {
    const { date } = req.params
    const planned = db
      .prepare(
        `SELECT p.exercise_id AS exerciseId, e.name, p.sets, p.reps, p.notes, p.optional,
                coalesce(l.sets_done, 0) AS setsDone, 0 AS extra, s.date IS NOT NULL AS skipped
         FROM plan_entries p
         JOIN exercises e ON e.id = p.exercise_id
         LEFT JOIN set_logs l ON l.exercise_id = p.exercise_id AND l.date = ?
         LEFT JOIN skipped_exercises s ON s.exercise_id = p.exercise_id AND s.date = ?
         WHERE p.weekday = ?
         ORDER BY p.id`,
      )
      .all(date, date, weekdayOf(date))
    // Extras: exercises added to just this date, and logged sets of exercises no longer planned on this weekday.
    const extras = db
      .prepare(
        `SELECT l.exercise_id AS exerciseId, e.name, '' AS sets, '' AS reps, '' AS notes, 0 AS optional,
                l.sets_done AS setsDone, 1 AS extra, 0 AS skipped
         FROM set_logs l JOIN exercises e ON e.id = l.exercise_id
         WHERE l.date = ?
           AND l.exercise_id NOT IN (SELECT exercise_id FROM plan_entries WHERE weekday = ?)
         ORDER BY e.name`,
      )
      .all(date, weekdayOf(date))
    const note = db.prepare('SELECT note FROM day_notes WHERE date = ?').get(date)?.note ?? ''
    const entries = [...planned, ...extras].map((row) => ({
      ...withBooleanOptional(row),
      extra: row.extra === 1,
      skipped: row.skipped === 1,
      details: setDetails(date, row.exerciseId),
      previous: previousSession(date, row.exerciseId),
    }))
    res.json({ date, entries, note })
  })

  app.put('/api/days/:date/exercises/:exerciseId', (req, res) => {
    const { date, exerciseId } = req.params
    db.prepare(
      `INSERT INTO set_logs (date, exercise_id, sets_done) VALUES (?, ?, ?)
       ON CONFLICT (date, exercise_id) DO UPDATE SET sets_done = excluded.sets_done`,
    ).run(date, Number(exerciseId), req.body.setsDone)
    // Details of sets that were taken back must not reappear when the set is done again.
    db.prepare('DELETE FROM set_details WHERE date = ? AND exercise_id = ? AND set_number > ?').run(
      date,
      Number(exerciseId),
      req.body.setsDone,
    )
    res.status(204).end()
  })

  app.put('/api/days/:date/exercises/:exerciseId/sets/:setNumber', (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const setNumber = Number(req.params.setNumber)
    const { reps = null, weightKg = null } = req.body ?? {}
    const isCount = (value: unknown) => value === null || (Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 9999)
    const isKg = (value: unknown) => value === null || (typeof value === 'number' && value >= -500 && value <= 1000)
    if (!isCount(reps) || !isKg(weightKg)) return res.status(400).json({ error: 'Reps are whole numbers, kg a number.' })
    const done = db.prepare('SELECT sets_done FROM set_logs WHERE date = ? AND exercise_id = ?').get(date, exerciseId)?.sets_done
    // Only done sets have details: a late write for a set that was taken back meanwhile is dropped, not kept for later.
    if (reps === null && weightKg === null) {
      db.prepare('DELETE FROM set_details WHERE date = ? AND exercise_id = ? AND set_number = ?').run(date, exerciseId, setNumber)
    } else if (setNumber >= 1 && setNumber <= Number(done ?? 0)) {
      db.prepare(
        `INSERT INTO set_details (date, exercise_id, set_number, reps, weight_kg) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (date, exercise_id, set_number) DO UPDATE SET reps = excluded.reps, weight_kg = excluded.weight_kg`,
      ).run(date, exerciseId, setNumber, reps, weightKg)
    }
    res.status(204).end()
  })

  app.put('/api/days/:date/exercises/:exerciseId/skip', (req, res) => {
    db.prepare('INSERT OR IGNORE INTO skipped_exercises (date, exercise_id) VALUES (?, ?)').run(
      req.params.date,
      Number(req.params.exerciseId),
    )
    res.status(204).end()
  })

  app.delete('/api/days/:date/exercises/:exerciseId/skip', (req, res) => {
    db.prepare('DELETE FROM skipped_exercises WHERE date = ? AND exercise_id = ?').run(
      req.params.date,
      Number(req.params.exerciseId),
    )
    res.status(204).end()
  })

  app.put('/api/days/:date/note', (req, res) => {
    db.prepare(
      `INSERT INTO day_notes (date, note) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET note = excluded.note`,
    ).run(req.params.date, req.body.note)
    res.status(204).end()
  })

  app.delete('/api/days/:date/exercises/:exerciseId', (req, res) => {
    db.prepare('DELETE FROM set_logs WHERE date = ? AND exercise_id = ?').run(req.params.date, Number(req.params.exerciseId))
    res.status(204).end()
  })

  app.get('/api/weeks/:date', (req, res) => {
    const { start, end } = weekOf(req.params.date)
    // Planned sets still to come count from ?from (the viewer's today) on; earlier days are over.
    const from = String(req.query.from ?? req.params.date)
    const planned = setsStillPlanned(from > start ? from : start, end)
    res.json({ start, end, groups: groupTotals(start, end).map((g) => ({ ...g, setsPlanned: planned.get(g.id) ?? 0 })) })
  })

  // The given number of weeks up to the one containing :date, oldest first.
  app.get('/api/history/:date', (req, res) => {
    const weekCount = Number(req.query.weeks ?? 8)
    const weeks = []
    for (let back = weekCount - 1; back >= 0; back--) {
      const { start, end } = weekOf(addDays(req.params.date, -7 * back))
      weeks.push({ start, end, groups: groupTotals(start, end) })
    }
    const trainingDays = db
      .prepare(
        `SELECT date, sum(sets_done) AS setsDone FROM set_logs
         WHERE date BETWEEN ? AND ?
         GROUP BY date HAVING setsDone > 0
         ORDER BY date`,
      )
      .all(weeks[0].start, weeks[weeks.length - 1].end)
    res.json({ weeks, trainingDays })
  })

  app.get('/api/exercises/:id/sessions', (req, res) => {
    const id = Number(req.params.id)
    const sessions = db
      .prepare(
        `SELECT date, sets_done AS setsDone FROM set_logs
         WHERE exercise_id = ? AND sets_done > 0
         ORDER BY date DESC LIMIT 30`,
      )
      .all(id)
    res.json(sessions.map((session) => ({ ...session, details: setDetails(session.date, id) })))
  })

  app.get('/api/export.json', (_req, res) => {
    const tables = [
      'muscle_groups',
      'exercises',
      'exercise_groups',
      'plan_entries',
      'set_logs',
      'set_details',
      'skipped_exercises',
      'day_notes',
      'profile',
      'weights',
      'activities',
      'training_minutes',
      ...diaryTables,
      ...recipeTables,
      ...comboTables,
      ...waistTables,
      ...reminderTables,
      ...importTables, // keeps a re-import after a restore from adding everything again
    ]
    const data = Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all()]))
    res.attachment(`training-${new Date().toISOString().slice(0, 10)}.json`).send(JSON.stringify(data, null, 2))
  })

  // One row per done set, for spreadsheets.
  app.get('/api/export.csv', (_req, res) => {
    const logs = db
      .prepare(
        `SELECT l.date, l.exercise_id AS exerciseId, e.name, l.sets_done AS setsDone,
                (SELECT group_concat(g.name, '; ' ORDER BY g.id) FROM exercise_groups eg
                 JOIN muscle_groups g ON g.id = eg.group_id WHERE eg.exercise_id = l.exercise_id) AS groups
         FROM set_logs l JOIN exercises e ON e.id = l.exercise_id
         WHERE l.sets_done > 0
         ORDER BY l.date, e.name`,
      )
      .all()
    const lines = [['date', 'exercise', 'muscle groups', 'set', 'reps or seconds', 'kg']]
    for (const log of logs) {
      const details = setDetails(log.date, log.exerciseId)
      for (let set = 1; set <= Number(log.setsDone); set++) {
        const detail = details.find((d) => d.setNumber === set)
        lines.push([log.date, log.name, log.groups ?? '', set, detail?.reps ?? '', detail?.weightKg ?? ''].map(String))
      }
    }
    res
      .attachment(`training-sets-${new Date().toISOString().slice(0, 10)}.csv`)
      .type('text/csv')
      .send(lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n')
  })

  registerBodyRoutes(app, db)
  registerActivityRoutes(app, db)
  registerEnergyRoutes(app, db)
  const { refFood } = registerFoodRoutes(app, { yours: yourFoodsHook(db), ...foods })
  registerDiaryRoutes(app, db, { refFood })
  registerRecipeRoutes(app, db, { refFood })
  registerComboRoutes(app, db, { refFood })
  registerAdaptiveRoutes(app, db)
  registerNutritionHistoryRoutes(app, db)
  registerOntImportRoutes(app, db)
  registerWaistRoutes(app, db)
  registerReminderRoutes(app, db, { fetch: foods.fetch })

  // Constraint violations (duplicate or empty names) are the user's input, not a server fault.
  app.use((error: Error & { code?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (error.code !== 'ERR_SQLITE_ERROR') return next(error)
    const message = error.message.startsWith('UNIQUE') ? 'This name is already taken.' : error.message
    res.status(400).json({ error: message })
  })

  return app
}
