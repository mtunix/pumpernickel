import { Migration } from '@mikro-orm/migrations';

export class Migration20261216151413_baseline extends Migration {

  override name = 'Migration20261216151413_baseline';

  override up(): void | Promise<void> {
    this.addSql(`create table \`activities\` (\`id\` integer not null primary key, \`date\` text not null, \`code\` text not null, \`minutes\` real not null, \`kcal\` real not null, \`note\` text not null default '', constraint \`activities_minutes_check\` check (minutes > 0));`);

    this.addSql(`create table \`app_settings\` (\`key\` text not null primary key, \`value\` text not null);`);

    this.addSql(`create table \`combos\` (\`id\` integer not null primary key, \`name\` text not null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, constraint \`combos_name_check\` check (name <> ''));`);

    this.addSql(`create table \`day_efforts\` (\`date\` text not null, \`exercise_id\` integer not null, \`rpe\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`day_efforts_rpe_check\` check (rpe BETWEEN 1 AND 10));`);

    this.addSql(`create table \`day_notes\` (\`date\` text not null primary key, \`note\` text not null);`);

    this.addSql(`create table \`day_status\` (\`date\` text not null primary key, \`complete\` integer not null default 0);`);

    this.addSql(`create table \`exercises\` (\`id\` integer not null primary key, \`name\` text not null, \`measure\` text not null default 'reps', \`archived\` integer not null default 0, \`activity_code\` text null default '02054', \`minutes_per_set\` real not null default 3, \`track\` text not null default 'sets', \`easier\` text null, \`counts_reps\` integer not null default 0, \`bodyweight\` integer not null default 0, \`own_effort\` integer not null default 0, \`timer\` text null, \`setting\` text null, constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted')), constraint \`exercises_easier_check\` check (easier <> ''));`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`name\`);`);

    this.addSql(`create table \`foods\` (\`id\` integer not null primary key, \`kind\` text not null, \`ref_id\` text null, \`name\` text not null, \`brand\` text null, \`unit\` text not null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, \`recipe_weight\` real null, \`recipe_portions\` real null, constraint \`foods_kind_check\` check (kind IN ('own', 'copy', 'recipe')), constraint \`foods_name_check\` check (name <> ''), constraint \`foods_unit_check\` check (unit IN ('g', 'ml')), constraint \`foods_kcal_check\` check (kcal >= 0), constraint \`foods_recipe_weight_check\` check (recipe_weight > 0), constraint \`foods_recipe_portions_check\` check (recipe_portions > 0));`);
    this.addSql(`create unique index \`foods_ref_id_unique\` on \`foods\` (\`ref_id\`);`);

    this.addSql(`create table \`diary_entries\` (\`id\` integer not null primary key, \`date\` text not null, \`meal\` text not null, \`food_id\` integer null, \`name\` text not null, \`brand\` text null, \`amount\` real null, \`unit\` text null, \`portion_name\` text null, \`portion_count\` real null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`created_at\` text not null, \`sort\` integer not null, \`combo_id\` integer null, constraint \`diary_entries_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_name_check\` check (name <> ''), constraint \`diary_entries_amount_check\` check (amount > 0), constraint \`diary_entries_unit_check\` check (unit IN ('g', 'ml')), constraint \`diary_entries_kcal_check\` check (kcal >= 0));`);
    this.addSql(`create index \`diary_entries_date\` on \`diary_entries\` (\`date\`, \`meal\`, \`sort\`);`);
    this.addSql(`create index \`diary_entries_food\` on \`diary_entries\` (\`food_id\`);`);
    this.addSql(`create index \`diary_entries_food_date\` on \`diary_entries\` (\`food_id\`, \`date\`);`);
    this.addSql(`create index \`diary_entries_combo\` on \`diary_entries\` (\`combo_id\`);`);

    this.addSql(`create table \`combo_items\` (\`id\` integer not null primary key, \`combo_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, constraint \`combo_items_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete cascade, constraint \`combo_items_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`combo_items_amount_check\` check (amount > 0));`);
    this.addSql(`create index \`combo_items_combo\` on \`combo_items\` (\`combo_id\`, \`position\`);`);
    this.addSql(`create index \`combo_items_food\` on \`combo_items\` (\`food_id\`);`);

    this.addSql(`create table \`food_barcodes\` (\`barcode\` text not null primary key, \`food_id\` integer not null, \`barcode_key\` text null, constraint \`food_barcodes_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`create unique index \`food_barcodes_barcode_key_unique\` on \`food_barcodes\` (\`barcode_key\`);`);
    this.addSql(`create index \`food_barcodes_food\` on \`food_barcodes\` (\`food_id\`);`);

    this.addSql(`create table \`food_portions\` (\`id\` integer not null primary key, \`food_id\` integer not null, \`name\` text not null, \`amount\` real not null, \`position\` integer not null, constraint \`food_portions_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`food_portions_name_check\` check (name <> ''), constraint \`food_portions_amount_check\` check (amount > 0));`);
    this.addSql(`create unique index \`food_portions_food_id_name_unique\` on \`food_portions\` (\`food_id\`, \`name\`);`);

    this.addSql(`create table \`idempotency_keys\` (\`key\` text not null primary key, \`method\` text not null, \`path\` text not null, \`status\` integer not null, \`body\` text null, \`created_at\` text not null);`);

    this.addSql(`create table \`imported_items\` (\`source\` text not null, \`kind\` text not null, \`key\` text not null, \`row_id\` integer not null, \`imported_at\` text not null, primary key (\`source\`, \`kind\`, \`key\`), constraint \`imported_items_kind_check\` check (kind IN ('intake', 'activity', 'food', 'weight')));`);

    this.addSql(`create table \`meal_names\` (\`meal\` text not null primary key, \`name\` text not null, constraint \`meal_names_name_check\` check (name <> ''));`);

    this.addSql(`create table \`milestones\` (\`id\` integer not null primary key, \`date\` text not null, \`exercise_id\` integer null, \`reps\` integer null, \`weight_kg\` real null, \`note\` text not null default '', \`level_up\` integer not null default 0, constraint \`milestones_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`muscle_groups\` (\`id\` integer not null primary key, \`name\` text not null, constraint \`muscle_groups_name_check\` check (name <> ''));`);
    this.addSql(`create unique index \`muscle_groups_name_unique\` on \`muscle_groups\` (\`name\`);`);

    this.addSql(`create table \`exercise_groups\` (\`exercise_id\` integer not null, \`group_id\` integer not null, primary key (\`exercise_id\`, \`group_id\`), constraint \`exercise_groups_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`exercise_groups_group_id_foreign\` foreign key (\`group_id\`) references \`muscle_groups\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`plans\` (\`id\` integer not null primary key, \`starts_on\` text not null, \`note\` text not null default '');`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`starts_on\`);`);

    this.addSql(`create table \`plan_entries\` (\`id\` integer not null primary key, \`plan_id\` integer null, \`weekday\` integer not null, \`position\` integer null, \`exercise_id\` integer not null, \`sets\` text not null, \`reps\` text not null, \`notes\` text not null, \`optional\` integer not null, constraint \`plan_entries_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_weekday_check\` check (weekday BETWEEN 1 AND 7));`);
    this.addSql(`create index \`plan_entries_plan\` on \`plan_entries\` (\`plan_id\`, \`weekday\`);`);

    this.addSql(`create table \`profile\` (\`valid_from\` text not null primary key, \`sex\` text not null, \`birth_date\` text not null, \`height_cm\` real not null, \`pal\` real not null, \`goal\` text not null, \`goal_mode\` text not null, \`rate_pct\` real not null, \`fixed_kcal\` real not null, \`macro_mode\` text not null, \`protein_per_kg\` real not null, \`fat_per_kg\` real not null, \`protein_pct\` real not null, \`carbs_pct\` real not null, \`fat_pct\` real not null, \`activity_share\` real not null, \`fibre_min_g\` real not null, \`salt_max_g\` real not null, \`sugar_max_pct\` real not null, \`saturated_fat_max_pct\` real not null, \`tdee_mode\` text not null, \`adaptive_base_kcal\` real null, \`goal_weight_kg\` real null, \`adaptive_activity_kcal\` real null, constraint \`profile_sex_check\` check (sex IN ('male', 'female')), constraint \`profile_height_cm_check\` check (height_cm BETWEEN 100 AND 250), constraint \`profile_pal_check\` check (pal BETWEEN 1 AND 2.5), constraint \`profile_goal_check\` check (goal IN ('cut', 'maintain', 'gain')), constraint \`profile_goal_mode_check\` check (goal_mode IN ('rate', 'kcal')), constraint \`profile_rate_pct_check\` check (rate_pct BETWEEN 0 AND 2), constraint \`profile_fixed_kcal_check\` check (fixed_kcal BETWEEN 0 AND 1500), constraint \`profile_macro_mode_check\` check (macro_mode IN ('perKg', 'ratio')), constraint \`profile_protein_per_kg_check\` check (protein_per_kg >= 0), constraint \`profile_fat_per_kg_check\` check (fat_per_kg >= 0), constraint \`profile_activity_share_check\` check (activity_share BETWEEN 0 AND 1), constraint \`profile_tdee_mode_check\` check (tdee_mode IN ('formula', 'adaptive')), constraint \`profile_goal_weight_kg_check\` check (goal_weight_kg BETWEEN 20 AND 400), constraint \`profile_adaptive_activity_kcal_check\` check (adaptive_activity_kcal >= 0), constraint \`profile_pct_check\` check (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01));`);

    this.addSql(`create table \`recipe_ingredients\` (\`id\` integer not null primary key, \`recipe_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, constraint \`recipe_ingredients_recipe_id_foreign\` foreign key (\`recipe_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`recipe_ingredients_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`recipe_ingredients_amount_check\` check (amount > 0));`);
    this.addSql(`create index \`recipe_ingredients_recipe\` on \`recipe_ingredients\` (\`recipe_id\`, \`position\`);`);
    this.addSql(`create index \`recipe_ingredients_food\` on \`recipe_ingredients\` (\`food_id\`);`);

    this.addSql(`create table \`reminders_sent\` (\`date\` text not null, \`kind\` text not null, \`sent_at\` text not null, primary key (\`date\`, \`kind\`), constraint \`reminders_sent_kind_check\` check (kind IN ('weighIn', 'logged')));`);

    this.addSql(`create table \`reminder_settings\` (\`id\` integer not null primary key, \`enabled\` integer not null default 0, \`server_url\` text null, \`topic\` text not null default 'training', \`weigh_in_by\` text null default '10:00', \`logged_by\` text null default '20:00', constraint \`reminder_settings_id_check\` check (id = 1));`);

    this.addSql(`create table \`set_logs\` (\`date\` text not null, \`exercise_id\` integer not null, \`sets_done\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`set_logs_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`set_details\` (\`date\` text not null, \`exercise_id\` integer not null, \`set_number\` integer not null, \`reps\` integer null, \`weight_kg\` real null, \`easier_reps\` integer null, \`timed_reps\` integer null, primary key (\`date\`, \`exercise_id\`, \`set_number\`), constraint \`set_details_date_exercise_id_foreign\` foreign key (\`date\`, \`exercise_id\`) references \`set_logs\` (\`date\`, \`exercise_id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`setting_changes\` (\`exercise_id\` integer not null, \`date\` text not null, \`value\` real not null, primary key (\`exercise_id\`, \`date\`), constraint \`setting_changes_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`skipped_exercises\` (\`date\` text not null, \`exercise_id\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`skipped_exercises_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`supplements\` (\`id\` integer not null primary key, \`name\` text not null, \`dose\` real not null, \`unit\` text not null, \`water_kg\` real null, \`archived\` integer not null default 0, \`position\` integer not null default 0, \`step\` real null, \`remind_at\` text null, constraint \`supplements_name_check\` check (trim(name) <> ''), constraint \`supplements_dose_check\` check (dose > 0), constraint \`supplements_water_kg_check\` check (water_kg BETWEEN 0 AND 3), constraint \`supplements_step_check\` check (step > 0));`);
    this.addSql(`create unique index \`supplements_name_unique\` on \`supplements\` (\`name\`);`);

    this.addSql(`create table \`supplement_intake\` (\`supplement_id\` integer not null, \`date\` text not null, \`amount\` real not null, primary key (\`supplement_id\`, \`date\`), constraint \`supplement_intake_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade, constraint \`supplement_intake_amount_check\` check (amount > 0));`);

    this.addSql(`create table \`supplement_reminders_sent\` (\`date\` text not null, \`supplement_id\` integer not null, \`sent_at\` text not null, primary key (\`date\`, \`supplement_id\`), constraint \`supplement_reminders_sent_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`training_minutes\` (\`date\` text not null, \`activity_code\` text not null, \`minutes\` real not null, primary key (\`date\`, \`activity_code\`), constraint \`training_minutes_minutes_check\` check (minutes >= 0));`);

    this.addSql(`create table \`waist\` (\`date\` text not null primary key, \`cm\` real not null, \`neck_cm\` real null, constraint \`waist_cm_check\` check (cm BETWEEN 30 AND 250), constraint \`waist_neck_cm_check\` check (neck_cm BETWEEN 20 AND 80));`);

    this.addSql(`create table \`weights\` (\`date\` text not null primary key, \`kg\` real not null, constraint \`weights_kg_check\` check (kg BETWEEN 20 AND 400));`);
  }

}
