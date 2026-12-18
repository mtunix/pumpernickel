// What other features use of the settings: a person's and the instance's settings, the units, and messages in the
// stored language. InstanceSetting is here only while auth/sealed.ts writes the table itself.
export { InstanceSetting, settingsTables } from './entities.ts'
export { getInstanceSetting, getSetting, setInstanceSetting, setSetting, unitsOf } from './settings.ts'
export type { InstanceKey } from './settings.ts'
export { storedLocale, withLocale } from './request-locale.ts'
