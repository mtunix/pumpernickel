// What other features use of the settings: a person's and the instance's settings (and adding one of the instance's,
// auth's flow keys), the units, and messages in the stored language. InstanceSetting is here only while auth/sealed.ts
// writes the table itself.
export { InstanceSetting, settingsTables } from './entities.ts'
export { getInstanceSetting, getSetting, insertInstanceSetting, setInstanceSetting, setSetting, unitsOf } from './settings.ts'
export type { InstanceKey } from './settings.ts'
export { storedLocale, withLocale } from './request-locale.ts'
