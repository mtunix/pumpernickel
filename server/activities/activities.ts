// Activities: the Compendium search, manual activities per date, and "From training" (done sets → minutes → kcal).
import type { Express } from 'express'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { isDate } from '../dates.ts'
import { activityKcal } from '../energy.ts'
import { trainingSources } from '../training/log.ts'
import { weightLog } from '../weight.ts'
import { curatedCodes } from './curated.ts'
import { fromTraining, type TrainingInputs } from './from-training.ts'
import { t } from '../i18n/index.ts'

export type CompendiumActivity = { code: string; met: number; heading: string; description: string }

export const compendium: CompendiumActivity[] = JSON.parse(
  readFileSync(join(import.meta.dirname, 'compendium-2024.json'), 'utf8'),
)
const byCode = new Map(compendium.map((activity) => [activity.code, activity]))

export function compendiumActivity(code: string) {
  return byCode.get(code)
}

/** Activities whose code, heading or description contain all words of query, the curated ones first (at most limit). Without a query: the curated list. */
export function searchCompendium(query: string, limit = 50) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const rank = (code: string) => (curatedCodes.includes(code) ? curatedCodes.indexOf(code) : curatedCodes.length)
  const found = words.length
    ? compendium.filter((a) => words.every((word) => `${a.code} ${a.heading} ${a.description}`.toLowerCase().includes(word)))
    : curatedCodes.map((code) => byCode.get(code)!)
  return found
    .toSorted((a, b) => rank(a.code) - rank(b.code) || a.code.localeCompare(b.code))
    .slice(0, words.length ? limit : undefined)
    .map((a) => ({ ...a, curated: curatedCodes.includes(a.code) }))
}

export const activitySchema = `
  -- Activities entered by hand. kcal is a snapshot taken with the current weight when it was entered.
  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL, -- YYYY-MM-DD
    code TEXT NOT NULL, -- 2024 Adult Compendium code
    minutes REAL NOT NULL CHECK (minutes > 0),
    kcal REAL NOT NULL,
    note TEXT NOT NULL DEFAULT ''
  );
  -- Minutes of a training activity on one date set by hand, instead of done sets × minutes per set.
  CREATE TABLE IF NOT EXISTS training_minutes (
    date TEXT NOT NULL,
    activity_code TEXT NOT NULL,
    minutes REAL NOT NULL CHECK (minutes >= 0),
    PRIMARY KEY (date, activity_code)
  );
`

/** Defaults for exercises.activity_code and minutes_per_set, set once when the columns are added. */
export function setExerciseActivityDefaults(db: DatabaseSync) {
  db.exec(`
    UPDATE exercises SET activity_code = '02054', minutes_per_set = 3; -- resistance training, multiple exercises
    UPDATE exercises SET activity_code = '02024', minutes_per_set = 2 WHERE measure = 'seconds'; -- holds: calisthenics, light
    UPDATE exercises SET activity_code = '15537', minutes_per_set = 90 WHERE lower(name) LIKE '%boulder%'; -- 1 set = session
    UPDATE exercises SET activity_code = '02024', minutes_per_set = 10 WHERE lower(name) = 'light hangs';
    UPDATE exercises SET activity_code = '02022', minutes_per_set = 3.5 WHERE lower(name) = 'max hangs'; -- calisthenics, moderate
  `)
}

export type DayActivity = {
  source: 'training' | 'manual'
  id: number | null // manual activities only
  code: string
  description: string
  met: number
  minutes: number
  kcal: number | null // null for training activities before the first weigh-in
  note: string // manual: the note; training: the exercises it comes from
  setMinutes: number | null // training: done sets × minutes per set
  overridden: boolean // training: minutes set by hand for this date
}

/** What the date's "From training" is worked out from: the exercises' sets, minutes set by hand, their activities. */
export function trainingInputs(db: DatabaseSync, date: string): TrainingInputs {
  const sources = trainingSources(db, date)
  const overrides = db
    .prepare('SELECT activity_code AS code, minutes FROM training_minutes WHERE date = ?')
    .all(date) as TrainingInputs['overrides']
  const codes: TrainingInputs['codes'] = {}
  for (const code of [...sources.map((s) => s.code), ...overrides.map((o) => o.code)]) {
    const activity = byCode.get(code)
    if (activity) codes[code] = { description: activity.description, met: activity.met }
  }
  return { sources, overrides, codes }
}

/** Training and manual activities of a date; training kcal with the weight given. */
export function dayActivities(db: DatabaseSync, date: string, kg: number | undefined, training = trainingInputs(db, date)): DayActivity[] {
  const fromSets: DayActivity[] = fromTraining(training, kg)
  const manual = db
    .prepare('SELECT id, code, minutes, kcal, note FROM activities WHERE date = ? ORDER BY id')
    .all(date)
    .map(
      (row): DayActivity => ({
        source: 'manual',
        id: row.id as number,
        code: row.code as string,
        description: byCode.get(row.code as string)?.description ?? String(row.code),
        met: byCode.get(row.code as string)?.met ?? 0,
        minutes: row.minutes as number,
        kcal: row.kcal as number,
        note: row.note as string,
        setMinutes: null,
        overridden: false,
      }),
    )
  return [...fromSets, ...manual]
}

export type NewActivity = { date: string; code: string; minutes: number; kcal: number; note: string }

/** Adds a manual activity (kcal as worked out by the caller); returns its id. The route and the ONT import add through here. */
export function insertActivity(db: DatabaseSync, activity: NewActivity) {
  const { lastInsertRowid } = db
    .prepare('INSERT INTO activities (date, code, minutes, kcal, note) VALUES (?, ?, ?, ?, ?)')
    .run(activity.date, activity.code, activity.minutes, activity.kcal, activity.note)
  return Number(lastInsertRowid)
}

export function deleteActivity(db: DatabaseSync, id: number) {
  db.prepare('DELETE FROM activities WHERE id = ?').run(id)
}

export function registerActivityRoutes(app: Express, db: DatabaseSync) {
  // ?q= searches all Compendium activities; without it the curated short list.
  app.get('/api/activities/search', (req, res) => {
    res.json(searchCompendium(String(req.query.q ?? '')))
  })

  app.get('/api/days/:date/activities', (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(dayActivities(db, date, weightLog(db).current(date)?.kg))
  })

  app.post('/api/days/:date/activities', (req, res) => {
    const { date } = req.params
    const { code, minutes, note = '' } = req.body
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (typeof note !== 'string') return res.status(400).json({ error: 'The note is text.' })
    const activity = byCode.get(code)
    if (!activity) return res.status(400).json({ error: t().activities.unknown })
    if (typeof minutes !== 'number' || minutes <= 0) return res.status(400).json({ error: t().activities.minutes })
    const kg = weightLog(db).current(date)?.kg
    if (kg === undefined) return res.status(400).json({ error: t().activities.weightFirst })
    const kcal = activityKcal(activity.met, kg, minutes)
    const id = insertActivity(db, { date, code, minutes, kcal, note })
    res.status(201).json({ id, date, code, minutes, kcal, note })
  })

  app.delete('/api/activities/:id', (req, res) => {
    deleteActivity(db, Number(req.params.id))
    res.status(204).end()
  })

  app.put('/api/days/:date/training-minutes/:code', (req, res) => {
    const { minutes } = req.body
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    if (!byCode.has(req.params.code)) return res.status(400).json({ error: t().activities.unknown })
    if (typeof minutes !== 'number' || minutes < 0) return res.status(400).json({ error: t().activities.minutes })
    db.prepare(
      `INSERT INTO training_minutes (date, activity_code, minutes) VALUES (?, ?, ?)
       ON CONFLICT (date, activity_code) DO UPDATE SET minutes = excluded.minutes`,
    ).run(req.params.date, req.params.code, minutes)
    res.status(204).end()
  })

  // Back to done sets × minutes per set.
  app.delete('/api/days/:date/training-minutes/:code', (req, res) => {
    db.prepare('DELETE FROM training_minutes WHERE date = ? AND activity_code = ?').run(req.params.date, req.params.code)
    res.status(204).end()
  })

  // Per exercise: the activity its sets count as and the minutes per set incl. rest (activityCode null = not counted).
  app.get('/api/training-activities', (_req, res) => {
    res.json(
      db
        .prepare('SELECT id AS exerciseId, activity_code AS activityCode, minutes_per_set AS minutesPerSet FROM exercises ORDER BY id')
        .all(),
    )
  })

  app.put('/api/training-activities/:exerciseId', (req, res) => {
    const exerciseId = Number(req.params.exerciseId)
    const { activityCode, minutesPerSet } = req.body
    if (activityCode !== null && !byCode.has(activityCode)) return res.status(400).json({ error: t().activities.unknown })
    if (typeof minutesPerSet !== 'number' || minutesPerSet < 0)
      return res.status(400).json({ error: t().activities.minutesPerSet })
    db.prepare('UPDATE exercises SET activity_code = ?, minutes_per_set = ? WHERE id = ?').run(
      activityCode,
      minutesPerSet,
      exerciseId,
    )
    res.json({ exerciseId, activityCode, minutesPerSet })
  })
}
