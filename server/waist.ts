// Waist and neck measurements (optional, about weekly): GET /api/waist, GET/PUT/DELETE /api/waist/:date.
// With both and the profile's height, the US Navy method estimates body fat (men only: for women it needs the hip too).
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { profileOn } from './body.ts'
import { isDate } from './diary/diary.ts'
import { unitsOf } from './settings.ts'
import { lengthLimits, lengthUnit } from './units.ts'
import { t } from './i18n/index.ts'

export const waistSchema = `
  -- One waist measurement per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS waist (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    cm REAL NOT NULL CHECK (cm BETWEEN 30 AND 250)
  ); -- plus neck_cm (see addedColumns in db.ts): optional, measured with the waist
`

export const waistTables = ['waist']

/** Body fat in % by the US Navy method for men (cm), to one decimal; null where it gives no sensible number. */
export function navyBodyFatPct(waistCm: number, neckCm: number, heightCm: number) {
  if (waistCm - neckCm <= 0) return null
  const pct = 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450
  return pct > 0 && pct < 75 ? Math.round(pct * 10) / 10 : null
}

type Row = { date: string; cm: number; neckCm: number | null }

export function registerWaistRoutes(app: Express, db: DatabaseSync) {
  const columns = 'date, cm, neck_cm AS neckCm'
  // Neck changes slowly: a waist without one is paired with the last neck measured on or before its date.
  const lastNeck = db.prepare('SELECT date, neck_cm AS cm FROM waist WHERE date <= ? AND neck_cm IS NOT NULL ORDER BY date DESC LIMIT 1')

  function bodyFatOn(row: Row) {
    const neck = row.neckCm ?? (lastNeck.get(row.date)?.cm as number | undefined)
    const profile = profileOn(db, row.date)
    if (neck === undefined || profile?.sex !== 'male') return null
    return navyBodyFatPct(row.cm, neck, profile.heightCm)
  }

  // Measurements ?from..?to (default: all), oldest first.
  app.get('/api/waist', (req, res) => {
    const from = String(req.query.from ?? '0000-01-01')
    const to = String(req.query.to ?? '9999-12-31')
    const rows = db.prepare(`SELECT ${columns} FROM waist WHERE date BETWEEN ? AND ? ORDER BY date`).all(from, to) as Row[]
    res.json(rows.map((row) => ({ ...row, bodyFatPct: bodyFatOn(row) })))
  })

  // The measurement on :date (or null), the last one on or before it, the last neck and the body fat of the last one.
  app.get('/api/waist/:date', (req, res) => {
    const { date } = req.params
    const last = (db.prepare(`SELECT ${columns} FROM waist WHERE date <= ? ORDER BY date DESC LIMIT 1`).get(date) ?? null) as Row | null
    const on = last?.date === date ? last : null
    res.json({
      date,
      cm: on?.cm ?? null,
      neckCm: on?.neckCm ?? null,
      last: last && { date: last.date, cm: last.cm },
      lastNeck: lastNeck.get(date) ?? null,
      bodyFatPct: last && bodyFatOn(last),
    })
  })

  app.put('/api/waist/:date', (req, res) => {
    const { date } = req.params
    const { cm, neckCm = null } = req.body ?? {}
    const units = unitsOf(db)
    const unit = units === 'imperial' ? t().waist.inches : lengthUnit(units) // "in in" would read oddly
    if (!isDate(date) || typeof cm !== 'number' || !(cm >= 30 && cm <= 250))
      return res.status(400).json({ error: t().waist.waist(unit, lengthLimits(30, 250, units)) })
    if (neckCm !== null && (typeof neckCm !== 'number' || !(neckCm >= 20 && neckCm <= 80)))
      return res.status(400).json({ error: t().waist.neck(unit, lengthLimits(20, 80, units)) })
    db.prepare(
      'INSERT INTO waist (date, cm, neck_cm) VALUES (?, ?, ?) ON CONFLICT (date) DO UPDATE SET cm = excluded.cm, neck_cm = excluded.neck_cm',
    ).run(date, cm, neckCm)
    res.json({ date, cm, neckCm })
  })

  app.delete('/api/waist/:date', (req, res) => {
    db.prepare('DELETE FROM waist WHERE date = ?').run(req.params.date)
    res.status(204).end()
  })
}
