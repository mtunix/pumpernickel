// The setting of an exercise over time (rules.ts Setting: feet distance on pike push-ups, a box height): a value
// applies from the day it was set until it is changed, like a plan. A level reached is kept for every set after it,
// so it is noted once per day it changes, not per set. A change to a harder value than the one before is a level-up:
// it shows as a milestone of its own (milestones.level_up), kept in step with the changes.
import type { Express } from 'express'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { isDate } from '../dates.ts'
import { inTransaction } from '../transaction.ts'
import { isHarder, isSetting, isSettingValue, settingValueText, type Setting } from './rules.ts'
import { t } from '../i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, RealType } from '../orm-types.ts'
import { Exercise } from './plan.ts'

/** A change of an exercise's setting value (what makes it harder without kg): it applies from date until the next one. */
export const SettingChange = defineEntity({
  name: 'SettingChange',
  tableName: 'setting_changes',
  properties: {
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD: the value applies from here until the next change
    value: p.type(RealType),
  },
})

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

/** A setting as stored: name and unit trimmed, the step only when there is one, nothing else kept. */
export const pickSetting = ({ name, unit, harder, step }: Setting): Setting => ({
  name: name.trim(),
  unit: unit.trim(),
  harder,
  ...(typeof step === 'number' ? { step } : {}),
})

/** The value before date (the last change before it); null when there is none. */
const valueBefore = (db: DatabaseSync, exerciseId: number, date: string) => {
  const row = db.prepare('SELECT value FROM setting_changes WHERE exercise_id = ? AND date < ? ORDER BY date DESC LIMIT 1').get(exerciseId, date)
  return row ? Number(row.value) : null
}

/**
 * The level-up milestone of date as the changes say: there when date's value is harder than the one before (not for
 * the first value: nothing to compare), its note following the value; gone otherwise.
 */
function syncLevelUp(db: DatabaseSync, exerciseId: number, date: string) {
  const setting = settingOf(db, exerciseId)
  const change = db.prepare('SELECT value FROM setting_changes WHERE exercise_id = ? AND date = ?').get(exerciseId, date)
  const value = change ? Number(change.value) : null
  const before = valueBefore(db, exerciseId, date)
  const existing = db.prepare('SELECT id FROM milestones WHERE exercise_id = ? AND date = ? AND level_up = 1').get(exerciseId, date)
  if (setting && value !== null && before !== null && isHarder(value, before, setting.harder)) {
    const note = t().training.levelUp(setting.name, settingValueText(value, setting), settingValueText(before, setting))
    if (existing) db.prepare('UPDATE milestones SET note = ? WHERE id = ?').run(note, existing.id)
    else db.prepare('INSERT INTO milestones (date, exercise_id, note, level_up) VALUES (?, ?, ?, 1)').run(date, exerciseId, note)
  } else if (existing) db.prepare('DELETE FROM milestones WHERE id = ?').run(existing.id)
}

/** Every level-up of an exercise again, e.g. after its setting was renamed or turned around. */
export function syncLevelUps(db: DatabaseSync, exerciseId: number) {
  const dates = db.prepare('SELECT date FROM setting_changes WHERE exercise_id = ?').all(exerciseId).map((row) => String(row.date))
  const stale = db.prepare('SELECT date FROM milestones WHERE exercise_id = ? AND level_up = 1').all(exerciseId).map((row) => String(row.date))
  for (const date of new Set([...dates, ...stale])) syncLevelUp(db, exerciseId, date)
}

/**
 * Sets the value from date on. The same value as the one before is no change (nothing is kept for date); null takes
 * date's change back, so the one before applies again. The level-ups of date and of the next change follow.
 */
export function changeSetting(db: DatabaseSync, exerciseId: number, date: string, value: number | null) {
  db.prepare('DELETE FROM setting_changes WHERE exercise_id = ? AND date = ?').run(exerciseId, date)
  if (value !== null && settingOn(db, exerciseId, date)?.value !== value)
    db.prepare('INSERT INTO setting_changes (exercise_id, date, value) VALUES (?, ?, ?)').run(exerciseId, date, value)
  syncLevelUp(db, exerciseId, date)
  const next = db.prepare('SELECT min(date) AS date FROM setting_changes WHERE exercise_id = ? AND date > ?').get(exerciseId, date)?.date
  if (typeof next === 'string') syncLevelUp(db, exerciseId, next)
}

/**
 * The value before the first one (what it was at the start): from the exercise's first logged day before date on.
 * Only while there is no value before date; false when nothing was logged before date.
 */
function settingBefore(db: DatabaseSync, exerciseId: number, date: string, value: number) {
  if (valueBefore(db, exerciseId, date) !== null) return true
  const first = db.prepare('SELECT min(date) AS date FROM set_logs WHERE exercise_id = ? AND sets_done > 0 AND date < ?').get(exerciseId, date)?.date
  if (typeof first !== 'string') return false
  const today = db.prepare('SELECT value FROM setting_changes WHERE exercise_id = ? AND date = ?').get(exerciseId, date)
  changeSetting(db, exerciseId, first, value)
  if (today) changeSetting(db, exerciseId, date, Number(today.value)) // the same as before it now: no change any more
  return true
}

export function registerSettingRoutes(app: Express, db: DatabaseSync) {
  // { value }: the setting from this date on; null: back to the one before. { before } too: what it was until then,
  // from the first logged day on (only when nothing is noted before date yet).
  app.put('/api/days/:date/exercises/:exerciseId/setting', (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const value = req.body?.value ?? null
    const before = req.body?.before ?? null
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if ((value !== null && !isSettingValue(value)) || (before !== null && !isSettingValue(before)))
      return res.status(400).json({ error: t().training.settingValue })
    if (!db.prepare('SELECT 1 FROM exercises WHERE id = ?').get(exerciseId)) return res.status(404).json({ error: t().training.noSuchExercise })
    inTransaction(db, () => {
      changeSetting(db, exerciseId, date, value)
      if (before !== null) settingBefore(db, exerciseId, date, before)
    })
    res.status(204).end()
  })
}
