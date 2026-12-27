// The supplements' tables: the supplements, their intakes per date, the times of day with a reminder and the
// reminders sent. supplements.ts, intake.ts and slots.ts read and write them; supplementTables says which of them the
// export holds (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, RealType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/** The CHECK of a slot column: supplementSlots (shared/supplements.ts), written out as the migrations have it. */
const slotCheck = "slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')"

/** A supplement: its usual dose (a tick on Today logs it) and, for creatine, the water it holds. */
export const Supplement = defineEntity({
  name: 'Supplement',
  tableName: 'supplements',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    dose: p.type(RealType), // the usual amount, in unit; a tick on Today logs this
    unit: p.text(),
    waterKg: p.type(RealType).nullable(), // creatine: kg of water held with full stores; NULL = holds none
    archived: p.type(FlagType).default(0), // off Today; its intakes stay (and still count for the water)
    position: p.integer().default(0),
    step: p.type(RealType).nullable(), // amount one tap on Today adds; NULL = the whole dose
    slot: p.text().default('any'), // the time of day it is taken: supplementSlots
    schedule: p.text().default('daily'), // how often: daily, optional (as needed), training (days), weekdays
    weekdays: p.integer().nullable(), // schedule weekdays: bit 1 = Monday … 64 = Sunday (schedule.ts); else NULL
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'supplements_name_unique', properties: ['userId', 'name'] }],
  checks: [
    { name: 'supplements_name_check', expression: "trim(name) <> ''" },
    { name: 'supplements_dose_check', expression: 'dose > 0' },
    { name: 'supplements_water_kg_check', expression: 'water_kg BETWEEN 0 AND 3' },
    { name: 'supplements_step_check', expression: 'step > 0' },
    { name: 'supplements_slot_check', expression: slotCheck },
    { name: 'supplements_schedule_check', expression: "schedule IN ('daily', 'optional', 'training', 'weekdays')" },
    { name: 'supplements_weekdays_check', expression: 'weekdays BETWEEN 1 AND 127' },
  ],
})

/** One row per supplement and date it was taken: the amount that day, in the supplement's unit. */
export const SupplementIntake = defineEntity({
  name: 'SupplementIntake',
  tableName: 'supplement_intake',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    supplementId: () => p.manyToOne(Supplement).mapToPk().fieldName('supplement_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD
    amount: p.type(RealType),
  },
  checks: [{ name: 'supplement_intake_amount_check', expression: 'amount > 0' }],
})

/** A time of day with a reminder: a push by remindBy (a meal's time also 30 minutes after the meal is logged). */
export const SupplementSlotReminder = defineEntity({
  name: 'SupplementSlotReminder',
  tableName: 'supplement_slot_reminders',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    slot: p.text().primary(), // supplementSlots
    remindBy: p.text(), // local "HH:MM"
  },
  checks: [{ name: 'supplement_slot_reminders_slot_check', expression: slotCheck }],
})

/** Reminders of a time of day sent, so each goes out at most once a day. */
export const SupplementSlotReminderSent = defineEntity({
  name: 'SupplementSlotReminderSent',
  tableName: 'supplement_slot_reminders_sent',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD, local
    slot: p.text().primary(),
    sentAt: p.text(), // ISO timestamp
  },
})

export const supplementTables = ['supplements', 'supplement_intake', 'supplement_slot_reminders', 'supplement_slot_reminders_sent']
