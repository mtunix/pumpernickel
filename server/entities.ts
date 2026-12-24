// The tables of training.db: every feature's entities, put together for the ORM (platform/orm.ts), which needs them
// all to open a database, make the migrations and filter someone's data. Like app.ts, it may import every feature; it
// holds no table of its own (each is in its feature's entities.ts, or in platform/).
import { Activity, TrainingMinutes } from './activities/entities.ts'
import { ApiToken, Device, Identity, Invite, KnownDevice, Passkey, Session } from './auth/entities.ts'
import { Profile, Waist, Weight } from './body/entities.ts'
import { Combo, ComboItem, DayStatus, DiaryEntry, Food, FoodBarcode, FoodPortion, MealName, RecipeIngredient } from './diary/entities.ts'
import { IdempotencyKey } from './platform/idempotency.ts'
import { ImportedItem } from './import-ont/entities.ts'
import { ReminderSent, ReminderSettings } from './reminders/entities.ts'
import { InstanceSetting, UserSetting } from './settings/entities.ts'
import { Supplement, SupplementIntake, SupplementSlotReminder, SupplementSlotReminderSent } from './supplements/entities.ts'
import { User } from './platform/users.ts'
import {
  Band,
  ClimbCount,
  DayEffort,
  DayNote,
  Exercise,
  ExerciseGroup,
  Gym,
  GymColour,
  KeptApart,
  Milestone,
  MuscleGroup,
  Plan,
  PlanEntry,
  SetDetail,
  SetLog,
  SettingChange,
  SkippedExercise,
} from './training/entities.ts'

/** The tables of training.db: one entity each, defined in its feature's entities.ts or in platform/. */
export const entities = [
  User,
  MuscleGroup,
  Exercise,
  ExerciseGroup,
  Plan,
  PlanEntry,
  KeptApart,
  SetLog,
  SetDetail,
  SkippedExercise,
  DayNote,
  DayEffort,
  Milestone,
  SettingChange,
  Band,
  Gym,
  GymColour,
  ClimbCount,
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
  KnownDevice,
  ApiToken,
]

/** The tables of someone's data: the entities with a user_id (owner.ts). */
export const ownedEntities = entities.filter((entity) => 'userId' in entity.meta.properties)
