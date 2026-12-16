import { Migration } from '@mikro-orm/migrations';

export class Migration20261216151417_baseline extends Migration {

  override name = 'Migration20261216151417_baseline';

  override up(): void | Promise<void> {
    this.addSql(`create table "activities" ("id" serial primary key, "date" date not null, "code" text collate "C" not null, "minutes" double precision not null, "kcal" double precision not null, "note" text collate "C" not null default '');`);
    this.addSql(`alter table "activities" add constraint "activities_minutes_check" check (minutes > 0);`);

    this.addSql(`create table "app_settings" ("key" text collate "C" not null, "value" text collate "C" not null, primary key ("key"));`);

    this.addSql(`create table "combos" ("id" serial primary key, "name" text collate "C" not null, "favourite" smallint not null default 0, "archived" smallint not null default 0, "created_at" text collate "C" not null, "updated_at" text collate "C" not null);`);
    this.addSql(`alter table "combos" add constraint "combos_name_check" check (name <> '');`);

    this.addSql(`create table "day_efforts" ("date" date not null, "exercise_id" int not null, "rpe" int not null, primary key ("date", "exercise_id"));`);
    this.addSql(`alter table "day_efforts" add constraint "day_efforts_rpe_check" check (rpe BETWEEN 1 AND 10);`);

    this.addSql(`create table "day_notes" ("date" date not null, "note" text collate "C" not null, primary key ("date"));`);

    this.addSql(`create table "day_status" ("date" date not null, "complete" smallint not null default 0, primary key ("date"));`);

    this.addSql(`create table "exercises" ("id" serial primary key, "name" text collate "C" not null, "measure" text collate "C" not null default 'reps', "archived" smallint not null default 0, "activity_code" text collate "C" null default '02054', "minutes_per_set" double precision not null default 3, "track" text collate "C" not null default 'sets', "easier" text collate "C" null, "counts_reps" smallint not null default 0, "bodyweight" smallint not null default 0, "own_effort" smallint not null default 0, "timer" text collate "C" null, "setting" text collate "C" null);`);
    this.addSql(`alter table "exercises" add constraint "exercises_name_unique" unique ("name");`);
    this.addSql(`alter table "exercises" add constraint "exercises_name_check" check (name <> '');`);
    this.addSql(`alter table "exercises" add constraint "exercises_measure_check" check (measure IN ('reps', 'seconds'));`);
    this.addSql(`alter table "exercises" add constraint "exercises_minutes_per_set_check" check (minutes_per_set >= 0);`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted'));`);
    this.addSql(`alter table "exercises" add constraint "exercises_easier_check" check (easier <> '');`);

    this.addSql(`create table "foods" ("id" serial primary key, "kind" text collate "C" not null, "ref_id" text collate "C" null, "name" text collate "C" not null, "brand" text collate "C" null, "unit" text collate "C" not null, "kcal" double precision not null, "protein" double precision null, "carbs" double precision null, "sugar" double precision null, "fat" double precision null, "saturated_fat" double precision null, "fibre" double precision null, "salt" double precision null, "favourite" smallint not null default 0, "archived" smallint not null default 0, "created_at" text collate "C" not null, "updated_at" text collate "C" not null, "recipe_weight" double precision null, "recipe_portions" double precision null);`);
    this.addSql(`alter table "foods" add constraint "foods_ref_id_unique" unique ("ref_id");`);
    this.addSql(`alter table "foods" add constraint "foods_kind_check" check (kind IN ('own', 'copy', 'recipe'));`);
    this.addSql(`alter table "foods" add constraint "foods_name_check" check (name <> '');`);
    this.addSql(`alter table "foods" add constraint "foods_unit_check" check (unit IN ('g', 'ml'));`);
    this.addSql(`alter table "foods" add constraint "foods_kcal_check" check (kcal >= 0);`);
    this.addSql(`alter table "foods" add constraint "foods_recipe_weight_check" check (recipe_weight > 0);`);
    this.addSql(`alter table "foods" add constraint "foods_recipe_portions_check" check (recipe_portions > 0);`);

    this.addSql(`create table "diary_entries" ("id" serial primary key, "date" date not null, "meal" text collate "C" not null, "food_id" int null, "name" text collate "C" not null, "brand" text collate "C" null, "amount" double precision null, "unit" text collate "C" null, "portion_name" text collate "C" null, "portion_count" double precision null, "kcal" double precision not null, "protein" double precision null, "carbs" double precision null, "sugar" double precision null, "fat" double precision null, "saturated_fat" double precision null, "fibre" double precision null, "salt" double precision null, "created_at" text collate "C" not null, "sort" int not null, "combo_id" int null);`);
    this.addSql(`create index "diary_entries_date" on "diary_entries" ("date", "meal", "sort");`);
    this.addSql(`create index "diary_entries_food" on "diary_entries" ("food_id");`);
    this.addSql(`create index "diary_entries_food_date" on "diary_entries" ("food_id", "date");`);
    this.addSql(`create index "diary_entries_combo" on "diary_entries" ("combo_id");`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_name_check" check (name <> '');`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_amount_check" check (amount > 0);`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_unit_check" check (unit IN ('g', 'ml'));`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_kcal_check" check (kcal >= 0);`);

    this.addSql(`create table "combo_items" ("id" serial primary key, "combo_id" int not null, "food_id" int not null, "amount" double precision not null, "portion_name" text collate "C" null, "portion_count" double precision null, "position" int not null);`);
    this.addSql(`create index "combo_items_combo" on "combo_items" ("combo_id", "position");`);
    this.addSql(`create index "combo_items_food" on "combo_items" ("food_id");`);
    this.addSql(`alter table "combo_items" add constraint "combo_items_amount_check" check (amount > 0);`);

    this.addSql(`create table "food_barcodes" ("barcode" text collate "C" not null, "food_id" int not null, "barcode_key" text collate "C" null, primary key ("barcode"));`);
    this.addSql(`alter table "food_barcodes" add constraint "food_barcodes_barcode_key_unique" unique ("barcode_key");`);
    this.addSql(`create index "food_barcodes_food" on "food_barcodes" ("food_id");`);

    this.addSql(`create table "food_portions" ("id" serial primary key, "food_id" int not null, "name" text collate "C" not null, "amount" double precision not null, "position" int not null);`);
    this.addSql(`alter table "food_portions" add constraint "food_portions_food_id_name_unique" unique ("food_id", "name");`);
    this.addSql(`alter table "food_portions" add constraint "food_portions_name_check" check (name <> '');`);
    this.addSql(`alter table "food_portions" add constraint "food_portions_amount_check" check (amount > 0);`);

    this.addSql(`create table "idempotency_keys" ("key" text collate "C" not null, "method" text collate "C" not null, "path" text collate "C" not null, "status" int not null, "body" text collate "C" null, "created_at" text collate "C" not null, primary key ("key"));`);

    this.addSql(`create table "imported_items" ("source" text collate "C" not null, "kind" text collate "C" not null, "key" text collate "C" not null, "row_id" int not null, "imported_at" text collate "C" not null, primary key ("source", "kind", "key"));`);
    this.addSql(`alter table "imported_items" add constraint "imported_items_kind_check" check (kind IN ('intake', 'activity', 'food', 'weight'));`);

    this.addSql(`create table "meal_names" ("meal" text collate "C" not null, "name" text collate "C" not null, primary key ("meal"));`);
    this.addSql(`alter table "meal_names" add constraint "meal_names_name_check" check (name <> '');`);

    this.addSql(`create table "milestones" ("id" serial primary key, "date" date not null, "exercise_id" int null, "reps" int null, "weight_kg" double precision null, "note" text collate "C" not null default '', "level_up" smallint not null default 0);`);

    this.addSql(`create table "muscle_groups" ("id" serial primary key, "name" text collate "C" not null);`);
    this.addSql(`alter table "muscle_groups" add constraint "muscle_groups_name_unique" unique ("name");`);
    this.addSql(`alter table "muscle_groups" add constraint "muscle_groups_name_check" check (name <> '');`);

    this.addSql(`create table "exercise_groups" ("exercise_id" int not null, "group_id" int not null, primary key ("exercise_id", "group_id"));`);

    this.addSql(`create table "plans" ("id" serial primary key, "starts_on" date not null, "note" text collate "C" not null default '');`);
    this.addSql(`alter table "plans" add constraint "plans_starts_on_unique" unique ("starts_on");`);

    this.addSql(`create table "plan_entries" ("id" serial primary key, "plan_id" int null, "weekday" int not null, "position" int null, "exercise_id" int not null, "sets" text collate "C" not null, "reps" text collate "C" not null, "notes" text collate "C" not null, "optional" smallint not null);`);
    this.addSql(`create index "plan_entries_plan" on "plan_entries" ("plan_id", "weekday");`);
    this.addSql(`alter table "plan_entries" add constraint "plan_entries_weekday_check" check (weekday BETWEEN 1 AND 7);`);

    this.addSql(`create table "profile" ("valid_from" date not null, "sex" text collate "C" not null, "birth_date" date not null, "height_cm" double precision not null, "pal" double precision not null, "goal" text collate "C" not null, "goal_mode" text collate "C" not null, "rate_pct" double precision not null, "fixed_kcal" double precision not null, "macro_mode" text collate "C" not null, "protein_per_kg" double precision not null, "fat_per_kg" double precision not null, "protein_pct" double precision not null, "carbs_pct" double precision not null, "fat_pct" double precision not null, "activity_share" double precision not null, "fibre_min_g" double precision not null, "salt_max_g" double precision not null, "sugar_max_pct" double precision not null, "saturated_fat_max_pct" double precision not null, "tdee_mode" text collate "C" not null, "adaptive_base_kcal" double precision null, "goal_weight_kg" double precision null, "adaptive_activity_kcal" double precision null, primary key ("valid_from"));`);
    this.addSql(`alter table "profile" add constraint "profile_sex_check" check (sex IN ('male', 'female'));`);
    this.addSql(`alter table "profile" add constraint "profile_height_cm_check" check (height_cm BETWEEN 100 AND 250);`);
    this.addSql(`alter table "profile" add constraint "profile_pal_check" check (pal BETWEEN 1 AND 2.5);`);
    this.addSql(`alter table "profile" add constraint "profile_goal_check" check (goal IN ('cut', 'maintain', 'gain'));`);
    this.addSql(`alter table "profile" add constraint "profile_goal_mode_check" check (goal_mode IN ('rate', 'kcal'));`);
    this.addSql(`alter table "profile" add constraint "profile_rate_pct_check" check (rate_pct BETWEEN 0 AND 2);`);
    this.addSql(`alter table "profile" add constraint "profile_fixed_kcal_check" check (fixed_kcal BETWEEN 0 AND 1500);`);
    this.addSql(`alter table "profile" add constraint "profile_macro_mode_check" check (macro_mode IN ('perKg', 'ratio'));`);
    this.addSql(`alter table "profile" add constraint "profile_protein_per_kg_check" check (protein_per_kg >= 0);`);
    this.addSql(`alter table "profile" add constraint "profile_fat_per_kg_check" check (fat_per_kg >= 0);`);
    this.addSql(`alter table "profile" add constraint "profile_activity_share_check" check (activity_share BETWEEN 0 AND 1);`);
    this.addSql(`alter table "profile" add constraint "profile_tdee_mode_check" check (tdee_mode IN ('formula', 'adaptive'));`);
    this.addSql(`alter table "profile" add constraint "profile_goal_weight_kg_check" check (goal_weight_kg BETWEEN 20 AND 400);`);
    this.addSql(`alter table "profile" add constraint "profile_adaptive_activity_kcal_check" check (adaptive_activity_kcal >= 0);`);
    this.addSql(`alter table "profile" add constraint "profile_pct_check" check (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01);`);

    this.addSql(`create table "recipe_ingredients" ("id" serial primary key, "recipe_id" int not null, "food_id" int not null, "amount" double precision not null, "portion_name" text collate "C" null, "portion_count" double precision null, "position" int not null);`);
    this.addSql(`create index "recipe_ingredients_recipe" on "recipe_ingredients" ("recipe_id", "position");`);
    this.addSql(`create index "recipe_ingredients_food" on "recipe_ingredients" ("food_id");`);
    this.addSql(`alter table "recipe_ingredients" add constraint "recipe_ingredients_amount_check" check (amount > 0);`);

    this.addSql(`create table "reminders_sent" ("date" date not null, "kind" text collate "C" not null, "sent_at" text collate "C" not null, primary key ("date", "kind"));`);
    this.addSql(`alter table "reminders_sent" add constraint "reminders_sent_kind_check" check (kind IN ('weighIn', 'logged'));`);

    this.addSql(`create table "reminder_settings" ("id" serial primary key, "enabled" smallint not null default 0, "server_url" text collate "C" null, "topic" text collate "C" not null default 'training', "weigh_in_by" text collate "C" null default '10:00', "logged_by" text collate "C" null default '20:00');`);
    this.addSql(`alter table "reminder_settings" add constraint "reminder_settings_id_check" check (id = 1);`);

    this.addSql(`create table "set_logs" ("date" date not null, "exercise_id" int not null, "sets_done" int not null, primary key ("date", "exercise_id"));`);

    this.addSql(`create table "set_details" ("date" date not null, "exercise_id" int not null, "set_number" int not null, "reps" int null, "weight_kg" double precision null, "easier_reps" int null, "timed_reps" int null, primary key ("date", "exercise_id", "set_number"));`);

    this.addSql(`create table "setting_changes" ("exercise_id" int not null, "date" date not null, "value" double precision not null, primary key ("exercise_id", "date"));`);

    this.addSql(`create table "skipped_exercises" ("date" date not null, "exercise_id" int not null, primary key ("date", "exercise_id"));`);

    this.addSql(`create table "supplements" ("id" serial primary key, "name" text collate "C" not null, "dose" double precision not null, "unit" text collate "C" not null, "water_kg" double precision null, "archived" smallint not null default 0, "position" int not null default 0, "step" double precision null, "remind_at" text collate "C" null);`);
    this.addSql(`alter table "supplements" add constraint "supplements_name_unique" unique ("name");`);
    this.addSql(`alter table "supplements" add constraint "supplements_name_check" check (TRIM(BOTH FROM name) <> '');`);
    this.addSql(`alter table "supplements" add constraint "supplements_dose_check" check (dose > 0);`);
    this.addSql(`alter table "supplements" add constraint "supplements_water_kg_check" check (water_kg BETWEEN 0 AND 3);`);
    this.addSql(`alter table "supplements" add constraint "supplements_step_check" check (step > 0);`);

    this.addSql(`create table "supplement_intake" ("supplement_id" int not null, "date" date not null, "amount" double precision not null, primary key ("supplement_id", "date"));`);
    this.addSql(`alter table "supplement_intake" add constraint "supplement_intake_amount_check" check (amount > 0);`);

    this.addSql(`create table "supplement_reminders_sent" ("date" date not null, "supplement_id" int not null, "sent_at" text collate "C" not null, primary key ("date", "supplement_id"));`);

    this.addSql(`create table "training_minutes" ("date" date not null, "activity_code" text collate "C" not null, "minutes" double precision not null, primary key ("date", "activity_code"));`);
    this.addSql(`alter table "training_minutes" add constraint "training_minutes_minutes_check" check (minutes >= 0);`);

    this.addSql(`create table "waist" ("date" date not null, "cm" double precision not null, "neck_cm" double precision null, primary key ("date"));`);
    this.addSql(`alter table "waist" add constraint "waist_cm_check" check (cm BETWEEN 30 AND 250);`);
    this.addSql(`alter table "waist" add constraint "waist_neck_cm_check" check (neck_cm BETWEEN 20 AND 80);`);

    this.addSql(`create table "weights" ("date" date not null, "kg" double precision not null, primary key ("date"));`);
    this.addSql(`alter table "weights" add constraint "weights_kg_check" check (kg BETWEEN 20 AND 400);`);

    this.addSql(`alter table "diary_entries" add constraint "diary_entries_food_id_foreign" foreign key ("food_id") references "foods" ("id") on update no action on delete set null;`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_combo_id_foreign" foreign key ("combo_id") references "combos" ("id") on update no action on delete set null;`);

    this.addSql(`alter table "combo_items" add constraint "combo_items_combo_id_foreign" foreign key ("combo_id") references "combos" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "combo_items" add constraint "combo_items_food_id_foreign" foreign key ("food_id") references "foods" ("id") on update no action on delete no action;`);

    this.addSql(`alter table "food_barcodes" add constraint "food_barcodes_food_id_foreign" foreign key ("food_id") references "foods" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "food_portions" add constraint "food_portions_food_id_foreign" foreign key ("food_id") references "foods" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "milestones" add constraint "milestones_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "exercise_groups" add constraint "exercise_groups_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "exercise_groups" add constraint "exercise_groups_group_id_foreign" foreign key ("group_id") references "muscle_groups" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "plan_entries" add constraint "plan_entries_plan_id_foreign" foreign key ("plan_id") references "plans" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "plan_entries" add constraint "plan_entries_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "recipe_ingredients" add constraint "recipe_ingredients_recipe_id_foreign" foreign key ("recipe_id") references "foods" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "recipe_ingredients" add constraint "recipe_ingredients_food_id_foreign" foreign key ("food_id") references "foods" ("id") on update no action on delete no action;`);

    this.addSql(`alter table "set_logs" add constraint "set_logs_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "set_details" add constraint "set_details_date_exercise_id_foreign" foreign key ("date", "exercise_id") references "set_logs" ("date", "exercise_id") on update no action on delete cascade;`);

    this.addSql(`alter table "setting_changes" add constraint "setting_changes_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "skipped_exercises" add constraint "skipped_exercises_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "supplement_intake" add constraint "supplement_intake_supplement_id_foreign" foreign key ("supplement_id") references "supplements" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "supplement_reminders_sent" add constraint "supplement_reminders_sent_supplement_id_foreign" foreign key ("supplement_id") references "supplements" ("id") on update no action on delete cascade;`);
  }

}
