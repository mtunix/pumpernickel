// The adaptive TDEE's routes (adaptive.ts works the estimate out): GET /api/adaptive-tdee/:date, and accepting it or
// going back to the formula as a new profile version, POST /api/adaptive-tdee/:date/accept and
// POST /api/adaptive-tdee/:date/formula.
import type { Express } from 'express'
import { profileOn, saveProfile } from '../body/index.ts'
import { isDate } from '../../shared/dates.ts'
import { requestEm } from '../platform/request-em.ts'
import { t } from '../../shared/i18n/index.ts'
import { adaptiveSummary } from './adaptive.ts'

export function registerAdaptiveRoutes(app: Express) {
  // Every route here takes a date.
  app.use('/api/adaptive-tdee/:date', (req, res, next) => {
    if (!isDate(req.params.date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    next()
  })

  app.get('/api/adaptive-tdee/:date', async (req, res) => {
    res.json(await adaptiveSummary(requestEm(), req.params.date))
  })

  /** Saves a copy of the settings in force on :date as a new version from :date, with the changes given. */
  async function newVersion(date: string, changes: Record<string, unknown>) {
    const em = requestEm()
    const profile = await profileOn(em, date)
    if (!profile) return { error: t().adaptive.profileFirst }
    return saveProfile(em, { ...profile, ...changes, validFrom: date })
  }

  // "Use this estimate": from :date the base is adaptiveBase of the estimate (worked out again here, never taken from
  // the client).
  app.post('/api/adaptive-tdee/:date/accept', async (req, res) => {
    const { date } = req.params
    const { estimate } = await adaptiveSummary(requestEm(), date)
    if (estimate.tdee === null) return res.status(400).json({ error: t().adaptive.noEstimate })
    const saved = await newVersion(date, { tdeeMode: 'adaptive', adaptiveBaseKcal: estimate.tdee, adaptiveActivityKcal: estimate.meanActivityKcal })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(await adaptiveSummary(requestEm(), date))
  })

  // "Back to formula": from :date the base is BMR × PAL again (the accepted value stays stored on the version).
  app.post('/api/adaptive-tdee/:date/formula', async (req, res) => {
    const saved = await newVersion(req.params.date, { tdeeMode: 'formula' })
    if ('error' in saved) return res.status(400).json(saved)
    res.json(await adaptiveSummary(requestEm(), req.params.date))
  })
}
