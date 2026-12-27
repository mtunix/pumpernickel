// GET /api/energy/:date — everything the Today overview shows: target, eaten, left, macros, week, weight, activities.
import type { Express } from 'express'
import { isDate, weekOf } from '../../shared/dates.ts'
import { weekLine } from '../../shared/day-energy.ts'
import { energyDays } from './day-energy.ts'
import { requestEm } from '../platform/request-em.ts'

export function registerEnergyRoutes(app: Express) {
  app.get('/api/energy/:date', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const { start, end } = weekOf(date)
    const week = await energyDays(requestEm(), start, end)
    const day = week.find((d) => d.date === date)!
    if (!day.ready) {
      const { ready, missing, weight, activities, planned, training } = day
      return res.json({ ready, date, missing, weight, activities, planned, training })
    }

    const weekDays = week.map((d) => ({ date: d.date, target: d.ready ? d.target : null, eaten: d.eaten.kcal }))
    const { profile } = day
    res.json({
      ready: true,
      date,
      profileValidFrom: profile.validFrom,
      weight: day.weight,
      goalWeight: day.goalWeight,
      bmr: day.bmr,
      tdeeSource: day.tdeeSource,
      pal: profile.pal,
      base: day.base,
      usualActivityKcal: day.usualActivityKcal,
      deficit: day.deficit,
      activities: day.activities,
      training: day.training,
      activityKcal: day.activityKcal,
      activityShare: profile.activityShare,
      creditedActivityKcal: day.creditedActivityKcal,
      planned: day.planned,
      plannedKcal: day.plannedKcal,
      creditedPlannedKcal: day.creditedPlannedKcal,
      target: day.target,
      eaten: day.eaten,
      left: day.left,
      macros: day.macros,
      nutrients: day.nutrients,
      week: { start, end, ...weekLine(weekDays) },
      inputs: day.inputs, // for the offline overlay (client/offline/diary-overlay.ts)
    })
  })
}
