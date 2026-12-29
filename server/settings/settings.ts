// Settings as key/value pairs (values are JSON), of two kinds:
// - A person's (user_settings): whether their first-run setup is done and what they use the app for (setup/setup.ts),
//   their unit system, language & format, colour theme, rest timer and how often they measure the waist (GET/PUT
//   /api/settings, More → Settings) and how
//   the sets of secondary muscle groups count and what equipment they usually have (the same route, More → Plan and
//   Exercises); and the skills they follow (training/skills.ts). Every key not listed in instanceKeys is a person's.
// - The instance's (instance_settings), the same for everyone: the food country (food-data/country.ts, one food import
//   for all), setup_checked (db.ts: the one-time check of the data from before the setup wizard) and
//   instance_setup_done (setup/setup.ts: an admin finished the wizard, its instance's steps included),
//   device_data_owner (db.ts: the account whose is what a device kept from before there were accounts), oidc_state_key
//   (auth/oidc.ts: the key that signs the cookie of a sign-in with the OIDC provider; made once, never shown, exported
//   or logged), passkey_flow_key (auth/passkeys.ts: the same for a passkey's flow) and backed_up_at (when the last backup
//   was made in the app without a server: standalone/backup.ts).
// The tables are in entities.ts, GET/PUT /api/settings in settings.routes.ts.
import { isLanguageSetting, type LanguageSetting } from '../../shared/locale.ts'
import { defaultThemeId, isThemeId } from '../../shared/theme.ts'
import { isSecondarySets, type SecondarySets } from '../../shared/training/week.ts'
import { type Equipment, isEquipmentList } from '../../shared/training/starter/equipment.ts'
import { isUnitSystem, type UnitSystem } from '../../shared/units.ts'
import { defaultRestTimer, isRestTimer, type RestTimer } from '../../shared/training/rest.ts'
import { defaultWaistEvery, isWaistEvery, type WaistEvery } from '../../shared/waist.ts'
import type { EntityManager } from '@mikro-orm/core'
import { InstanceSetting, UserSetting } from './entities.ts'

/** The keys of the instance's settings (the migration that split app_settings moved them there). */
export const instanceKeys = [
  'food_country',
  'setup_checked',
  'instance_setup_done',
  'device_data_owner',
  'oidc_state_key',
  'passkey_flow_key',
  'backed_up_at',
] as const
export type InstanceKey = (typeof instanceKeys)[number]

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

/** Adds the instance's setting; throws when it is set already (setInstanceSetting replaces it). */
export async function insertInstanceSetting(em: EntityManager, key: InstanceKey, value: unknown) {
  await em.insert(InstanceSetting, { key, value: JSON.stringify(value) })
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

/** The rest timer after a set (shared/training/rest.ts): silent until changed. */
export async function restTimerOf(em: EntityManager): Promise<RestTimer> {
  const restTimer = await getSetting<unknown>(em, 'rest_timer')
  return isRestTimer(restTimer) ? restTimer : defaultRestTimer
}

/** Every how many days Today asks for the waist (shared/waist.ts), null: never; every week until changed. */
export async function waistEveryOf(em: EntityManager): Promise<WaistEvery> {
  const every = await getSetting<unknown>(em, 'waist_every')
  return isWaistEvery(every) ? every : defaultWaistEvery
}

/** What a set counts for the muscle groups that only help (shared/training/week.ts); 'full' until changed. */
export async function secondarySetsOf(em: EntityManager): Promise<SecondarySets> {
  const counting = await getSetting<unknown>(em, 'secondary_sets')
  return isSecondarySets(counting) ? counting : 'full'
}

/** The equipment the person usually has (shared/training/starter/equipment.ts); null, until changed: everything. */
export async function usualKitOf(em: EntityManager): Promise<Equipment[] | null> {
  const kit = await getSetting<unknown>(em, 'equipment')
  return isEquipmentList(kit) ? kit : null
}
