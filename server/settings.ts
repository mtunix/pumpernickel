// App-wide settings as key/value pairs (values are JSON): whether the first-run setup is done and what the app is
// used for (setup.ts), and the unit system (GET/PUT /api/settings, More → Settings). Also the place for later
// switches such as the food region.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { isUnitSystem, type UnitSystem } from './units.ts'

export const settingsSchema = `
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL -- JSON
  );
`

export const settingsTables = ['app_settings']

/** The setting's value, or undefined when it was never set. */
export function getSetting<T>(db: DatabaseSync, key: string): T | undefined {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)
  return row ? (JSON.parse(String(row.value)) as T) : undefined
}

export function setSetting(db: DatabaseSync, key: string, value: unknown) {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(key, JSON.stringify(value))
}

/** The unit system the app shows (stored values are always metric, see units.ts); 'metric' until changed. */
export const unitsOf = (db: DatabaseSync): UnitSystem => {
  const units = getSetting<unknown>(db, 'units')
  return isUnitSystem(units) ? units : 'metric'
}

/** The settings of More → Settings, as GET/PUT /api/settings send them. */
const settings = (db: DatabaseSync) => ({ units: unitsOf(db) })

export function registerAppSettingsRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/settings', (_req, res) => {
    res.json(settings(db))
  })

  // Takes the settings to change: { units: 'metric' | 'imperial' }.
  app.put('/api/settings', (req, res) => {
    const { units } = req.body ?? {}
    if (units !== undefined && !isUnitSystem(units)) return res.status(400).json({ error: 'units is metric or imperial.' })
    if (units !== undefined) setSetting(db, 'units', units)
    res.json(settings(db))
  })
}
