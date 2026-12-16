import { Migration } from '@mikro-orm/migrations';

export class Migration20261216220556_owners extends Migration {

  override name = 'Migration20261216220556_owners';

  override up(): void | Promise<void> {
    // By hand: user_id added empty, every row given to the first user (the oldest admin, made by the users migration),
    // then made NOT NULL; the generated one added it NOT NULL at once, which tables with rows refuse.
    this.addSql(`alter table "set_details" drop constraint "set_details_date_exercise_id_foreign";`);

    this.addSql(`alter table "training_minutes" drop constraint "training_minutes_pkey";`);
    this.addSql(`alter table "training_minutes" add "user_id" uuid null;`);
    this.addSql(`update "training_minutes" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "training_minutes" alter column "user_id" set not null;`);
    this.addSql(`alter table "training_minutes" add constraint "training_minutes_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "training_minutes" add primary key ("user_id", "date", "activity_code");`);

    this.addSql(`alter table "supplements" drop constraint "supplements_name_unique";`);
    this.addSql(`alter table "supplements" add "user_id" uuid null;`);
    this.addSql(`update "supplements" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "supplements" alter column "user_id" set not null;`);
    this.addSql(`alter table "supplements" add constraint "supplements_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "supplements" add constraint "supplements_name_unique" unique ("user_id", "name");`);

    this.addSql(`alter table "supplement_reminders_sent" drop constraint "supplement_reminders_sent_pkey";`);
    this.addSql(`alter table "supplement_reminders_sent" add "user_id" uuid null;`);
    this.addSql(`update "supplement_reminders_sent" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "supplement_reminders_sent" alter column "user_id" set not null;`);
    this.addSql(`alter table "supplement_reminders_sent" add constraint "supplement_reminders_sent_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "supplement_reminders_sent" add primary key ("user_id", "date", "supplement_id");`);

    this.addSql(`alter table "supplement_intake" drop constraint "supplement_intake_pkey";`);
    this.addSql(`alter table "supplement_intake" add "user_id" uuid null;`);
    this.addSql(`update "supplement_intake" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "supplement_intake" alter column "user_id" set not null;`);
    this.addSql(`alter table "supplement_intake" add constraint "supplement_intake_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "supplement_intake" add primary key ("user_id", "supplement_id", "date");`);

    this.addSql(`alter table "reminder_settings" drop constraint "reminder_settings_id_check";`);
    this.addSql(`alter table "reminder_settings" add "user_id" uuid null;`);
    this.addSql(`update "reminder_settings" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "reminder_settings" alter column "user_id" set not null;`);
    this.addSql(`alter table "reminder_settings" add constraint "reminder_settings_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "reminder_settings" add constraint "reminder_settings_user_unique" unique ("user_id");`);
    // By hand: the row was always written as id 1, by hand, so the sequence never moved; a new person's row takes the
    // next id from it.
    this.addSql(`select setval(pg_get_serial_sequence('"reminder_settings"', 'id'), coalesce(max("id"), 0) + 1, false) from "reminder_settings";`);

    this.addSql(`alter table "reminders_sent" drop constraint "reminders_sent_pkey";`);
    this.addSql(`alter table "reminders_sent" add "user_id" uuid null;`);
    this.addSql(`update "reminders_sent" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "reminders_sent" alter column "user_id" set not null;`);
    this.addSql(`alter table "reminders_sent" add constraint "reminders_sent_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "reminders_sent" add primary key ("user_id", "date", "kind");`);

    this.addSql(`alter table "profile" drop constraint "profile_pkey";`);
    this.addSql(`alter table "profile" add "user_id" uuid null;`);
    this.addSql(`update "profile" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "profile" alter column "user_id" set not null;`);
    this.addSql(`alter table "profile" add constraint "profile_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "profile" add primary key ("user_id", "valid_from");`);

    this.addSql(`alter table "plans" drop constraint "plans_starts_on_unique";`);
    this.addSql(`alter table "plans" add "user_id" uuid null;`);
    this.addSql(`update "plans" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "plans" alter column "user_id" set not null;`);
    this.addSql(`alter table "plans" add constraint "plans_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "plans" add constraint "plans_starts_on_unique" unique ("user_id", "starts_on");`);

    this.addSql(`alter table "muscle_groups" drop constraint "muscle_groups_name_unique";`);
    this.addSql(`alter table "muscle_groups" add "user_id" uuid null;`);
    this.addSql(`update "muscle_groups" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "muscle_groups" alter column "user_id" set not null;`);
    this.addSql(`alter table "muscle_groups" add constraint "muscle_groups_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "muscle_groups" add constraint "muscle_groups_name_unique" unique ("user_id", "name");`);

    this.addSql(`alter table "meal_names" drop constraint "meal_names_pkey";`);
    this.addSql(`alter table "meal_names" add "user_id" uuid null;`);
    this.addSql(`update "meal_names" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "meal_names" alter column "user_id" set not null;`);
    this.addSql(`alter table "meal_names" add constraint "meal_names_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "meal_names" add primary key ("user_id", "meal");`);

    this.addSql(`alter table "imported_items" drop constraint "imported_items_pkey";`);
    this.addSql(`alter table "imported_items" add "user_id" uuid null;`);
    this.addSql(`update "imported_items" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "imported_items" alter column "user_id" set not null;`);
    this.addSql(`alter table "imported_items" add constraint "imported_items_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "imported_items" add primary key ("user_id", "source", "kind", "key");`);

    this.addSql(`alter table "idempotency_keys" drop constraint "idempotency_keys_pkey";`);
    this.addSql(`alter table "idempotency_keys" add "user_id" uuid null;`);
    this.addSql(`update "idempotency_keys" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "idempotency_keys" alter column "user_id" set not null;`);
    this.addSql(`alter table "idempotency_keys" add constraint "idempotency_keys_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "idempotency_keys" add primary key ("user_id", "key");`);

    this.addSql(`alter table "foods" drop constraint "foods_ref_id_unique";`);
    this.addSql(`alter table "foods" add "user_id" uuid null;`);
    this.addSql(`update "foods" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "foods" alter column "user_id" set not null;`);
    this.addSql(`alter table "foods" add constraint "foods_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "foods" add constraint "foods_ref_id_unique" unique ("user_id", "ref_id");`);

    this.addSql(`alter table "recipe_ingredients" add "user_id" uuid null;`);
    this.addSql(`update "recipe_ingredients" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "recipe_ingredients" alter column "user_id" set not null;`);
    this.addSql(`alter table "recipe_ingredients" add constraint "recipe_ingredients_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "recipe_ingredients_user" on "recipe_ingredients" ("user_id");`);

    this.addSql(`alter table "food_portions" add "user_id" uuid null;`);
    this.addSql(`update "food_portions" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "food_portions" alter column "user_id" set not null;`);
    this.addSql(`alter table "food_portions" add constraint "food_portions_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "food_portions_user" on "food_portions" ("user_id");`);

    this.addSql(`alter table "food_barcodes" drop constraint "food_barcodes_barcode_key_unique";`);
    this.addSql(`alter table "food_barcodes" drop constraint "food_barcodes_pkey";`);
    this.addSql(`alter table "food_barcodes" add "user_id" uuid null;`);
    this.addSql(`update "food_barcodes" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "food_barcodes" alter column "user_id" set not null;`);
    this.addSql(`alter table "food_barcodes" add constraint "food_barcodes_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "food_barcodes" add constraint "food_barcodes_barcode_key_unique" unique ("user_id", "barcode_key");`);
    this.addSql(`alter table "food_barcodes" add primary key ("user_id", "barcode");`);

    this.addSql(`alter table "exercises" drop constraint "exercises_name_unique";`);
    this.addSql(`alter table "exercises" add "user_id" uuid null;`);
    this.addSql(`update "exercises" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "exercises" alter column "user_id" set not null;`);
    this.addSql(`alter table "exercises" add constraint "exercises_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "exercises" add constraint "exercises_name_unique" unique ("user_id", "name");`);

    this.addSql(`alter table "skipped_exercises" drop constraint "skipped_exercises_pkey";`);
    this.addSql(`alter table "skipped_exercises" add "user_id" uuid null;`);
    this.addSql(`update "skipped_exercises" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "skipped_exercises" alter column "user_id" set not null;`);
    this.addSql(`alter table "skipped_exercises" add constraint "skipped_exercises_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "skipped_exercises" add primary key ("user_id", "date", "exercise_id");`);

    this.addSql(`alter table "setting_changes" drop constraint "setting_changes_pkey";`);
    this.addSql(`alter table "setting_changes" add "user_id" uuid null;`);
    this.addSql(`update "setting_changes" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "setting_changes" alter column "user_id" set not null;`);
    this.addSql(`alter table "setting_changes" add constraint "setting_changes_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "setting_changes" add primary key ("user_id", "exercise_id", "date");`);

    this.addSql(`alter table "set_logs" drop constraint "set_logs_pkey";`);
    this.addSql(`alter table "set_logs" add "user_id" uuid null;`);
    this.addSql(`update "set_logs" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "set_logs" alter column "user_id" set not null;`);
    this.addSql(`alter table "set_logs" add constraint "set_logs_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "set_logs" add primary key ("user_id", "date", "exercise_id");`);

    this.addSql(`alter table "set_details" drop constraint "set_details_pkey";`);
    this.addSql(`alter table "set_details" add "user_id" uuid null;`);
    this.addSql(`update "set_details" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "set_details" alter column "user_id" set not null;`);
    this.addSql(`alter table "set_details" add constraint "set_details_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "set_details" add constraint "set_details_user_id_date_exercise_id_foreign" foreign key ("user_id", "date", "exercise_id") references "set_logs" ("user_id", "date", "exercise_id") on update no action on delete cascade;`);
    this.addSql(`alter table "set_details" add primary key ("user_id", "date", "exercise_id", "set_number");`);

    this.addSql(`alter table "plan_entries" add "user_id" uuid null;`);
    this.addSql(`update "plan_entries" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "plan_entries" alter column "user_id" set not null;`);
    this.addSql(`alter table "plan_entries" add constraint "plan_entries_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "plan_entries_user" on "plan_entries" ("user_id");`);

    this.addSql(`alter table "milestones" add "user_id" uuid null;`);
    this.addSql(`update "milestones" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "milestones" alter column "user_id" set not null;`);
    this.addSql(`alter table "milestones" add constraint "milestones_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "milestones_user" on "milestones" ("user_id");`);

    this.addSql(`alter table "exercise_groups" drop constraint "exercise_groups_pkey";`);
    this.addSql(`alter table "exercise_groups" add "user_id" uuid null;`);
    this.addSql(`update "exercise_groups" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "exercise_groups" alter column "user_id" set not null;`);
    this.addSql(`alter table "exercise_groups" add constraint "exercise_groups_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "exercise_groups" add primary key ("user_id", "exercise_id", "group_id");`);

    this.addSql(`alter table "day_status" drop constraint "day_status_pkey";`);
    this.addSql(`alter table "day_status" add "user_id" uuid null;`);
    this.addSql(`update "day_status" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "day_status" alter column "user_id" set not null;`);
    this.addSql(`alter table "day_status" add constraint "day_status_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "day_status" add primary key ("user_id", "date");`);

    this.addSql(`alter table "day_notes" drop constraint "day_notes_pkey";`);
    this.addSql(`alter table "day_notes" add "user_id" uuid null;`);
    this.addSql(`update "day_notes" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "day_notes" alter column "user_id" set not null;`);
    this.addSql(`alter table "day_notes" add constraint "day_notes_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "day_notes" add primary key ("user_id", "date");`);

    this.addSql(`alter table "day_efforts" drop constraint "day_efforts_pkey";`);
    this.addSql(`alter table "day_efforts" add "user_id" uuid null;`);
    this.addSql(`update "day_efforts" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "day_efforts" alter column "user_id" set not null;`);
    this.addSql(`alter table "day_efforts" add constraint "day_efforts_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "day_efforts" add primary key ("user_id", "date", "exercise_id");`);

    this.addSql(`alter table "combos" add "user_id" uuid null;`);
    this.addSql(`update "combos" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "combos" alter column "user_id" set not null;`);
    this.addSql(`alter table "combos" add constraint "combos_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "combos_user" on "combos" ("user_id");`);

    this.addSql(`drop index "diary_entries_date";`);
    this.addSql(`alter table "diary_entries" add "user_id" uuid null;`);
    this.addSql(`update "diary_entries" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "diary_entries" alter column "user_id" set not null;`);
    this.addSql(`alter table "diary_entries" add constraint "diary_entries_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "diary_entries_date" on "diary_entries" ("user_id", "date", "meal", "sort");`);

    this.addSql(`alter table "combo_items" add "user_id" uuid null;`);
    this.addSql(`update "combo_items" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "combo_items" alter column "user_id" set not null;`);
    this.addSql(`alter table "combo_items" add constraint "combo_items_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "combo_items_user" on "combo_items" ("user_id");`);

    this.addSql(`alter table "activities" add "user_id" uuid null;`);
    this.addSql(`update "activities" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "activities" alter column "user_id" set not null;`);
    this.addSql(`alter table "activities" add constraint "activities_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`create index "activities_user" on "activities" ("user_id");`);

    this.addSql(`alter table "waist" drop constraint "waist_pkey";`);
    this.addSql(`alter table "waist" add "user_id" uuid null;`);
    this.addSql(`update "waist" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "waist" alter column "user_id" set not null;`);
    this.addSql(`alter table "waist" add constraint "waist_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "waist" add primary key ("user_id", "date");`);

    this.addSql(`alter table "weights" drop constraint "weights_pkey";`);
    this.addSql(`alter table "weights" add "user_id" uuid null;`);
    this.addSql(`update "weights" set "user_id" = (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`alter table "weights" alter column "user_id" set not null;`);
    this.addSql(`alter table "weights" add constraint "weights_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "weights" add primary key ("user_id", "date");`);
  }

  override down(): void | Promise<void> {
    // By hand: only the first user's rows stay (the keys of then hold one person's data).
    this.addSql(`delete from "activities" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "combo_items" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "combos" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "day_efforts" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "day_notes" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "day_status" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "diary_entries" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "exercise_groups" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "exercises" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "food_barcodes" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "food_portions" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "foods" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "idempotency_keys" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "imported_items" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "meal_names" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "milestones" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "muscle_groups" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "plan_entries" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "plans" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "profile" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "recipe_ingredients" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "reminder_settings" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "reminders_sent" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "set_details" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "set_logs" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "setting_changes" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "skipped_exercises" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "supplement_intake" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "supplement_reminders_sent" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "supplements" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "training_minutes" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "waist" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);
    this.addSql(`delete from "weights" where "user_id" <> (select "id" from "users" where "role" = 'admin' order by "created_at", "id" limit 1);`);

    this.addSql(`alter table "activities" drop constraint "activities_user_id_foreign";`);

    this.addSql(`alter table "combo_items" drop constraint "combo_items_user_id_foreign";`);

    this.addSql(`alter table "combos" drop constraint "combos_user_id_foreign";`);

    this.addSql(`alter table "day_efforts" drop constraint "day_efforts_user_id_foreign";`);

    this.addSql(`alter table "day_notes" drop constraint "day_notes_user_id_foreign";`);

    this.addSql(`alter table "day_status" drop constraint "day_status_user_id_foreign";`);

    this.addSql(`alter table "diary_entries" drop constraint "diary_entries_user_id_foreign";`);

    this.addSql(`alter table "exercise_groups" drop constraint "exercise_groups_user_id_foreign";`);

    this.addSql(`alter table "exercises" drop constraint "exercises_user_id_foreign";`);

    this.addSql(`alter table "food_barcodes" drop constraint "food_barcodes_user_id_foreign";`);

    this.addSql(`alter table "food_portions" drop constraint "food_portions_user_id_foreign";`);

    this.addSql(`alter table "foods" drop constraint "foods_user_id_foreign";`);

    this.addSql(`alter table "idempotency_keys" drop constraint "idempotency_keys_user_id_foreign";`);

    this.addSql(`alter table "imported_items" drop constraint "imported_items_user_id_foreign";`);

    this.addSql(`alter table "meal_names" drop constraint "meal_names_user_id_foreign";`);

    this.addSql(`alter table "milestones" drop constraint "milestones_user_id_foreign";`);

    this.addSql(`alter table "muscle_groups" drop constraint "muscle_groups_user_id_foreign";`);

    this.addSql(`alter table "plan_entries" drop constraint "plan_entries_user_id_foreign";`);

    this.addSql(`alter table "plans" drop constraint "plans_user_id_foreign";`);

    this.addSql(`alter table "profile" drop constraint "profile_user_id_foreign";`);

    this.addSql(`alter table "recipe_ingredients" drop constraint "recipe_ingredients_user_id_foreign";`);

    this.addSql(`alter table "reminder_settings" drop constraint "reminder_settings_user_id_foreign";`);

    this.addSql(`alter table "reminders_sent" drop constraint "reminders_sent_user_id_foreign";`);

    this.addSql(`alter table "set_details" drop constraint "set_details_user_id_date_exercise_id_foreign";`);
    this.addSql(`alter table "set_details" drop constraint "set_details_user_id_foreign";`);

    this.addSql(`alter table "set_logs" drop constraint "set_logs_user_id_foreign";`);

    this.addSql(`alter table "setting_changes" drop constraint "setting_changes_user_id_foreign";`);

    this.addSql(`alter table "skipped_exercises" drop constraint "skipped_exercises_user_id_foreign";`);

    this.addSql(`alter table "supplement_intake" drop constraint "supplement_intake_user_id_foreign";`);

    this.addSql(`alter table "supplement_reminders_sent" drop constraint "supplement_reminders_sent_user_id_foreign";`);

    this.addSql(`alter table "supplements" drop constraint "supplements_user_id_foreign";`);

    this.addSql(`alter table "training_minutes" drop constraint "training_minutes_user_id_foreign";`);

    this.addSql(`alter table "waist" drop constraint "waist_user_id_foreign";`);

    this.addSql(`alter table "weights" drop constraint "weights_user_id_foreign";`);

    this.addSql(`drop index "activities_user";`);
    this.addSql(`alter table "activities" drop column "user_id";`);

    this.addSql(`drop index "combo_items_user";`);
    this.addSql(`alter table "combo_items" drop column "user_id";`);

    this.addSql(`drop index "combos_user";`);
    this.addSql(`alter table "combos" drop column "user_id";`);

    this.addSql(`alter table "day_efforts" drop constraint "day_efforts_pkey";`);
    this.addSql(`alter table "day_efforts" drop column "user_id";`);
    this.addSql(`alter table "day_efforts" add primary key ("date", "exercise_id");`);

    this.addSql(`alter table "day_notes" drop constraint "day_notes_pkey";`);
    this.addSql(`alter table "day_notes" drop column "user_id";`);
    this.addSql(`alter table "day_notes" add primary key ("date");`);

    this.addSql(`alter table "day_status" drop constraint "day_status_pkey";`);
    this.addSql(`alter table "day_status" drop column "user_id";`);
    this.addSql(`alter table "day_status" add primary key ("date");`);

    this.addSql(`drop index "diary_entries_date";`);
    this.addSql(`alter table "diary_entries" drop column "user_id";`);
    this.addSql(`create index "diary_entries_date" on "diary_entries" ("date", "meal", "sort");`);

    this.addSql(`alter table "exercise_groups" drop constraint "exercise_groups_pkey";`);
    this.addSql(`alter table "exercise_groups" drop column "user_id";`);
    this.addSql(`alter table "exercise_groups" add primary key ("exercise_id", "group_id");`);

    this.addSql(`alter table "exercises" drop constraint "exercises_name_unique";`);
    this.addSql(`alter table "exercises" drop column "user_id";`);
    this.addSql(`alter table "exercises" add constraint "exercises_name_unique" unique ("name");`);

    this.addSql(`alter table "food_barcodes" drop constraint "food_barcodes_barcode_key_unique";`);
    this.addSql(`alter table "food_barcodes" drop constraint "food_barcodes_pkey";`);
    this.addSql(`alter table "food_barcodes" drop column "user_id";`);
    this.addSql(`alter table "food_barcodes" add constraint "food_barcodes_barcode_key_unique" unique ("barcode_key");`);
    this.addSql(`alter table "food_barcodes" add primary key ("barcode");`);

    this.addSql(`drop index "food_portions_user";`);
    this.addSql(`alter table "food_portions" drop column "user_id";`);

    this.addSql(`alter table "foods" drop constraint "foods_ref_id_unique";`);
    this.addSql(`alter table "foods" drop column "user_id";`);
    this.addSql(`alter table "foods" add constraint "foods_ref_id_unique" unique ("ref_id");`);

    this.addSql(`alter table "idempotency_keys" drop constraint "idempotency_keys_pkey";`);
    this.addSql(`alter table "idempotency_keys" drop column "user_id";`);
    this.addSql(`alter table "idempotency_keys" add primary key ("key");`);

    this.addSql(`alter table "imported_items" drop constraint "imported_items_pkey";`);
    this.addSql(`alter table "imported_items" drop column "user_id";`);
    this.addSql(`alter table "imported_items" add primary key ("source", "kind", "key");`);

    this.addSql(`alter table "meal_names" drop constraint "meal_names_pkey";`);
    this.addSql(`alter table "meal_names" drop column "user_id";`);
    this.addSql(`alter table "meal_names" add primary key ("meal");`);

    this.addSql(`drop index "milestones_user";`);
    this.addSql(`alter table "milestones" drop column "user_id";`);

    this.addSql(`alter table "muscle_groups" drop constraint "muscle_groups_name_unique";`);
    this.addSql(`alter table "muscle_groups" drop column "user_id";`);
    this.addSql(`alter table "muscle_groups" add constraint "muscle_groups_name_unique" unique ("name");`);

    this.addSql(`drop index "plan_entries_user";`);
    this.addSql(`alter table "plan_entries" drop column "user_id";`);

    this.addSql(`alter table "plans" drop constraint "plans_starts_on_unique";`);
    this.addSql(`alter table "plans" drop column "user_id";`);
    this.addSql(`alter table "plans" add constraint "plans_starts_on_unique" unique ("starts_on");`);

    this.addSql(`alter table "profile" drop constraint "profile_pkey";`);
    this.addSql(`alter table "profile" drop column "user_id";`);
    this.addSql(`alter table "profile" add primary key ("valid_from");`);

    this.addSql(`drop index "recipe_ingredients_user";`);
    this.addSql(`alter table "recipe_ingredients" drop column "user_id";`);

    this.addSql(`alter table "reminder_settings" drop constraint "reminder_settings_user_unique";`);
    this.addSql(`alter table "reminder_settings" drop column "user_id";`);
    this.addSql(`update "reminder_settings" set "id" = 1;`); // by hand: the one row is id 1 again
    this.addSql(`alter table "reminder_settings" add constraint "reminder_settings_id_check" check (id = 1);`);

    this.addSql(`alter table "reminders_sent" drop constraint "reminders_sent_pkey";`);
    this.addSql(`alter table "reminders_sent" drop column "user_id";`);
    this.addSql(`alter table "reminders_sent" add primary key ("date", "kind");`);

    this.addSql(`alter table "set_details" drop constraint "set_details_pkey";`);
    this.addSql(`alter table "set_details" drop column "user_id";`);
    this.addSql(`alter table "set_details" add primary key ("date", "exercise_id", "set_number");`);

    this.addSql(`alter table "set_logs" drop constraint "set_logs_pkey";`);
    this.addSql(`alter table "set_logs" drop column "user_id";`);
    this.addSql(`alter table "set_logs" add primary key ("date", "exercise_id");`);
    // By hand: after the key it refers to is back (the generated one came before it).
    this.addSql(`alter table "set_details" add constraint "set_details_date_exercise_id_foreign" foreign key ("date", "exercise_id") references "set_logs" ("date", "exercise_id") on update no action on delete cascade;`);

    this.addSql(`alter table "setting_changes" drop constraint "setting_changes_pkey";`);
    this.addSql(`alter table "setting_changes" drop column "user_id";`);
    this.addSql(`alter table "setting_changes" add primary key ("exercise_id", "date");`);

    this.addSql(`alter table "skipped_exercises" drop constraint "skipped_exercises_pkey";`);
    this.addSql(`alter table "skipped_exercises" drop column "user_id";`);
    this.addSql(`alter table "skipped_exercises" add primary key ("date", "exercise_id");`);

    this.addSql(`alter table "supplement_intake" drop constraint "supplement_intake_pkey";`);
    this.addSql(`alter table "supplement_intake" drop column "user_id";`);
    this.addSql(`alter table "supplement_intake" add primary key ("supplement_id", "date");`);

    this.addSql(`alter table "supplement_reminders_sent" drop constraint "supplement_reminders_sent_pkey";`);
    this.addSql(`alter table "supplement_reminders_sent" drop column "user_id";`);
    this.addSql(`alter table "supplement_reminders_sent" add primary key ("date", "supplement_id");`);

    this.addSql(`alter table "supplements" drop constraint "supplements_name_unique";`);
    this.addSql(`alter table "supplements" drop column "user_id";`);
    this.addSql(`alter table "supplements" add constraint "supplements_name_unique" unique ("name");`);

    this.addSql(`alter table "training_minutes" drop constraint "training_minutes_pkey";`);
    this.addSql(`alter table "training_minutes" drop column "user_id";`);
    this.addSql(`alter table "training_minutes" add primary key ("date", "activity_code");`);

    this.addSql(`alter table "waist" drop constraint "waist_pkey";`);
    this.addSql(`alter table "waist" drop column "user_id";`);
    this.addSql(`alter table "waist" add primary key ("date");`);

    this.addSql(`alter table "weights" drop constraint "weights_pkey";`);
    this.addSql(`alter table "weights" drop column "user_id";`);
    this.addSql(`alter table "weights" add primary key ("date");`);
  }

}
