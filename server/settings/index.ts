// What other features use of the settings: a person's and the instance's settings (and adding one of the instance's,
// auth's flow keys), the units, how the sets of secondary muscle groups count, messages in the stored language and the list of tables the export takes.
export { settingsTables } from './entities.ts'
export { getInstanceSetting, getSetting, insertInstanceSetting, secondarySetsOf, setInstanceSetting, setSetting, unitsOf } from './settings.ts'
export type { InstanceKey } from './settings.ts'
export { storedLocale, withLocale } from './request-locale.ts'
