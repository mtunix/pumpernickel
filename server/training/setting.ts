// The setting of an exercise over time (shared/training/rules.ts Setting: feet distance on pike push-ups, a box
// height): a value applies from the day it was set until it is changed, like a plan. A level reached is kept for every
// set after it, so it is noted once per day it changes, not per set. A change to a harder value than the one before is
// a level-up: it shows as a milestone of its own (milestones.level_up), kept in step with the changes.
// Through the ORM, as log.ts says: rows are written natively (insert, nativeUpdate, nativeDelete) and read with find.
import type { Express } from 'express'
import type { EntityManager } from '@mikro-orm/core'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { isHarder, isSetting, isSettingValue, settingValueText, type Setting } from '../../shared/training/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { defineEntity, p } from '@mikro-orm/core'
import { compareText, DayType, RealType, rowId } from '../platform/orm-types.ts'
import { SetLog } from './log.ts'
import { Exercise } from './plan.ts'
import { Milestone } from './records.ts'
import { owner } from '../platform/owner.ts'

/** A change of an exercise's setting value (what makes it harder without kg): it applies from date until the next one. */
export const SettingChange = defineEntity({
  name: 'SettingChange',
  tableName: 'setting_changes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD: the value applies from here until the next change
    value: p.type(RealType),
  },
})

export const settingTables = ['setting_changes']

/** The setting value of an exercise on a date and the day it was set; null before any. */
export async function settingOn(em: EntityManager, exerciseId: number, date: string) {
  const id = rowId(exerciseId) // one no row can have: none, as SQLite found none
  const change = id === undefined ? null : await em.findOne(SettingChange, { exerciseId: id, date: { $lte: date } }, { orderBy: { date: 'desc' } })
  return change ? { value: Number(change.value), since: String(change.date) } : null
}

/** The setting values of an exercise, oldest first: for settingIn. */
export const settingChanges = (em: EntityManager, exerciseId: number) => em.find(SettingChange, { exerciseId }, { orderBy: { date: 'asc' } })

/** The value in effect on date among changes (oldest first, as settingChanges gives them): as settingOn; null before any. */
export function settingIn(changes: { date: string; value: number }[], date: string) {
  return changes.findLast((change) => compareText(change.date, date) <= 0)?.value ?? null
}

/** The setting an exercise has (what it is called, which way is harder); null for none. */
export async function settingOf(em: EntityManager, exerciseId: number): Promise<Setting | null> {
  const id = rowId(exerciseId)
  const text = id === undefined ? undefined : (await em.findOne(Exercise, { id }))?.setting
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
async function valueBefore(em: EntityManager, exerciseId: number, date: string) {
  const change = await em.findOne(SettingChange, { exerciseId, date: { $lt: date } }, { orderBy: { date: 'desc' } })
  return change ? Number(change.value) : null
}

/**
 * The level-up milestone of date as the changes say: there when date's value is harder than the one before (not for
 * the first value: nothing to compare), its note following the value; gone otherwise.
 */
async function syncLevelUp(em: EntityManager, exerciseId: number, date: string) {
  const setting = await settingOf(em, exerciseId)
  const change = await em.findOne(SettingChange, { exerciseId, date })
  const value = change ? Number(change.value) : null
  const before = await valueBefore(em, exerciseId, date)
  // (There is one at most: only this makes them.)
  const existing = await em.findOne(Milestone, { exerciseId, date, levelUp: 1 }, { orderBy: { id: 'asc' } })
  if (setting && value !== null && before !== null && isHarder(value, before, setting.harder)) {
    const note = t().training.levelUp(setting.name, settingValueText(value, setting), settingValueText(before, setting))
    if (existing) await em.nativeUpdate(Milestone, { id: existing.id }, { note })
    else await em.insert(Milestone, { date, exerciseId, note, levelUp: 1 })
  } else if (existing) await em.nativeDelete(Milestone, { id: existing.id })
}

/**
 * Every level-up of an exercise again, e.g. after its setting was renamed or turned around: the dates of its changes
 * (by date), then those of level-ups without a change any more (in the order they were made), as SQLite read them.
 */
export async function syncLevelUps(em: EntityManager, exerciseId: number) {
  const dates = (await settingChanges(em, exerciseId)).map((change) => String(change.date))
  const stale = (await em.find(Milestone, { exerciseId, levelUp: 1 }, { orderBy: { id: 'asc' } })).map((m) => String(m.date))
  for (const date of new Set([...dates, ...stale])) await syncLevelUp(em, exerciseId, date)
}

/**
 * Sets the value from date on. The same value as the one before is no change (nothing is kept for date); null takes
 * date's change back, so the one before applies again. The level-ups of date and of the next change follow.
 */
export async function changeSetting(em: EntityManager, exerciseId: number, date: string, value: number | null) {
  await em.nativeDelete(SettingChange, { exerciseId, date })
  if (value !== null && (await settingOn(em, exerciseId, date))?.value !== value) await em.insert(SettingChange, { exerciseId, date, value })
  await syncLevelUp(em, exerciseId, date)
  const next = await em.findOne(SettingChange, { exerciseId, date: { $gt: date } }, { orderBy: { date: 'asc' } })
  if (next) await syncLevelUp(em, exerciseId, String(next.date))
}

/**
 * The value before the first one (what it was at the start): from the exercise's first logged day before date on.
 * Only while there is no value before date; false when nothing was logged before date.
 */
async function settingBefore(em: EntityManager, exerciseId: number, date: string, value: number) {
  if ((await valueBefore(em, exerciseId, date)) !== null) return true
  const first = await em.findOne(SetLog, { exerciseId, setsDone: { $gt: 0 }, date: { $lt: date } }, { orderBy: { date: 'asc' } })
  if (!first) return false
  const today = await em.findOne(SettingChange, { exerciseId, date })
  const todayValue = today ? Number(today.value) : null
  await changeSetting(em, exerciseId, String(first.date), value)
  if (todayValue !== null) await changeSetting(em, exerciseId, date, todayValue) // the same as before it now: no change any more
  return true
}

export function registerSettingRoutes(app: Express) {
  // { value }: the setting from this date on; null: back to the one before. { before } too: what it was until then,
  // from the first logged day on (only when nothing is noted before date yet).
  app.put('/api/days/:date/exercises/:exerciseId/setting', async (req, res) => {
    const { date } = req.params
    const exerciseId = Number(req.params.exerciseId)
    const value = req.body?.value ?? null
    const before = req.body?.before ?? null
    if (!isDate(date)) return res.status(400).json({ error: 'The date is YYYY-MM-DD.' })
    if ((value !== null && !isSettingValue(value)) || (before !== null && !isSettingValue(before)))
      return res.status(400).json({ error: t().training.settingValue })
    const id = rowId(exerciseId)
    if (id === undefined || !(await requestEm().findOne(Exercise, { id }))) return res.status(404).json({ error: t().training.noSuchExercise })
    await requestEm().transactional(async (em) => {
      await changeSetting(em, id, date, value)
      if (before !== null) await settingBefore(em, id, date, before)
    })
    res.status(204).end()
  })
}
