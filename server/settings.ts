// App-wide settings as key/value pairs (values are JSON): whether the first-run setup is done and what the app is
// used for (setup.ts), the unit system, the language & format and the colour theme (GET/PUT /api/settings, More →
// Settings). Also the
// place for later switches such as the food region.
import type { Express } from 'express'
import type { DatabaseSync } from 'node:sqlite'
import { isLanguageSetting, type LanguageSetting } from './locale.ts'
import { requestEm } from './request-em.ts'
import { defaultThemeId, isThemeId } from './theme.ts'
import { isUnitSystem, type UnitSystem } from './units.ts'
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'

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
export async function getSetting<T>(em: EntityManager, key: string): Promise<T | undefined> {
  const row = await em.findOne(AppSetting, { key })
  return row ? (JSON.parse(row.value) as T) : undefined
}

export async function setSetting(em: EntityManager, key: string, value: unknown) {
  await em.upsert(AppSetting, { key, value: JSON.stringify(value) })
}

// TEMP(orm-port 1b): sync variants for db.ts, setup.ts and foods/country-setting.ts, removed when they are ported
export function getSettingSync<T>(db: DatabaseSync, key: string): T | undefined {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)
  return row ? (JSON.parse(String(row.value)) as T) : undefined
}

// TEMP(orm-port 1b): sync variant for db.ts, setup.ts and foods/country-setting.ts, removed when they are ported
export function setSettingSync(db: DatabaseSync, key: string, value: unknown) {
  db.prepare(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  ).run(key, JSON.stringify(value))
}

/** The unit system the app shows (stored values are always metric, see units.ts); 'metric' until changed. */
export async function unitsOf(em: EntityManager): Promise<UnitSystem> {
  const units = await getSetting<unknown>(em, 'units')
  return isUnitSystem(units) ? units : 'metric'
}

// TEMP(orm-port 1b): sync variant for body.ts and supplements.ts, removed when they are ported
export function unitsOfSync(db: DatabaseSync): UnitSystem {
  const units = getSettingSync<unknown>(db, 'units')
  return isUnitSystem(units) ? units : 'metric'
}

/** The language & format (locale.ts); 'auto' (the browser's, or the request's Accept-Language) until changed. */
export async function languageSettingOf(em: EntityManager): Promise<LanguageSetting> {
  const language = await getSetting<unknown>(em, 'language')
  return isLanguageSetting(language) ? language : 'auto'
}

/** The colour theme (theme.ts): the id of one of the client's themes; the default theme until changed. */
export async function themeOf(em: EntityManager): Promise<string> {
  const theme = await getSetting<unknown>(em, 'theme')
  return isThemeId(theme) ? theme : defaultThemeId
}

/** The settings of More → Settings, as GET/PUT /api/settings send them. */
const settings = async (em: EntityManager) => ({ units: await unitsOf(em), language: await languageSettingOf(em), theme: await themeOf(em) })

export function registerAppSettingsRoutes(app: Express) {
  app.get('/api/settings', async (_req, res) => {
    res.json(await settings(requestEm()))
  })

  // Takes the settings to change: { units: 'metric' | 'imperial', language: 'auto' | 'en-GB' | 'en-US' | 'de-DE',
  // theme: a theme id }.
  app.put('/api/settings', async (req, res) => {
    const { units, language, theme } = req.body ?? {}
    if (units !== undefined && !isUnitSystem(units)) return res.status(400).json({ error: 'units is metric or imperial.' })
    if (language !== undefined && !isLanguageSetting(language))
      return res.status(400).json({ error: 'language is auto, en-GB, en-US or de-DE.' })
    if (theme !== undefined && !isThemeId(theme))
      return res.status(400).json({ error: 'theme is a theme id: lower-case letters, digits and "-".' })
    const em = requestEm()
    if (units !== undefined) await setSetting(em, 'units', units)
    if (language !== undefined) await setSetting(em, 'language', language)
    if (theme !== undefined) await setSetting(em, 'theme', theme)
    res.json(await settings(em))
  })
}
