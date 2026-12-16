// The training log: per date the sets done of each exercise, the reps/kg of single done sets (set details), planned
// exercises skipped on purpose and the day's note; read back as the Training day, the week's sets per muscle group,
// the history, an exercise's sessions, the CSV, and what "From training" is worked out from (trainingSources).
// Also the effort of a day (session RPE 1–10): one for the exercises with their own (bouldering), one for the rest.
// The rules of a set are in rules.ts, shared with the client.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { csvField } from '../csv.ts'
import { requestEm } from '../request-em.ts'
import { unitsOf } from '../settings.ts'
import { weightUnit } from '../units.ts'
import { addDays, isDate, weekdayOf, weekOf } from '../dates.ts'
import { weightLogSync, type WeightLog } from '../weight.ts'
import type { TrainingSource } from '../activities/from-training.ts'
import { planIdOn } from './plan.ts'
import { recordBefore } from './records.ts'
import { settingOn } from './setting.ts'
import { detailsWithin, isKg, isReps, setRange, withSetDetail, type SetDetail as Detail, type Setting } from './rules.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, RealType } from '../orm-types.ts'
import { Exercise } from './plan.ts'

/** The sets done of an exercise on a date. */
export const SetLog = defineEntity({
  name: 'SetLog',
  tableName: 'set_logs',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setsDone: p.integer(),
  },
})

/** Optional reps/weight of single done sets. Removed with their day's log entry (SetLog). */
export const SetDetail = defineEntity({
  name: 'SetDetail',
  tableName: 'set_details',
  properties: {
    // [date, exercise id]: the SetLog it belongs to (its columns date and exercise_id).
    setLog: () => p.manyToOne(SetLog).mapToPk().fieldNames('date', 'exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setNumber: p.integer().primary(), // 1 = first set of that exercise on that date
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    easierReps: p.integer().nullable(), // reps (or seconds) of the exercise's easier variation in that set
    timedReps: p.integer().nullable(), // reps done within the set's seconds (exercises that count them)
  },
})

/** Planned exercises left out on purpose on one date. */
export const SkippedExercise = defineEntity({
  name: 'SkippedExercise',
  tableName: 'skipped_exercises',
  properties: {
    date: p.type(DayType).primary(),
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
  },
})

export const DayNote = defineEntity({
  name: 'DayNote',
  tableName: 'day_notes',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD
    note: p.text(),
  },
})

/**
 * How hard a day's training felt (session RPE, 1–10): per exercise with its own effort (exercises.own_effort, e.g.
 * bouldering), and exercise id 0 for all the others together. No foreign key (0 is no exercise): plan.ts removes
 * them with their exercise.
 */
export const DayEffort = defineEntity({
  name: 'DayEffort',
  tableName: 'day_efforts',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: p.integer().primary(), // 0 = the exercises without an effort of their own
    rpe: p.integer(),
  },
  checks: [{ name: 'day_efforts_rpe_check', expression: 'rpe BETWEEN 1 AND 10' }],
})

export const logTables = ['set_logs', 'set_details', 'skipped_exercises', 'day_notes', 'day_efforts']

export type Effort = { exerciseId: number; rpe: number }

function effortsOn(db: DatabaseSync, date: string) {
  return db.prepare('SELECT exercise_id AS exerciseId, rpe FROM day_efforts WHERE date = ? ORDER BY exercise_id').all(date) as Effort[]
}

/** The effort that applies to an exercise on a date: its own, or the one of the rest. Null when none was given. */
function effortOf(db: DatabaseSync, date: string, exerciseId: SQLInputValue) {
  const row = db
    .prepare(
      `SELECT d.rpe FROM day_efforts d JOIN exercises e ON e.id = ?
       WHERE d.date = ? AND d.exercise_id = CASE WHEN e.own_effort = 1 THEN e.id ELSE 0 END`,
    )
    .get(exerciseId, date)
  return row ? Number(row.rpe) : null
}

/** Body weight on a date (the 7-day average, else the last one before), for % of body weight; null before any. */
export const bodyKgOn = (weights: WeightLog, date: string) => weights.current(date)?.kg ?? null

const detailColumns = 'set_number AS setNumber, reps, weight_kg AS weightKg, easier_reps AS easierReps, timed_reps AS timedReps'

/** Reps/weight of the done sets of one exercise on one date. */
function setDetails(db: DatabaseSync, date: SQLInputValue, exerciseId: SQLInputValue) {
  return db
    .prepare(`SELECT ${detailColumns} FROM set_details WHERE date = ? AND exercise_id = ? ORDER BY set_number`)
    .all(date, exerciseId) as Detail[]
}

function setsDoneOn(db: DatabaseSync, date: string, exerciseId: number) {
  return Number(db.prepare('SELECT sets_done FROM set_logs WHERE date = ? AND exercise_id = ?').get(date, exerciseId)?.sets_done ?? 0)
}

/** Stores the details of one exercise on one date as the rules left them (only the sets that changed are written). */
function storeDetails(db: DatabaseSync, date: string, exerciseId: number, before: Detail[], after: Detail[]) {
  const remove = db.prepare('DELETE FROM set_details WHERE date = ? AND exercise_id = ? AND set_number = ?')
  const upsert = db.prepare(
    `INSERT INTO set_details (date, exercise_id, set_number, reps, weight_kg, easier_reps, timed_reps) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (date, exercise_id, set_number)
     DO UPDATE SET reps = excluded.reps, weight_kg = excluded.weight_kg, easier_reps = excluded.easier_reps,
                   timed_reps = excluded.timed_reps`,
  )
  for (const old of before) if (!after.some((d) => d.setNumber === old.setNumber)) remove.run(date, exerciseId, old.setNumber)
  for (const detail of after) {
    const old = before.find((d) => d.setNumber === detail.setNumber)
    const changed = (['reps', 'weightKg', 'easierReps', 'timedReps'] as const).some((value) => old?.[value] !== detail[value])
    if (changed) upsert.run(date, exerciseId, detail.setNumber, detail.reps, detail.weightKg, detail.easierReps, detail.timedReps)
  }
}

/** The last session before date with reps or weight noted, to repeat or beat: also its effort, body weight and setting. */
function previousSession(db: DatabaseSync, weights: WeightLog, date: string, exerciseId: SQLInputValue) {
  const row = db.prepare('SELECT max(date) AS date FROM set_details WHERE date < ? AND exercise_id = ?').get(date, exerciseId)
  if (!row?.date) return null
  const previous = row.date as string
  return {
    date: previous,
    details: setDetails(db, previous, exerciseId),
    rpe: effortOf(db, previous, exerciseId),
    bodyKg: bodyKgOn(weights, previous),
    setting: settingOn(db, exerciseId, previous)?.value ?? null,
  }
}

/**
 * The Training day: entries of the weekday in the plan that applies on date (with sets done, skipped), extras,
 * details, the setting that day (and since when), last time, record, note.
 */
export function trainingDay(db: DatabaseSync, date: string) {
  const planId = planIdOn(db, date)
  const planned = db
    .prepare(
      `SELECT p.exercise_id AS exerciseId, e.name, p.sets, p.reps, p.notes, p.optional,
              coalesce(l.sets_done, 0) AS setsDone, 0 AS extra, s.date IS NOT NULL AS skipped
       FROM plan_entries p
       JOIN exercises e ON e.id = p.exercise_id
       LEFT JOIN set_logs l ON l.exercise_id = p.exercise_id AND l.date = ?
       LEFT JOIN skipped_exercises s ON s.exercise_id = p.exercise_id AND s.date = ?
       WHERE p.plan_id = ? AND p.weekday = ?
       ORDER BY p.position, p.id`,
    )
    .all(date, date, planId, weekdayOf(date))
  // Extras: exercises added to just this date, and logged sets of exercises no longer planned on this weekday.
  const extras = db
    .prepare(
      `SELECT l.exercise_id AS exerciseId, e.name, '' AS sets, '' AS reps, '' AS notes, 0 AS optional,
              l.sets_done AS setsDone, 1 AS extra, 0 AS skipped
       FROM set_logs l JOIN exercises e ON e.id = l.exercise_id
       WHERE l.date = ?
         AND l.exercise_id NOT IN (SELECT exercise_id FROM plan_entries WHERE plan_id = ? AND weekday = ?)
       ORDER BY e.name`,
    )
    .all(date, planId, weekdayOf(date))
  const note = db.prepare('SELECT note FROM day_notes WHERE date = ?').get(date)?.note ?? ''
  const weights = weightLogSync(db)
  const entries = [...planned, ...extras].map((row) => {
    const best = recordBefore(db, Number(row.exerciseId), date) // the personal record to beat
    return {
      ...row,
      optional: row.optional === 1,
      extra: row.extra === 1,
      skipped: row.skipped === 1,
      details: setDetails(db, date, row.exerciseId),
      setting: settingOn(db, row.exerciseId, date),
      previous: previousSession(db, weights, date, row.exerciseId),
      best: best && { ...best, bodyKg: bodyKgOn(weights, best.date) },
    }
  })
  return { date, entries, note, efforts: effortsOn(db, date), bodyKg: bodyKgOn(weights, date) }
}

/** Sets done of an exercise on a date (an extra when it isn't planned then); details of sets taken back go. */
export function setSetsDone(db: DatabaseSync, date: string, exerciseId: number, setsDone: number) {
  db.prepare(
    `INSERT INTO set_logs (date, exercise_id, sets_done) VALUES (?, ?, ?)
     ON CONFLICT (date, exercise_id) DO UPDATE SET sets_done = excluded.sets_done`,
  ).run(date, exerciseId, setsDone)
  const before = setDetails(db, date, exerciseId)
  storeDetails(db, date, exerciseId, before, detailsWithin(before, setsDone))
}

/** Notes reps/kg (and easier reps, reps in the time) of one set (all null removes them); false for values a set can't hold. */
export function noteSet(
  db: DatabaseSync,
  date: string,
  exerciseId: number,
  setNumber: number,
  { reps = null, weightKg = null, easierReps = null, timedReps = null }: Record<string, unknown>,
) {
  if (!isReps(reps) || !isKg(weightKg) || !isReps(easierReps) || !isReps(timedReps)) return false
  const before = setDetails(db, date, exerciseId)
  const detail = { setNumber, reps, weightKg, easierReps, timedReps }
  storeDetails(db, date, exerciseId, before, withSetDetail(before, setsDoneOn(db, date, exerciseId), detail))
  return true
}

/** Per muscle group: sets of required, not skipped plan entries from..end that are not done yet (each day's plan). */
function setsStillPlanned(db: DatabaseSync, from: string, end: string) {
  const groupsOf = db.prepare('SELECT group_id FROM exercise_groups WHERE exercise_id = ?')
  const entriesOn = db.prepare(
    `SELECT p.exercise_id AS exerciseId, p.sets, coalesce(l.sets_done, 0) AS setsDone
     FROM plan_entries p
     LEFT JOIN set_logs l ON l.exercise_id = p.exercise_id AND l.date = ?
     WHERE p.plan_id = ? AND p.weekday = ? AND p.optional = 0
       AND p.exercise_id NOT IN (SELECT exercise_id FROM skipped_exercises WHERE date = ?)`,
  )
  const planned = new Map<unknown, number>()
  for (let date = from; date <= end; date = addDays(date, 1)) {
    for (const entry of entriesOn.all(date, planIdOn(db, date), weekdayOf(date), date)) {
      const left = Math.max(0, setRange(String(entry.sets)).min - Number(entry.setsDone))
      for (const { group_id } of groupsOf.all(entry.exerciseId)) planned.set(group_id, (planned.get(group_id) ?? 0) + left)
    }
  }
  return planned
}

function groupTotals(db: DatabaseSync, start: string, end: string) {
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

/** The week of date: sets per muscle group, and those still planned from `from` (the viewer's today) on. */
export function trainingWeek(db: DatabaseSync, date: string, from: string) {
  const { start, end } = weekOf(date)
  const planned = setsStillPlanned(db, from > start ? from : start, end)
  return { start, end, groups: groupTotals(db, start, end).map((g) => ({ ...g, setsPlanned: planned.get(g.id) ?? 0 })) }
}

/** The given number of weeks up to the one containing date (oldest first) and the training days in them. */
export function trainingHistory(db: DatabaseSync, date: string, weekCount: number) {
  const weeks = []
  for (let back = weekCount - 1; back >= 0; back--) {
    const { start, end } = weekOf(addDays(date, -7 * back))
    weeks.push({ start, end, groups: groupTotals(db, start, end) })
  }
  const trainingDays = db
    .prepare(
      `SELECT date, sum(sets_done) AS setsDone FROM set_logs
       WHERE date BETWEEN ? AND ?
       GROUP BY date HAVING setsDone > 0
       ORDER BY date`,
    )
    .all(weeks[0].start, weeks[weeks.length - 1].end)
    .map((day) => ({ ...day, efforts: effortsOn(db, String(day.date)) }))
  return { weeks, trainingDays }
}

/**
 * Every exercise that counts as an activity (active ones, and archived ones with sets on date), with the date's sets
 * done and whether it was skipped: what "From training" is worked out from (activities/from-training.ts).
 */
export function trainingSources(db: DatabaseSync, date: string) {
  return db
    .prepare(
      `SELECT e.id AS exerciseId, e.name, e.activity_code AS code, e.minutes_per_set AS minutesPerSet,
              coalesce(l.sets_done, 0) AS setsDone,
              EXISTS (SELECT 1 FROM skipped_exercises s WHERE s.date = ? AND s.exercise_id = e.id) AS skipped
       FROM exercises e LEFT JOIN set_logs l ON l.exercise_id = e.id AND l.date = ?
       WHERE e.activity_code IS NOT NULL AND (e.archived = 0 OR l.sets_done > 0)
       ORDER BY e.id`,
    )
    .all(date, date)
    .map((row) => ({ ...row, skipped: row.skipped === 1 })) as TrainingSource[]
}

/** One row per done set, for spreadsheets. */
function setsCsv(db: DatabaseSync) {
  const logs = db
    .prepare(
      `SELECT l.date, l.exercise_id AS exerciseId, e.name, e.easier, e.setting AS settingOf, l.sets_done AS setsDone,
              (SELECT group_concat(g.name, '; ' ORDER BY g.id) FROM exercise_groups eg
               JOIN muscle_groups g ON g.id = eg.group_id WHERE eg.exercise_id = l.exercise_id) AS groups
       FROM set_logs l JOIN exercises e ON e.id = l.exercise_id
       WHERE l.sets_done > 0
       ORDER BY l.date, e.name`,
    )
    .all()
  const lines = [
    ['date', 'exercise', 'muscle groups', 'set', 'reps or seconds', 'kg', 'easier variation', 'its reps', 'setting', 'its value', 'reps in the time'],
  ]
  for (const log of logs) {
    const details = setDetails(db, log.date, log.exerciseId)
    const value = log.settingOf === null ? undefined : settingOn(db, log.exerciseId, String(log.date))?.value
    const named = value === undefined ? '' : (JSON.parse(String(log.settingOf)) as Setting)
    const setting = named ? [named.unit ? `${named.name} (${named.unit})` : named.name, value] : ['', '']
    for (let set = 1; set <= Number(log.setsDone); set++) {
      const detail = details.find((d) => d.setNumber === set)
      const easier = detail?.easierReps == null ? ['', ''] : [log.easier ?? '', detail.easierReps]
      const timed = detail?.timedReps ?? ''
      lines.push([log.date, log.name, log.groups ?? '', set, detail?.reps ?? '', detail?.weightKg ?? '', ...easier, ...setting, timed].map(String))
    }
  }
  return lines.map((fields) => fields.map(csvField).join(',')).join('\n') + '\n'
}

export function registerLogRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/days/:date', (req, res) => {
    res.json(trainingDay(db, req.params.date))
  })

  app.put('/api/days/:date/exercises/:exerciseId', (req, res) => {
    setSetsDone(db, req.params.date, Number(req.params.exerciseId), req.body.setsDone)
    res.status(204).end()
  })

  app.put('/api/days/:date/exercises/:exerciseId/sets/:setNumber', async (req, res) => {
    const { date, exerciseId, setNumber } = req.params
    if (!noteSet(db, date, Number(exerciseId), Number(setNumber), req.body ?? {}))
      return res.status(400).json({ error: t().training.reps(weightUnit(await unitsOf(requestEm()))) })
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
    db.prepare('DELETE FROM skipped_exercises WHERE date = ? AND exercise_id = ?').run(req.params.date, Number(req.params.exerciseId))
    res.status(204).end()
  })

  // The day's effort: 0 for the exercises without one of their own, else that exercise's id.
  app.put('/api/days/:date/efforts/:exerciseId', (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const rpe = req.body?.rpe
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if (!Number.isInteger(rpe) || rpe < 1 || rpe > 10) return res.status(400).json({ error: t().training.rpe })
    if (exerciseId !== 0 && !db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(exerciseId))
      return res.status(400).json({ error: t().training.noSuchExercise })
    db.prepare(
      'INSERT INTO day_efforts (date, exercise_id, rpe) VALUES (?, ?, ?) ON CONFLICT (date, exercise_id) DO UPDATE SET rpe = excluded.rpe',
    ).run(date, exerciseId, rpe)
    res.status(204).end()
  })

  app.delete('/api/days/:date/efforts/:exerciseId', (req, res) => {
    db.prepare('DELETE FROM day_efforts WHERE date = ? AND exercise_id = ?').run(req.params.date, Number(req.params.exerciseId))
    res.status(204).end()
  })

  app.put('/api/days/:date/note', (req, res) => {
    db.prepare(`INSERT INTO day_notes (date, note) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET note = excluded.note`).run(
      req.params.date,
      req.body.note,
    )
    res.status(204).end()
  })

  // Takes the exercise out of the date's log (an extra disappears); its details go with it (ON DELETE CASCADE).
  app.delete('/api/days/:date/exercises/:exerciseId', (req, res) => {
    db.prepare('DELETE FROM set_logs WHERE date = ? AND exercise_id = ?').run(req.params.date, Number(req.params.exerciseId))
    res.status(204).end()
  })

  app.get('/api/weeks/:date', (req, res) => {
    // Planned sets still to come count from ?from (the viewer's today) on; earlier days are over.
    res.json(trainingWeek(db, req.params.date, String(req.query.from ?? req.params.date)))
  })

  app.get('/api/history/:date', (req, res) => {
    res.json(trainingHistory(db, req.params.date, Number(req.query.weeks ?? 8)))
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
    const weights = weightLogSync(db)
    res.json(
      sessions.map((session) => ({
        ...session,
        details: setDetails(db, session.date, id),
        rpe: effortOf(db, String(session.date), id),
        bodyKg: bodyKgOn(weights, String(session.date)),
        setting: settingOn(db, id, String(session.date))?.value ?? null,
      })),
    )
  })

  app.get('/api/export.csv', (_req, res) => {
    res
      .attachment(`training-sets-${new Date().toISOString().slice(0, 10)}.csv`)
      .type('text/csv')
      .send(setsCsv(db))
  })
}
