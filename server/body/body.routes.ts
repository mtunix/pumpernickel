// Profile & goal settings, and the weigh-in routes: GET/PUT /api/profile, /api/weights, /api/weight/:date (the
// profile versions are profile.ts's, the weigh-ins weight.ts's).
import type { Express } from 'express'
import { addDays, isDate, localDate } from '../../shared/dates.ts'
import { unitsOf } from '../settings/index.ts'
import { weightLimits } from '../../shared/units.ts'
import { requestEm } from '../platform/request-em.ts'
import { deleteWeighIn, loadWeightLog, putWeighIn } from './weight.ts'
import { t } from '../../shared/i18n/index.ts'
import { profileDefaults, profileOn, profileVersions, saveProfile, weightRange } from './profile.ts'

export function registerBodyRoutes(app: Express) {
  app.get('/api/profile/defaults', (_req, res) => {
    res.json(profileDefaults)
  })

  // The profile in force on ?date (default: today), or null before it was filled in.
  app.get('/api/profile', async (req, res) => {
    res.json((await profileOn(requestEm(), String(req.query.date ?? localDate()))) ?? null)
  })

  app.get('/api/profile/versions', async (_req, res) => {
    res.json(await profileVersions(requestEm()))
  })

  // Saves all settings as the version starting on validFrom (replacing one that starts that day). Omitted settings take the defaults.
  app.put('/api/profile', async (req, res) => {
    const saved = await saveProfile(requestEm(), req.body)
    if ('error' in saved) return res.status(400).json(saved)
    res.json(saved)
  })

  // Weigh-ins from..to and the 7-day average on each of those dates that has weigh-ins in its window; with creatine
  // logged and holding water somewhere in the range, also those averages without the water (withoutWater).
  app.get('/api/weights', async (req, res) => {
    const { from, to } = req.query
    if (!isDate(from) || !isDate(to) || from > to || from < addDays(to, -3700))
      return res.status(400).json({ error: 'Send ?from= and ?to= (YYYY-MM-DD, at most 10 years).' })
    const log = await loadWeightLog(requestEm())
    const averages = log.averages(from, to)
    const withoutWater = log.water.tracked ? log.averagesWithoutWater(from, to) : []
    const holdsWater = withoutWater.some((row, i) => averages[i].kg - row.kg >= 0.05)
    res.json({ weighIns: log.weighIns(from, to), averages, ...(holdsWater && { withoutWater }) })
  })

  app.put('/api/weights/:date', async (req, res) => {
    const { date } = req.params
    const { kg } = req.body
    if (!isDate(date) || typeof kg !== 'number' || !(kg >= weightRange.min && kg <= weightRange.max))
      return res.status(400).json({ error: t().body.weight(weightLimits(weightRange.min, weightRange.max, await unitsOf(requestEm()))) })
    await putWeighIn(requestEm(), date, kg)
    res.json({ date, kg })
  })

  app.delete('/api/weights/:date', async (req, res) => {
    // Only real dates are stored, so nothing else can be there; Postgres would refuse it or take 'today' for a date.
    if (isDate(req.params.date)) await deleteWeighIn(requestEm(), req.params.date)
    res.status(204).end()
  })

  // The current (7-day) weight on :date, or null before the first weigh-in.
  app.get('/api/weight/:date', async (req, res) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    res.json((await loadWeightLog(requestEm())).current(req.params.date) ?? null)
  })
}
