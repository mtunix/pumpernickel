// Settings as key/value pairs (values are JSON), of two kinds:
// - A person's (user_settings): whether their first-run setup is done and what they use the app for (setup.ts), their
//   unit system, language & format and colour theme (GET/PUT /api/settings, More → Settings). Every key not listed in
//   instanceKeys is a person's.
// - The instance's (instance_settings), the same for everyone: the food country (foods/country-setting.ts, one food
//   import for all), setup_checked (db.ts: the one-time check of the data from before the setup wizard) and
//   instance_setup_done (setup.ts: an admin finished the wizard, its instance's steps included), device_data_owner
//   (db.ts: the account whose is what a device kept from before there were accounts), oidc_state_key (auth/oidc.ts: the
//   key that signs the cookie of a sign-in with the OIDC provider; made once, never shown, exported or logged) and
//   passkey_flow_key (auth/passkeys.ts: the same for a passkey's flow).
import type { Express } from 'express'
import { isLanguageSetting, type LanguageSetting } from '../../shared/locale.ts'
import { owner } from '../platform/owner.ts'
import { requestEm } from '../platform/request-em.ts'
import { defaultThemeId, isThemeId } from '../../shared/theme.ts'
import { isUnitSystem, type UnitSystem } from '../../shared/units.ts'
import { defineEntity, p, type EntityManager } from '@mikro-orm/core'

/** A person's setting: its value as JSON text, parsed by getSetting. */
export const UserSetting = defineEntity({
  name: 'UserSetting',
  tableName: 'user_settings',
  properties: {
    userId: () => owner().primary(),
    key: p.text().primary(),
    value: p.text(), // JSON
  },
})

/** A setting of the instance, everyone's: its value as JSON text, parsed by getInstanceSetting. */
export const InstanceSetting = defineEntity({
  name: 'InstanceSetting',
  tableName: 'instance_settings',
  properties: {
    key: p.text().primary(),
    value: p.text(), // JSON
  },
})

/** The keys of the instance's settings (the migration that split app_settings moved them there). */
export const instanceKeys = ['food_country', 'setup_checked', 'instance_setup_done', 'device_data_owner', 'oidc_state_key', 'passkey_flow_key'] as const
export type InstanceKey = (typeof instanceKeys)[number]

/** In the export as app_settings: the name of the table before it was split (export.ts). */
export const settingsTables = ['user_settings']

/** The person's setting (em's person), or undefined when they never set it. */
export async function getSetting<T>(em: EntityManager, key: string): Promise<T | undefined> {
  const row = await em.findOne(UserSetting, { key })
  return row ? (JSON.parse(row.value) as T) : undefined
}

/** Stores the person's setting (em's person). */
export async function setSetting(em: EntityManager, key: string, value: unknown) {
  await em.upsert(UserSetting, { key, value: JSON.stringify(value) })
}

/** The instance's setting, or undefined when it was never set. */
export async function getInstanceSetting<T>(em: EntityManager, key: InstanceKey): Promise<T | undefined> {
  const row = await em.findOne(InstanceSetting, { key })
  return row ? (JSON.parse(row.value) as T) : undefined
}

export async function setInstanceSetting(em: EntityManager, key: InstanceKey, value: unknown) {
  await em.upsert(InstanceSetting, { key, value: JSON.stringify(value) })
}

/** The unit system the app shows (stored values are always metric, see shared/units.ts); 'metric' until changed. */
export async function unitsOf(em: EntityManager): Promise<UnitSystem> {
  const units = await getSetting<unknown>(em, 'units')
  return isUnitSystem(units) ? units : 'metric'
}

/** The language & format (shared/locale.ts); 'auto' (the browser's, or the request's Accept-Language) until changed. */
export async function languageSettingOf(em: EntityManager): Promise<LanguageSetting> {
  const language = await getSetting<unknown>(em, 'language')
  return isLanguageSetting(language) ? language : 'auto'
}

/** The colour theme (shared/theme.ts): the id of one of the client's themes; the default theme until changed. */
export async function themeOf(em: EntityManager): Promise<string> {
  const theme = await getSetting<unknown>(em, 'theme')
  return isThemeId(theme) ? theme : defaultThemeId
}

/** The settings of More → Settings, as GET/PUT /api/settings send them. */
const settings = async (em: EntityManager) => ({ units: await unitsOf(em), language: await languageSettingOf(em), theme: await themeOf(em) })

export type SettingsOptions = {
  /** Told the language & format whenever it is stored (main.ts keeps the food import's language with it). */
  languageChanged?: (setting: LanguageSetting) => void
}

export function registerAppSettingsRoutes(app: Express, options: SettingsOptions = {}) {
  app.get('/api/settings', async (_req, res) => {
    res.json(await settings(requestEm()))
  })

  // Takes the settings to change: { units: 'metric' | 'imperial', language: 'auto' | 'en-GB' | 'en-US' | 'de-DE',
  // theme: a theme id }.
  app.put('/api/settings', async (req, res) => {
    const { units, language, theme } = req.body ?? {}
    if (units !== undefined && !isUnitSystem(units)) return res.status(400).json({ error: 'units is metric or imperial.' })
    if (language !== undefined && !isLanguageSetting(language)) return res.status(400).json({ error: 'language is auto, en-GB, en-US or de-DE.' })
    if (theme !== undefined && !isThemeId(theme)) return res.status(400).json({ error: 'theme is a theme id: lower-case letters, digits and "-".' })
    const em = requestEm()
    if (units !== undefined) await setSetting(em, 'units', units)
    if (language !== undefined) {
      await setSetting(em, 'language', language)
      options.languageChanged?.(language)
    }
    if (theme !== undefined) await setSetting(em, 'theme', theme)
    res.json(await settings(em))
  })
}
