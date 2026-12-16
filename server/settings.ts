// App-wide settings as key/value pairs (values are JSON): whether the first-run setup is done and what the app is
// used for (setup.ts), the unit system, the language & format and the colour theme (GET/PUT /api/settings, More →
// Settings). Also the
// place for later switches such as the food region.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { isLanguageSetting, type LanguageSetting } from './locale.ts'
import { defaultThemeId, isThemeId } from './theme.ts'
import { isUnitSystem, type UnitSystem } from './units.ts'
import { defineEntity, p } from '@mikro-orm/core'

/** An app-wide setting: its value as JSON text, parsed by getSetting. */
export const AppSetting = defineEntity({
  name: 'AppSetting',
  tableName: 'app_settings',
  properties: {
    key: p.text().primary(),
    value: p.text(), // JSON
  },
})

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

/** The language & format (locale.ts); 'auto' (the browser's, or the request's Accept-Language) until changed. */
export const languageSettingOf = (db: DatabaseSync): LanguageSetting => {
  const language = getSetting<unknown>(db, 'language')
  return isLanguageSetting(language) ? language : 'auto'
}

/** The colour theme (theme.ts): the id of one of the client's themes; the default theme until changed. */
export const themeOf = (db: DatabaseSync): string => {
  const theme = getSetting<unknown>(db, 'theme')
  return isThemeId(theme) ? theme : defaultThemeId
}

/** The settings of More → Settings, as GET/PUT /api/settings send them. */
const settings = (db: DatabaseSync) => ({ units: unitsOf(db), language: languageSettingOf(db), theme: themeOf(db) })

export function registerAppSettingsRoutes(app: Express, db: DatabaseSync) {
  app.get('/api/settings', (_req, res) => {
    res.json(settings(db))
  })

  // Takes the settings to change: { units: 'metric' | 'imperial', language: 'auto' | 'en-GB' | 'en-US' | 'de-DE',
  // theme: a theme id }.
  app.put('/api/settings', (req, res) => {
    const { units, language, theme } = req.body ?? {}
    if (units !== undefined && !isUnitSystem(units)) return res.status(400).json({ error: 'units is metric or imperial.' })
    if (language !== undefined && !isLanguageSetting(language))
      return res.status(400).json({ error: 'language is auto, en-GB, en-US or de-DE.' })
    if (theme !== undefined && !isThemeId(theme))
      return res.status(400).json({ error: 'theme is a theme id: lower-case letters, digits and "-".' })
    if (units !== undefined) setSetting(db, 'units', units)
    if (language !== undefined) setSetting(db, 'language', language)
    if (theme !== undefined) setSetting(db, 'theme', theme)
    res.json(settings(db))
  })
}
