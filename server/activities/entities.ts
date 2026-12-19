// The activities' tables: the activities entered by hand and the minutes of a training activity set by hand for a date.
// activities.ts reads and writes them; the export names them itself (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, RealType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/** Activities entered by hand. kcal is a snapshot taken with the current weight when it was entered. */
export const Activity = defineEntity({
  name: 'Activity',
  tableName: 'activities',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    code: p.text(), // 2024 Adult Compendium code
    minutes: p.type(RealType),
    kcal: p.type(RealType),
    note: p.text().default(''),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'activities_user', properties: ['userId'] }],
  checks: [{ name: 'activities_minutes_check', expression: 'minutes > 0' }],
})

/** Minutes of a training activity on one date set by hand, instead of done sets × minutes per set. */
export const TrainingMinutes = defineEntity({
  name: 'TrainingMinutes',
  tableName: 'training_minutes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(),
    activityCode: p.text().primary(),
    minutes: p.type(RealType),
  },
  checks: [{ name: 'training_minutes_minutes_check', expression: 'minutes >= 0' }],
})
