// Waist measurements (optional, about weekly): GET /api/waist, GET/PUT/DELETE /api/waist/:date.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { isDate } from './diary/diary.ts'

export const waistSchema = `
  -- One waist measurement per date; entering again replaces it.
  CREATE TABLE IF NOT EXISTS waist (
    date TEXT PRIMARY KEY, -- YYYY-MM-DD
    cm REAL NOT NULL CHECK (cm BETWEEN 30 AND 250)
  );
`

export const waistTables = ['waist']

export function registerWaistRoutes(app: Express, db: DatabaseSync) {
  // Measurements ?from..?to (default: all), oldest first.
  app.get('/api/waist', (req, res) => {
    const from = String(req.query.from ?? '0000-01-01')
    const to = String(req.query.to ?? '9999-12-31')
    res.json(db.prepare('SELECT date, cm FROM waist WHERE date BETWEEN ? AND ? ORDER BY date').all(from, to))
  })

  // The measurement on :date (or null) and the last one on or before it.
  app.get('/api/waist/:date', (req, res) => {
    const { date } = req.params
    const last = db.prepare('SELECT date, cm FROM waist WHERE date <= ? ORDER BY date DESC LIMIT 1').get(date) ?? null
    res.json({ date, cm: last?.date === date ? last.cm : null, last })
  })

  app.put('/api/waist/:date', (req, res) => {
    const { date } = req.params
    const { cm } = req.body ?? {}
    if (!isDate(date) || typeof cm !== 'number' || !(cm >= 30 && cm <= 250)) return res.status(400).json({ error: 'Enter the waist in cm (30–250).' })
    db.prepare('INSERT INTO waist (date, cm) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET cm = excluded.cm').run(date, cm)
    res.json({ date, cm })
  })

  app.delete('/api/waist/:date', (req, res) => {
    db.prepare('DELETE FROM waist WHERE date = ?').run(req.params.date)
    res.status(204).end()
  })
}
