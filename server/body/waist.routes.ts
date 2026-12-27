// GET /api/waist, GET/PUT/DELETE /api/waist/:date: the waist and neck measurements, with the body fat of each where
// it can be estimated (waist.ts reads them and has the formula).
import type { EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import { profileVersions, type Profile } from './profile.ts'
import { isDate } from '../../shared/dates.ts'
import { versionOn } from '../../shared/profile.ts'
import { requestEm } from '../platform/request-em.ts'
import { unitsOf } from '../settings/index.ts'
import { lengthLimits, lengthUnit } from '../../shared/units.ts'
import { t } from '../../shared/i18n/index.ts'
import { Waist } from './entities.ts'
import { lastNeck, lastOnOrBefore, measurements, navyBodyFatPct, type Row } from './waist.ts'

export function registerWaistRoutes(app: Express) {
  /** versions: all profile versions (profileVersions), read once per request. */
  async function bodyFatOn(em: EntityManager, row: Row, versions: Profile[]) {
    const neck = row.neckCm ?? (await lastNeck(em, row.date))?.cm
    const profile = versionOn(versions, row.date)
    if (neck === undefined || profile?.sex !== 'male') return null
    return navyBodyFatPct(row.cm, neck, profile.heightCm)
  }

  // Measurements ?from..?to (default: all), oldest first.
  app.get('/api/waist', async (req, res) => {
    // Not just any text as before: Postgres compares dates, not strings. The app only ever sends dates.
    const [from, to] = [req.query.from, req.query.to].map((bound) => (bound === undefined || isDate(bound) ? bound : null))
    if (from === null || to === null) return res.status(400).json({ error: 'from and to must be dates (YYYY-MM-DD).' })
    const em = requestEm()
    const rows = await measurements(em, from, to)
    const versions = await profileVersions(em)
    const list = []
    for (const row of rows) list.push({ ...row, bodyFatPct: await bodyFatOn(em, row, versions) })
    res.json(list)
  })

  // The measurement on :date (or null), the last one on or before it, the last neck and the body fat of the last one.
  app.get('/api/waist/:date', async (req, res) => {
    const { date } = req.params
    if (!isDate(date)) return res.status(400).json({ error: 'The date must be YYYY-MM-DD.' })
    const em = requestEm()
    const last = await lastOnOrBefore(em, date)
    const on = last?.date === date ? last : null
    res.json({
      date,
      cm: on?.cm ?? null,
      neckCm: on?.neckCm ?? null,
      last: last && { date: last.date, cm: last.cm },
      lastNeck: await lastNeck(em, date),
      bodyFatPct: last && (await bodyFatOn(em, last, await profileVersions(em))),
    })
  })

  app.put('/api/waist/:date', async (req, res) => {
    const { date } = req.params
    const { cm, neckCm = null } = req.body ?? {}
    const units = await unitsOf(requestEm())
    const unit = units === 'imperial' ? t().waist.inches : lengthUnit(units) // "in in" would read oddly
    if (!isDate(date) || typeof cm !== 'number' || !(cm >= 30 && cm <= 250))
      return res.status(400).json({ error: t().waist.waist(unit, lengthLimits(30, 250, units)) })
    if (neckCm !== null && (typeof neckCm !== 'number' || !(neckCm >= 20 && neckCm <= 80)))
      return res.status(400).json({ error: t().waist.neck(unit, lengthLimits(20, 80, units)) })
    await requestEm().upsert(Waist, { date, cm, neckCm })
    res.json({ date, cm, neckCm })
  })

  app.delete('/api/waist/:date', async (req, res) => {
    // Only real dates are stored, so nothing else can be there; Postgres would refuse it or take 'today' for a date.
    if (isDate(req.params.date)) await requestEm().nativeDelete(Waist, { date: req.params.date })
    res.status(204).end()
  })
}
