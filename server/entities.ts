// The tables of training.db: every feature's entities, put together for the ORM (platform/orm.ts), which needs them
// all to open a database, make the migrations and filter someone's data. Like app.ts, it may import every feature; it
// holds no table of its own (each is defined next to the code that uses it).
import { Activity, TrainingMinutes } from './activities/activities.ts'
import { Device, Identity, Invite, Passkey, Session } from './auth/entities.ts'
import { Profile } from './body/profile.ts'
import { Combo, ComboItem, DayStatus, DiaryEntry, Food, FoodBarcode, FoodPortion, MealName, RecipeIngredient } from './diary/entities.ts'
import { IdempotencyKey } from './platform/idempotency.ts'
import { ImportedItem } from './import-ont/import.ts'
import { ReminderSent, ReminderSettings } from './reminders.ts'
import { InstanceSetting, UserSetting } from './settings/entities.ts'
import { Supplement, SupplementIntake, SupplementSlotReminder, SupplementSlotReminderSent } from './supplements/entities.ts'
import { User } from './platform/users.ts'
import { DayEffort, DayNote, SetDetail, SetLog, SkippedExercise } from './training/log.ts'
import { Exercise, ExerciseGroup, MuscleGroup, Plan, PlanEntry } from './training/plan.ts'
import { Milestone } from './training/records.ts'
import { SettingChange } from './training/setting.ts'
import { Waist } from './body/waist.ts'
import { Weight } from './body/weight.ts'

/** The tables of training.db: one entity each, defined next to the code that uses them. */
export const entities = [
  User,
  MuscleGroup,
  Exercise,
  ExerciseGroup,
  Plan,
  PlanEntry,
  SetLog,
  SetDetail,
  SkippedExercise,
  DayNote,
  DayEffort,
  Milestone,
  SettingChange,
  Profile,
  Weight,
  Waist,
  Activity,
  TrainingMinutes,
  Food,
  FoodBarcode,
  FoodPortion,
  MealName,
  DiaryEntry,
  DayStatus,
  RecipeIngredient,
  Combo,
  ComboItem,
  ImportedItem,
  IdempotencyKey,
  ReminderSettings,
  ReminderSent,
  Supplement,
  SupplementIntake,
  SupplementSlotReminder,
  SupplementSlotReminderSent,
  UserSetting,
  InstanceSetting,
  Device,
  Session,
  Invite,
  Identity,
  Passkey,
]

/** The tables of someone's data: the entities with a user_id (owner.ts). */
export const ownedEntities = entities.filter((entity) => 'userId' in entity.meta.properties)
