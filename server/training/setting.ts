// The setting of an exercise over time (rules.ts Setting: feet distance on pike push-ups, a box height): a value
// applies from the day it was set until it is changed, like a plan. A level reached is kept for every set after it,
// so it is noted once per day it changes, not per set.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { isDate } from '../dates.ts'
import { isSetting, isSettingValue, type Setting } from './rules.ts'

export const settingSchema = `
  CREATE TABLE IF NOT EXISTS setting_changes (
    exercise_id INTEGER NOT NULL REFERENCES exercises ON DELETE CASCADE,
    date TEXT NOT NULL, -- YYYY-MM-DD: the value applies from here until the next change
    value REAL NOT NULL,
    PRIMARY KEY (exercise_id, date)
  );
`

export const settingTables = ['setting_changes']

/** SQL for the setting value in effect for exercise `exercise` on `date` (two column expressions); NULL before any. */
export const settingAt = (exercise: string, date: string) =>
  `(SELECT c.value FROM setting_changes c WHERE c.exercise_id = ${exercise} AND c.date <= ${date} ORDER BY c.date DESC LIMIT 1)`

/** The setting value of an exercise on a date and the day it was set; null before any. */
export function settingOn(db: DatabaseSync, exerciseId: SQLInputValue, date: string) {
  const row = db
    .prepare('SELECT value, date AS since FROM setting_changes WHERE exercise_id = ? AND date <= ? ORDER BY date DESC LIMIT 1')
    .get(exerciseId, date)
  return row ? { value: Number(row.value), since: String(row.since) } : null
}

/** The setting an exercise has (what it is called, which way is harder); null for none. */
export function settingOf(db: DatabaseSync, exerciseId: SQLInputValue): Setting | null {
  const text = db.prepare('SELECT setting FROM exercises WHERE id = ?').get(exerciseId)?.setting
  if (typeof text !== 'string') return null
  const setting = JSON.parse(text)
  return isSetting(setting) ? setting : null
}

/** A setting as stored: name and unit trimmed, nothing else kept. */
export const pickSetting = ({ name, unit, harder }: Setting): Setting => ({ name: name.trim(), unit: unit.trim(), harder })

/**
 * Sets the value from date on. The same value as the one before is no change (nothing is kept for date); null takes
 * date's change back, so the one before applies again.
 */
export function changeSetting(db: DatabaseSync, exerciseId: number, date: string, value: number | null) {
  db.prepare('DELETE FROM setting_changes WHERE exercise_id = ? AND date = ?').run(exerciseId, date)
  if (value === null || settingOn(db, exerciseId, date)?.value === value) return
  db.prepare('INSERT INTO setting_changes (exercise_id, date, value) VALUES (?, ?, ?)').run(exerciseId, date, value)
}

export function registerSettingRoutes(app: Express, db: DatabaseSync) {
  // { value }: the setting from this date on; null: back to the one before.
  app.put('/api/days/:date/exercises/:exerciseId/setting', (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const value = req.body?.value ?? null
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if (value !== null && !isSettingValue(value)) return res.status(400).json({ error: 'The setting is a number.' })
    if (!db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(exerciseId)) return res.status(404).json({ error: 'There is no such exercise.' })
    changeSetting(db, exerciseId, date, value)
    res.status(204).end()
  })
}
