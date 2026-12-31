// PUT /api/days/:date/exercises/:exerciseId/setting: an exercise's setting from a date on, and what it was before
// (setting.ts keeps the changes and their level-ups).
import type { Express } from 'express'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { isSettingValue } from '../../shared/training/rules.ts'
import { t } from '../../shared/i18n/index.ts'
import { hasExercise } from './exercises.ts'
import { noteSetting } from './setting.ts'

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
    const em = requestEm()
    if (!(await hasExercise(em, exerciseId))) return res.status(404).json({ error: t().training.noSuchExercise })
    await noteSetting(em, exerciseId, date, value, before)
    res.status(204).end()
  })
}
