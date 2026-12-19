// The nutrition history's and the weekly check-in's routes (nutrition-history.ts puts them together):
// GET /api/nutrition-history?from&to, GET /api/check-in/:date.
import type { Express } from 'express'
import { addDays, isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { t } from '../../shared/i18n/index.ts'
import { checkIn, nutritionHistory } from './nutrition-history.ts'

export function registerNutritionHistoryRoutes(app: Express) {
  app.get('/api/nutrition-history', async (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD).' })
    if (from < addDays(to, -370)) return res.status(400).json({ error: t().nutritionHistory.atMostAYear })
    res.json(await nutritionHistory(requestEm(), from, to))
  })

  app.get('/api/check-in/:date', async (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json(await checkIn(requestEm(), req.params.date))
  })
}
