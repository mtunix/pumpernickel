// Waist and neck measurements (optional, about weekly): GET /api/waist, GET/PUT/DELETE /api/waist/:date.
// With both and the profile's height, the US Navy method estimates body fat (men only: for women it needs the hip too).
// The table is the ORM's (orm.ts); the profile and the units it needs are still node:sqlite's (db).
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { profileOn } from './body.ts'
import { isDate } from './diary/diary.ts'
import { DayType, RealType } from './orm-types.ts'
import { requestEm } from './request-em.ts'
import { unitsOf } from './settings.ts'
import { lengthLimits, lengthUnit } from './units.ts'
import { t } from './i18n/index.ts'

// db.ts still makes the table (CREATE TABLE IF NOT EXISTS) as before; the ORM adopts it (orm.ts, migrate).
export const waistSchema = `
  -- One waist measurement per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS waist (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    cm REAL NOT NULL CHECK (cm BETWEEN 30 AND 250)
  ); -- plus neck_cm (see addedColumns in db.ts): optional, measured with the waist
`

export const waistTables = ['waist']

/** One waist measurement per date (with the neck, optional); entering again replaces it. */
export const Waist = defineEntity({
  name: 'Waist',
  tableName: 'waist',
  properties: {
    date: p.type(DayType).primary(), // YYYY-MM-DD
    cm: p.type(RealType),
    neckCm: p.type(RealType).nullable(), // for the Navy body fat estimate
  },
  checks: [
    { name: 'waist_cm_check', expression: 'cm BETWEEN 30 AND 250' },
    { name: 'waist_neck_cm_check', expression: 'neck_cm BETWEEN 20 AND 80' },
  ],
})

type Row = { date: string; cm: number; neckCm: number | null }

/** The measurements from..to (each optional), oldest first. */
async function measurements(em: EntityManager, from?: string, to?: string): Promise<Row[]> {
  const date = { ...(from && { $gte: from }), ...(to && { $lte: to }) }
  const rows = await em.find(Waist, from || to ? { date } : {}, { orderBy: { date: 'asc' } })
  return rows.map(({ date, cm, neckCm }) => ({ date, cm, neckCm: neckCm ?? null }))
}

/** The last measurement on or before date, or null. */
async function lastOnOrBefore(em: EntityManager, date: string): Promise<Row | null> {
  const row = await em.findOne(Waist, { date: { $lte: date } }, { orderBy: { date: 'desc' } })
  return row && { date: row.date, cm: row.cm, neckCm: row.neckCm ?? null }
}

/** Neck changes slowly: a waist without one is paired with the last neck measured on or before its date. */
async function lastNeck(em: EntityManager, date: string) {
  const row = await em.findOne(Waist, { date: { $lte: date }, neckCm: { $ne: null } }, { orderBy: { date: 'desc' } })
  return row && { date: row.date, cm: row.neckCm! }
}

/** Body fat in % by the US Navy method for men (cm), to one decimal; null where it gives no sensible number. */
export function navyBodyFatPct(waistCm: number, neckCm: number, heightCm: number) {
  if (waistCm - neckCm <= 0) return null
  const pct = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450
  return pct > 0 && pct < 75 ? Math.round(pct * 10) / 10 : null
}

export function registerWaistRoutes(app: Express, db: DatabaseSync) {
  async function bodyFatOn(em: EntityManager, row: Row) {
    const neck = row.neckCm ?? (await lastNeck(em, row.date))?.cm
    const profile = profileOn(db, row.date)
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
    const list = []
    for (const row of rows) list.push({ ...row, bodyFatPct: await bodyFatOn(em, row) })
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
      bodyFatPct: last && (await bodyFatOn(em, last)),
    })
  })

  app.put('/api/waist/:date', async (req, res) => {
    const { date } = req.params
    const { cm, neckCm = null } = req.body ?? {}
    const units = unitsOf(db)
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
