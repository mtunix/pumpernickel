// The reminders' tables: each person's ntfy settings and the reminders sent. reminders.ts reads and writes them;
// reminderTables says which of them the export holds (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/**
 * One row per person (user_id unique): their ntfy settings. Times are local "HH:MM" (TZ of the server); NULL switches
 * that reminder off. id is the row's number, nothing refers to it (the first user's row, from before there were
 * people, is id 1).
 */
export const ReminderSettings = defineEntity({
  name: 'ReminderSettings',
  tableName: 'reminder_settings',
  properties: {
    id: p.integer().primary().autoincrement(),
    enabled: p.type(FlagType).default(0),
    serverUrl: p.text().nullable(), // NULL = NTFY_URL from the environment
    topic: p.text().default('training'),
    weighInBy: p.text().nullable().default('10:00'),
    loggedBy: p.text().nullable().default('20:00'),
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'reminder_settings_user_unique', properties: ['userId'] }],
})

/** Reminders sent, so each goes out at most once a day. */
export const ReminderSent = defineEntity({
  name: 'ReminderSent',
  tableName: 'reminders_sent',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD, local
    kind: p.text().primary(), // 'weighIn' or 'logged'
    sentAt: p.text(), // ISO timestamp
  },
  checks: [{ name: 'reminders_sent_kind_check', expression: "kind IN ('weighIn', 'logged')" }],
})

export const reminderTables = ['reminder_settings', 'reminders_sent']
