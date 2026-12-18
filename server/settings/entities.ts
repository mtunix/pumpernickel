// The settings' tables (settings.ts reads and writes them): a person's settings in user_settings, the instance's in
// instance_settings, each a key and its value as JSON text.
import { defineEntity, p } from '@mikro-orm/core'
import { owner } from '../platform/owner.ts'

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

/** In the export as app_settings: the name of the table before it was split (export.ts). */
export const settingsTables = ['user_settings']
