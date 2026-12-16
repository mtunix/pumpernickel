// App-wide settings as key/value pairs (values are JSON): whether the first-run setup is done and what the app is
// used for (setup.ts). Also the place for later switches such as units or the food region.
import type { DatabaseSync } from 'node:sqlite'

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
