import { Migration } from '@mikro-orm/migrations';

export class Migration20261216220554_owners extends Migration {

  override name = 'Migration20261216220554_owners';

  override up(): void | Promise<void> {
    // By hand (the generated one added NOT NULL columns to tables with rows, which SQLite refuses): every table of
    // someone's data made again with user_id (first where it leads the primary key, else last) and its new keys.
    // Every row is the first user's (the oldest admin, made by the users migration), and keeps its rowid, so the order
    // of the rows stays (the order /api/export.json lists them in). (The migrator runs this with the foreign keys off,
    // and checks them after.)
    this.addSql(`create table \`muscle_groups__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`user_id\` text not null, constraint \`muscle_groups_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`muscle_groups_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`muscle_groups__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`user_id\`) select \`rowid\`, \`id\`, \`name\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`muscle_groups\`;`);
    this.addSql(`drop table \`muscle_groups\`;`);
    this.addSql(`alter table \`muscle_groups__temp_alter\` rename to \`muscle_groups\`;`);
    this.addSql(`create unique index \`muscle_groups_name_unique\` on \`muscle_groups\` (\`user_id\`, \`name\`);`);

    this.addSql(`create table \`exercises__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`measure\` text not null default 'reps', \`archived\` integer not null default 0, \`activity_code\` text null default '02054', \`minutes_per_set\` real not null default 3, \`track\` text not null default 'sets', \`easier\` text null, \`counts_reps\` integer not null default 0, \`bodyweight\` integer not null default 0, \`own_effort\` integer not null default 0, \`timer\` text null, \`setting\` text null, \`user_id\` text not null, constraint \`exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted')), constraint \`exercises_easier_check\` check (easier <> ''));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, \`user_id\`) select \`rowid\`, \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`exercises\`;`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`user_id\`, \`name\`);`);

    this.addSql(`create table \`exercise_groups__temp_alter\` (\`user_id\` text not null, \`exercise_id\` integer not null, \`group_id\` integer not null, primary key (\`user_id\`, \`exercise_id\`, \`group_id\`), constraint \`exercise_groups_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`exercise_groups_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`exercise_groups_group_id_foreign\` foreign key (\`group_id\`) references \`muscle_groups\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`exercise_groups__temp_alter\` (\`rowid\`, \`exercise_id\`, \`group_id\`, \`user_id\`) select \`rowid\`, \`exercise_id\`, \`group_id\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`exercise_groups\`;`);
    this.addSql(`drop table \`exercise_groups\`;`);
    this.addSql(`alter table \`exercise_groups__temp_alter\` rename to \`exercise_groups\`;`);

    this.addSql(`create table \`plans__temp_alter\` (\`id\` integer not null primary key, \`starts_on\` text not null, \`note\` text not null default '', \`user_id\` text not null, constraint \`plans_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`plans__temp_alter\` (\`rowid\`, \`id\`, \`starts_on\`, \`note\`, \`user_id\`) select \`rowid\`, \`id\`, \`starts_on\`, \`note\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`plans\`;`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`user_id\`, \`starts_on\`);`);

    this.addSql(`create table \`plan_entries__temp_alter\` (\`id\` integer not null primary key, \`plan_id\` integer null, \`weekday\` integer not null, \`position\` integer null, \`exercise_id\` integer not null, \`sets\` text not null, \`reps\` text not null, \`notes\` text not null, \`optional\` integer not null, \`user_id\` text not null, constraint \`plan_entries_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_weekday_check\` check (weekday BETWEEN 1 AND 7));`);
    this.addSql(`insert into \`plan_entries__temp_alter\` (\`rowid\`, \`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\`, \`user_id\`) select \`rowid\`, \`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`plan_entries\`;`);
    this.addSql(`drop table \`plan_entries\`;`);
    this.addSql(`alter table \`plan_entries__temp_alter\` rename to \`plan_entries\`;`);
    this.addSql(`create index \`plan_entries_plan\` on \`plan_entries\` (\`plan_id\`, \`weekday\`);`);
    this.addSql(`create index \`plan_entries_user\` on \`plan_entries\` (\`user_id\`);`);

    this.addSql(`create table \`set_logs__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`exercise_id\` integer not null, \`sets_done\` integer not null, primary key (\`user_id\`, \`date\`, \`exercise_id\`), constraint \`set_logs_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`set_logs_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`set_logs__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`sets_done\`, \`user_id\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`sets_done\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`set_logs\`;`);
    this.addSql(`drop table \`set_logs\`;`);
    this.addSql(`alter table \`set_logs__temp_alter\` rename to \`set_logs\`;`);

    this.addSql(`create table \`set_details__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`exercise_id\` integer not null, \`set_number\` integer not null, \`reps\` integer null, \`weight_kg\` real null, \`easier_reps\` integer null, \`timed_reps\` integer null, primary key (\`user_id\`, \`date\`, \`exercise_id\`, \`set_number\`), constraint \`set_details_user_id_date_exercise_id_foreign\` foreign key (\`user_id\`, \`date\`, \`exercise_id\`) references \`set_logs\` (\`user_id\`, \`date\`, \`exercise_id\`) on update no action on delete cascade, constraint \`set_details_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`set_details__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`set_number\`, \`reps\`, \`weight_kg\`, \`easier_reps\`, \`timed_reps\`, \`user_id\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`set_number\`, \`reps\`, \`weight_kg\`, \`easier_reps\`, \`timed_reps\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`set_details\`;`);
    this.addSql(`drop table \`set_details\`;`);
    this.addSql(`alter table \`set_details__temp_alter\` rename to \`set_details\`;`);

    this.addSql(`create table \`skipped_exercises__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`exercise_id\` integer not null, primary key (\`user_id\`, \`date\`, \`exercise_id\`), constraint \`skipped_exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`skipped_exercises_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`skipped_exercises__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`user_id\`) select \`rowid\`, \`date\`, \`exercise_id\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`skipped_exercises\`;`);
    this.addSql(`drop table \`skipped_exercises\`;`);
    this.addSql(`alter table \`skipped_exercises__temp_alter\` rename to \`skipped_exercises\`;`);

    this.addSql(`create table \`day_notes__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`note\` text not null, primary key (\`user_id\`, \`date\`), constraint \`day_notes_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`day_notes__temp_alter\` (\`rowid\`, \`date\`, \`note\`, \`user_id\`) select \`rowid\`, \`date\`, \`note\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`day_notes\`;`);
    this.addSql(`drop table \`day_notes\`;`);
    this.addSql(`alter table \`day_notes__temp_alter\` rename to \`day_notes\`;`);

    this.addSql(`create table \`day_efforts__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`exercise_id\` integer not null, \`rpe\` integer not null, primary key (\`user_id\`, \`date\`, \`exercise_id\`), constraint \`day_efforts_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`day_efforts_rpe_check\` check (rpe BETWEEN 1 AND 10));`);
    this.addSql(`insert into \`day_efforts__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`rpe\`, \`user_id\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`rpe\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`day_efforts\`;`);
    this.addSql(`drop table \`day_efforts\`;`);
    this.addSql(`alter table \`day_efforts__temp_alter\` rename to \`day_efforts\`;`);

    this.addSql(`create table \`milestones__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`exercise_id\` integer null, \`reps\` integer null, \`weight_kg\` real null, \`note\` text not null default '', \`level_up\` integer not null default 0, \`user_id\` text not null, constraint \`milestones_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`milestones_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`milestones__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`exercise_id\`, \`reps\`, \`weight_kg\`, \`note\`, \`level_up\`, \`user_id\`) select \`rowid\`, \`id\`, \`date\`, \`exercise_id\`, \`reps\`, \`weight_kg\`, \`note\`, \`level_up\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`milestones\`;`);
    this.addSql(`drop table \`milestones\`;`);
    this.addSql(`alter table \`milestones__temp_alter\` rename to \`milestones\`;`);
    this.addSql(`create index \`milestones_user\` on \`milestones\` (\`user_id\`);`);

    this.addSql(`create table \`setting_changes__temp_alter\` (\`user_id\` text not null, \`exercise_id\` integer not null, \`date\` text not null, \`value\` real not null, primary key (\`user_id\`, \`exercise_id\`, \`date\`), constraint \`setting_changes_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`setting_changes_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`setting_changes__temp_alter\` (\`rowid\`, \`exercise_id\`, \`date\`, \`value\`, \`user_id\`) select \`rowid\`, \`exercise_id\`, \`date\`, \`value\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`setting_changes\`;`);
    this.addSql(`drop table \`setting_changes\`;`);
    this.addSql(`alter table \`setting_changes__temp_alter\` rename to \`setting_changes\`;`);

    this.addSql(`create table \`profile__temp_alter\` (\`user_id\` text not null, \`valid_from\` text not null, \`sex\` text not null, \`birth_date\` text not null, \`height_cm\` real not null, \`pal\` real not null, \`goal\` text not null, \`goal_mode\` text not null, \`rate_pct\` real not null, \`fixed_kcal\` real not null, \`macro_mode\` text not null, \`protein_per_kg\` real not null, \`fat_per_kg\` real not null, \`protein_pct\` real not null, \`carbs_pct\` real not null, \`fat_pct\` real not null, \`activity_share\` real not null, \`fibre_min_g\` real not null, \`salt_max_g\` real not null, \`sugar_max_pct\` real not null, \`saturated_fat_max_pct\` real not null, \`tdee_mode\` text not null, \`adaptive_base_kcal\` real null, \`goal_weight_kg\` real null, \`adaptive_activity_kcal\` real null, primary key (\`user_id\`, \`valid_from\`), constraint \`profile_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`profile_sex_check\` check (sex IN ('male', 'female')), constraint \`profile_height_cm_check\` check (height_cm BETWEEN 100 AND 250), constraint \`profile_pal_check\` check (pal BETWEEN 1 AND 2.5), constraint \`profile_goal_check\` check (goal IN ('cut', 'maintain', 'gain')), constraint \`profile_goal_mode_check\` check (goal_mode IN ('rate', 'kcal')), constraint \`profile_rate_pct_check\` check (rate_pct BETWEEN 0 AND 2), constraint \`profile_fixed_kcal_check\` check (fixed_kcal BETWEEN 0 AND 1500), constraint \`profile_macro_mode_check\` check (macro_mode IN ('perKg', 'ratio')), constraint \`profile_protein_per_kg_check\` check (protein_per_kg >= 0), constraint \`profile_fat_per_kg_check\` check (fat_per_kg >= 0), constraint \`profile_activity_share_check\` check (activity_share BETWEEN 0 AND 1), constraint \`profile_tdee_mode_check\` check (tdee_mode IN ('formula', 'adaptive')), constraint \`profile_goal_weight_kg_check\` check (goal_weight_kg BETWEEN 20 AND 400), constraint \`profile_adaptive_activity_kcal_check\` check (adaptive_activity_kcal >= 0), constraint \`profile_pct_check\` check (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01));`);
    this.addSql(`insert into \`profile__temp_alter\` (\`rowid\`, \`valid_from\`, \`sex\`, \`birth_date\`, \`height_cm\`, \`pal\`, \`goal\`, \`goal_mode\`, \`rate_pct\`, \`fixed_kcal\`, \`macro_mode\`, \`protein_per_kg\`, \`fat_per_kg\`, \`protein_pct\`, \`carbs_pct\`, \`fat_pct\`, \`activity_share\`, \`fibre_min_g\`, \`salt_max_g\`, \`sugar_max_pct\`, \`saturated_fat_max_pct\`, \`tdee_mode\`, \`adaptive_base_kcal\`, \`goal_weight_kg\`, \`adaptive_activity_kcal\`, \`user_id\`) select \`rowid\`, \`valid_from\`, \`sex\`, \`birth_date\`, \`height_cm\`, \`pal\`, \`goal\`, \`goal_mode\`, \`rate_pct\`, \`fixed_kcal\`, \`macro_mode\`, \`protein_per_kg\`, \`fat_per_kg\`, \`protein_pct\`, \`carbs_pct\`, \`fat_pct\`, \`activity_share\`, \`fibre_min_g\`, \`salt_max_g\`, \`sugar_max_pct\`, \`saturated_fat_max_pct\`, \`tdee_mode\`, \`adaptive_base_kcal\`, \`goal_weight_kg\`, \`adaptive_activity_kcal\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`profile\`;`);
    this.addSql(`drop table \`profile\`;`);
    this.addSql(`alter table \`profile__temp_alter\` rename to \`profile\`;`);

    this.addSql(`create table \`weights__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`kg\` real not null, primary key (\`user_id\`, \`date\`), constraint \`weights_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`weights_kg_check\` check (kg BETWEEN 20 AND 400));`);
    this.addSql(`insert into \`weights__temp_alter\` (\`rowid\`, \`date\`, \`kg\`, \`user_id\`) select \`rowid\`, \`date\`, \`kg\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`weights\`;`);
    this.addSql(`drop table \`weights\`;`);
    this.addSql(`alter table \`weights__temp_alter\` rename to \`weights\`;`);

    this.addSql(`create table \`waist__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`cm\` real not null, \`neck_cm\` real null, primary key (\`user_id\`, \`date\`), constraint \`waist_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`waist_cm_check\` check (cm BETWEEN 30 AND 250), constraint \`waist_neck_cm_check\` check (neck_cm BETWEEN 20 AND 80));`);
    this.addSql(`insert into \`waist__temp_alter\` (\`rowid\`, \`date\`, \`cm\`, \`neck_cm\`, \`user_id\`) select \`rowid\`, \`date\`, \`cm\`, \`neck_cm\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`waist\`;`);
    this.addSql(`drop table \`waist\`;`);
    this.addSql(`alter table \`waist__temp_alter\` rename to \`waist\`;`);

    this.addSql(`create table \`activities__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`code\` text not null, \`minutes\` real not null, \`kcal\` real not null, \`note\` text not null default '', \`user_id\` text not null, constraint \`activities_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`activities_minutes_check\` check (minutes > 0));`);
    this.addSql(`insert into \`activities__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`code\`, \`minutes\`, \`kcal\`, \`note\`, \`user_id\`) select \`rowid\`, \`id\`, \`date\`, \`code\`, \`minutes\`, \`kcal\`, \`note\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`activities\`;`);
    this.addSql(`drop table \`activities\`;`);
    this.addSql(`alter table \`activities__temp_alter\` rename to \`activities\`;`);
    this.addSql(`create index \`activities_user\` on \`activities\` (\`user_id\`);`);

    this.addSql(`create table \`training_minutes__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`activity_code\` text not null, \`minutes\` real not null, primary key (\`user_id\`, \`date\`, \`activity_code\`), constraint \`training_minutes_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`training_minutes_minutes_check\` check (minutes >= 0));`);
    this.addSql(`insert into \`training_minutes__temp_alter\` (\`rowid\`, \`date\`, \`activity_code\`, \`minutes\`, \`user_id\`) select \`rowid\`, \`date\`, \`activity_code\`, \`minutes\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`training_minutes\`;`);
    this.addSql(`drop table \`training_minutes\`;`);
    this.addSql(`alter table \`training_minutes__temp_alter\` rename to \`training_minutes\`;`);

    this.addSql(`create table \`foods__temp_alter\` (\`id\` integer not null primary key, \`kind\` text not null, \`ref_id\` text null, \`name\` text not null, \`brand\` text null, \`unit\` text not null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, \`recipe_weight\` real null, \`recipe_portions\` real null, \`user_id\` text not null, constraint \`foods_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`foods_kind_check\` check (kind IN ('own', 'copy', 'recipe')), constraint \`foods_name_check\` check (name <> ''), constraint \`foods_unit_check\` check (unit IN ('g', 'ml')), constraint \`foods_kcal_check\` check (kcal >= 0), constraint \`foods_recipe_weight_check\` check (recipe_weight > 0), constraint \`foods_recipe_portions_check\` check (recipe_portions > 0));`);
    this.addSql(`insert into \`foods__temp_alter\` (\`rowid\`, \`id\`, \`kind\`, \`ref_id\`, \`name\`, \`brand\`, \`unit\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, \`recipe_weight\`, \`recipe_portions\`, \`user_id\`) select \`rowid\`, \`id\`, \`kind\`, \`ref_id\`, \`name\`, \`brand\`, \`unit\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, \`recipe_weight\`, \`recipe_portions\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`foods\`;`);
    this.addSql(`drop table \`foods\`;`);
    this.addSql(`alter table \`foods__temp_alter\` rename to \`foods\`;`);
    this.addSql(`create unique index \`foods_ref_id_unique\` on \`foods\` (\`user_id\`, \`ref_id\`);`);

    this.addSql(`create table \`food_barcodes__temp_alter\` (\`user_id\` text not null, \`barcode\` text not null, \`food_id\` integer not null, \`barcode_key\` text null, \`position\` integer not null default 0, primary key (\`user_id\`, \`barcode\`), constraint \`food_barcodes_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`food_barcodes_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`food_barcodes__temp_alter\` (\`rowid\`, \`barcode\`, \`food_id\`, \`barcode_key\`, \`position\`, \`user_id\`) select \`rowid\`, \`barcode\`, \`food_id\`, \`barcode_key\`, \`position\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`food_barcodes\`;`);
    this.addSql(`drop table \`food_barcodes\`;`);
    this.addSql(`alter table \`food_barcodes__temp_alter\` rename to \`food_barcodes\`;`);
    this.addSql(`create index \`food_barcodes_food\` on \`food_barcodes\` (\`food_id\`);`);
    this.addSql(`create unique index \`food_barcodes_barcode_key_unique\` on \`food_barcodes\` (\`user_id\`, \`barcode_key\`);`);

    this.addSql(`create table \`food_portions__temp_alter\` (\`id\` integer not null primary key, \`food_id\` integer not null, \`name\` text not null, \`amount\` real not null, \`position\` integer not null, \`user_id\` text not null, constraint \`food_portions_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`food_portions_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`food_portions_name_check\` check (name <> ''), constraint \`food_portions_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`food_portions__temp_alter\` (\`rowid\`, \`id\`, \`food_id\`, \`name\`, \`amount\`, \`position\`, \`user_id\`) select \`rowid\`, \`id\`, \`food_id\`, \`name\`, \`amount\`, \`position\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`food_portions\`;`);
    this.addSql(`drop table \`food_portions\`;`);
    this.addSql(`alter table \`food_portions__temp_alter\` rename to \`food_portions\`;`);
    this.addSql(`create index \`food_portions_user\` on \`food_portions\` (\`user_id\`);`);
    this.addSql(`create unique index \`food_portions_food_id_name_unique\` on \`food_portions\` (\`food_id\`, \`name\`);`);

    this.addSql(`create table \`meal_names__temp_alter\` (\`user_id\` text not null, \`meal\` text not null, \`name\` text not null, primary key (\`user_id\`, \`meal\`), constraint \`meal_names_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`meal_names_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`meal_names__temp_alter\` (\`rowid\`, \`meal\`, \`name\`, \`user_id\`) select \`rowid\`, \`meal\`, \`name\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`meal_names\`;`);
    this.addSql(`drop table \`meal_names\`;`);
    this.addSql(`alter table \`meal_names__temp_alter\` rename to \`meal_names\`;`);

    this.addSql(`create table \`diary_entries__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`meal\` text not null, \`food_id\` integer null, \`name\` text not null, \`brand\` text null, \`amount\` real null, \`unit\` text null, \`portion_name\` text null, \`portion_count\` real null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`created_at\` text not null, \`sort\` integer not null, \`combo_id\` integer null, \`user_id\` text not null, constraint \`diary_entries_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`diary_entries_name_check\` check (name <> ''), constraint \`diary_entries_amount_check\` check (amount > 0), constraint \`diary_entries_unit_check\` check (unit IN ('g', 'ml')), constraint \`diary_entries_kcal_check\` check (kcal >= 0));`);
    this.addSql(`insert into \`diary_entries__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`meal\`, \`food_id\`, \`name\`, \`brand\`, \`amount\`, \`unit\`, \`portion_name\`, \`portion_count\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`created_at\`, \`sort\`, \`combo_id\`, \`user_id\`) select \`rowid\`, \`id\`, \`date\`, \`meal\`, \`food_id\`, \`name\`, \`brand\`, \`amount\`, \`unit\`, \`portion_name\`, \`portion_count\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`created_at\`, \`sort\`, \`combo_id\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`diary_entries\`;`);
    this.addSql(`drop table \`diary_entries\`;`);
    this.addSql(`alter table \`diary_entries__temp_alter\` rename to \`diary_entries\`;`);
    this.addSql(`create index \`diary_entries_date\` on \`diary_entries\` (\`user_id\`, \`date\`, \`meal\`, \`sort\`);`);
    this.addSql(`create index \`diary_entries_food\` on \`diary_entries\` (\`food_id\`);`);
    this.addSql(`create index \`diary_entries_food_date\` on \`diary_entries\` (\`food_id\`, \`date\`);`);
    this.addSql(`create index \`diary_entries_combo\` on \`diary_entries\` (\`combo_id\`);`);

    this.addSql(`create table \`day_status__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`complete\` integer not null default 0, primary key (\`user_id\`, \`date\`), constraint \`day_status_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`day_status__temp_alter\` (\`rowid\`, \`date\`, \`complete\`, \`user_id\`) select \`rowid\`, \`date\`, \`complete\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`day_status\`;`);
    this.addSql(`drop table \`day_status\`;`);
    this.addSql(`alter table \`day_status__temp_alter\` rename to \`day_status\`;`);

    this.addSql(`create table \`recipe_ingredients__temp_alter\` (\`id\` integer not null primary key, \`recipe_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, \`user_id\` text not null, constraint \`recipe_ingredients_recipe_id_foreign\` foreign key (\`recipe_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`recipe_ingredients_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`recipe_ingredients_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`recipe_ingredients_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`recipe_ingredients__temp_alter\` (\`rowid\`, \`id\`, \`recipe_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`, \`user_id\`) select \`rowid\`, \`id\`, \`recipe_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`recipe_ingredients\`;`);
    this.addSql(`drop table \`recipe_ingredients\`;`);
    this.addSql(`alter table \`recipe_ingredients__temp_alter\` rename to \`recipe_ingredients\`;`);
    this.addSql(`create index \`recipe_ingredients_recipe\` on \`recipe_ingredients\` (\`recipe_id\`, \`position\`);`);
    this.addSql(`create index \`recipe_ingredients_food\` on \`recipe_ingredients\` (\`food_id\`);`);
    this.addSql(`create index \`recipe_ingredients_user\` on \`recipe_ingredients\` (\`user_id\`);`);

    this.addSql(`create table \`combos__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, \`user_id\` text not null, constraint \`combos_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`combos_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`combos__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, \`user_id\`) select \`rowid\`, \`id\`, \`name\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`combos\`;`);
    this.addSql(`drop table \`combos\`;`);
    this.addSql(`alter table \`combos__temp_alter\` rename to \`combos\`;`);
    this.addSql(`create index \`combos_user\` on \`combos\` (\`user_id\`);`);

    this.addSql(`create table \`combo_items__temp_alter\` (\`id\` integer not null primary key, \`combo_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, \`user_id\` text not null, constraint \`combo_items_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete cascade, constraint \`combo_items_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`combo_items_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`combo_items_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`combo_items__temp_alter\` (\`rowid\`, \`id\`, \`combo_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`, \`user_id\`) select \`rowid\`, \`id\`, \`combo_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`combo_items\`;`);
    this.addSql(`drop table \`combo_items\`;`);
    this.addSql(`alter table \`combo_items__temp_alter\` rename to \`combo_items\`;`);
    this.addSql(`create index \`combo_items_combo\` on \`combo_items\` (\`combo_id\`, \`position\`);`);
    this.addSql(`create index \`combo_items_food\` on \`combo_items\` (\`food_id\`);`);
    this.addSql(`create index \`combo_items_user\` on \`combo_items\` (\`user_id\`);`);

    this.addSql(`create table \`imported_items__temp_alter\` (\`user_id\` text not null, \`source\` text not null, \`kind\` text not null, \`key\` text not null, \`row_id\` integer null, \`imported_at\` text not null, primary key (\`user_id\`, \`source\`, \`kind\`, \`key\`), constraint \`imported_items_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`imported_items_kind_check\` check (kind IN ('intake', 'activity', 'food', 'weight')));`);
    this.addSql(`insert into \`imported_items__temp_alter\` (\`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\`, \`user_id\`) select \`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`imported_items\`;`);
    this.addSql(`drop table \`imported_items\`;`);
    this.addSql(`alter table \`imported_items__temp_alter\` rename to \`imported_items\`;`);

    this.addSql(`create table \`idempotency_keys__temp_alter\` (\`user_id\` text not null, \`key\` text not null, \`method\` text not null, \`path\` text not null, \`status\` integer not null, \`body\` text null, \`created_at\` text not null, primary key (\`user_id\`, \`key\`), constraint \`idempotency_keys_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`idempotency_keys__temp_alter\` (\`rowid\`, \`key\`, \`method\`, \`path\`, \`status\`, \`body\`, \`created_at\`, \`user_id\`) select \`rowid\`, \`key\`, \`method\`, \`path\`, \`status\`, \`body\`, \`created_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`idempotency_keys\`;`);
    this.addSql(`drop table \`idempotency_keys\`;`);
    this.addSql(`alter table \`idempotency_keys__temp_alter\` rename to \`idempotency_keys\`;`);

    this.addSql(`create table \`reminder_settings__temp_alter\` (\`id\` integer not null primary key, \`enabled\` integer not null default 0, \`server_url\` text null, \`topic\` text not null default 'training', \`weigh_in_by\` text null default '10:00', \`logged_by\` text null default '20:00', \`user_id\` text not null, constraint \`reminder_settings_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`reminder_settings__temp_alter\` (\`rowid\`, \`id\`, \`enabled\`, \`server_url\`, \`topic\`, \`weigh_in_by\`, \`logged_by\`, \`user_id\`) select \`rowid\`, \`id\`, \`enabled\`, \`server_url\`, \`topic\`, \`weigh_in_by\`, \`logged_by\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`reminder_settings\`;`);
    this.addSql(`drop table \`reminder_settings\`;`);
    this.addSql(`alter table \`reminder_settings__temp_alter\` rename to \`reminder_settings\`;`);
    this.addSql(`create unique index \`reminder_settings_user_unique\` on \`reminder_settings\` (\`user_id\`);`);

    this.addSql(`create table \`reminders_sent__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`kind\` text not null, \`sent_at\` text not null, primary key (\`user_id\`, \`date\`, \`kind\`), constraint \`reminders_sent_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`reminders_sent_kind_check\` check (kind IN ('weighIn', 'logged')));`);
    this.addSql(`insert into \`reminders_sent__temp_alter\` (\`rowid\`, \`date\`, \`kind\`, \`sent_at\`, \`user_id\`) select \`rowid\`, \`date\`, \`kind\`, \`sent_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`reminders_sent\`;`);
    this.addSql(`drop table \`reminders_sent\`;`);
    this.addSql(`alter table \`reminders_sent__temp_alter\` rename to \`reminders_sent\`;`);

    this.addSql(`create table \`supplements__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`dose\` real not null, \`unit\` text not null, \`water_kg\` real null, \`archived\` integer not null default 0, \`position\` integer not null default 0, \`step\` real null, \`remind_at\` text null, \`user_id\` text not null, constraint \`supplements_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`supplements_name_check\` check (trim(name) <> ''), constraint \`supplements_dose_check\` check (dose > 0), constraint \`supplements_water_kg_check\` check (water_kg BETWEEN 0 AND 3), constraint \`supplements_step_check\` check (step > 0));`);
    this.addSql(`insert into \`supplements__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\`, \`user_id\`) select \`rowid\`, \`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`supplements\`;`);
    this.addSql(`drop table \`supplements\`;`);
    this.addSql(`alter table \`supplements__temp_alter\` rename to \`supplements\`;`);
    this.addSql(`create unique index \`supplements_name_unique\` on \`supplements\` (\`user_id\`, \`name\`);`);

    this.addSql(`create table \`supplement_intake__temp_alter\` (\`user_id\` text not null, \`supplement_id\` integer not null, \`date\` text not null, \`amount\` real not null, primary key (\`user_id\`, \`supplement_id\`, \`date\`), constraint \`supplement_intake_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`supplement_intake_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade, constraint \`supplement_intake_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`supplement_intake__temp_alter\` (\`rowid\`, \`supplement_id\`, \`date\`, \`amount\`, \`user_id\`) select \`rowid\`, \`supplement_id\`, \`date\`, \`amount\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`supplement_intake\`;`);
    this.addSql(`drop table \`supplement_intake\`;`);
    this.addSql(`alter table \`supplement_intake__temp_alter\` rename to \`supplement_intake\`;`);

    this.addSql(`create table \`supplement_reminders_sent__temp_alter\` (\`user_id\` text not null, \`date\` text not null, \`supplement_id\` integer not null, \`sent_at\` text not null, primary key (\`user_id\`, \`date\`, \`supplement_id\`), constraint \`supplement_reminders_sent_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`supplement_reminders_sent_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`supplement_reminders_sent__temp_alter\` (\`rowid\`, \`date\`, \`supplement_id\`, \`sent_at\`, \`user_id\`) select \`rowid\`, \`date\`, \`supplement_id\`, \`sent_at\`, (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1) from \`supplement_reminders_sent\`;`);
    this.addSql(`drop table \`supplement_reminders_sent\`;`);
    this.addSql(`alter table \`supplement_reminders_sent__temp_alter\` rename to \`supplement_reminders_sent\`;`);
  }

  override down(): void | Promise<void> {
    // By hand: the tables as they were, with the first user's rows only (their keys then held one person's data).
    this.addSql(`create table \`muscle_groups__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, constraint \`muscle_groups_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`muscle_groups__temp_alter\` (\`rowid\`, \`id\`, \`name\`) select \`rowid\`, \`id\`, \`name\` from \`muscle_groups\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`muscle_groups\`;`);
    this.addSql(`alter table \`muscle_groups__temp_alter\` rename to \`muscle_groups\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`muscle_groups_name_unique\` on \`muscle_groups\` (\`name\`);`);

    this.addSql(`create table \`exercises__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`measure\` text not null default 'reps', \`archived\` integer not null default 0, \`activity_code\` text null default '02054', \`minutes_per_set\` real not null default 3, \`track\` text not null default 'sets', \`easier\` text null, \`counts_reps\` integer not null default 0, \`bodyweight\` integer not null default 0, \`own_effort\` integer not null default 0, \`timer\` text null, \`setting\` text null, constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted')), constraint \`exercises_easier_check\` check (easier <> ''));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`) select \`rowid\`, \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\` from \`exercises\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`exercises_name_unique\` on \`exercises\` (\`name\`);`);

    this.addSql(`create table \`exercise_groups__temp_alter\` (\`exercise_id\` integer not null, \`group_id\` integer not null, primary key (\`exercise_id\`, \`group_id\`), constraint \`exercise_groups_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`exercise_groups_group_id_foreign\` foreign key (\`group_id\`) references \`muscle_groups\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`exercise_groups__temp_alter\` (\`rowid\`, \`exercise_id\`, \`group_id\`) select \`rowid\`, \`exercise_id\`, \`group_id\` from \`exercise_groups\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`exercise_groups\`;`);
    this.addSql(`alter table \`exercise_groups__temp_alter\` rename to \`exercise_groups\`;`);

    this.addSql(`create table \`plans__temp_alter\` (\`id\` integer not null primary key, \`starts_on\` text not null, \`note\` text not null default '');`);
    this.addSql(`insert into \`plans__temp_alter\` (\`rowid\`, \`id\`, \`starts_on\`, \`note\`) select \`rowid\`, \`id\`, \`starts_on\`, \`note\` from \`plans\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`plans_starts_on_unique\` on \`plans\` (\`starts_on\`);`);

    this.addSql(`create table \`plan_entries__temp_alter\` (\`id\` integer not null primary key, \`plan_id\` integer null, \`weekday\` integer not null, \`position\` integer null, \`exercise_id\` integer not null, \`sets\` text not null, \`reps\` text not null, \`notes\` text not null, \`optional\` integer not null, constraint \`plan_entries_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_weekday_check\` check (weekday BETWEEN 1 AND 7));`);
    this.addSql(`insert into \`plan_entries__temp_alter\` (\`rowid\`, \`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\`) select \`rowid\`, \`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\` from \`plan_entries\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`plan_entries\`;`);
    this.addSql(`alter table \`plan_entries__temp_alter\` rename to \`plan_entries\`;`);
    this.addSql(`CREATE INDEX \`plan_entries_plan\` on \`plan_entries\` (\`plan_id\`, \`weekday\`);`);

    this.addSql(`create table \`set_logs__temp_alter\` (\`date\` text not null, \`exercise_id\` integer not null, \`sets_done\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`set_logs_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`set_logs__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`sets_done\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`sets_done\` from \`set_logs\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`set_logs\`;`);
    this.addSql(`alter table \`set_logs__temp_alter\` rename to \`set_logs\`;`);

    this.addSql(`create table \`set_details__temp_alter\` (\`date\` text not null, \`exercise_id\` integer not null, \`set_number\` integer not null, \`reps\` integer null, \`weight_kg\` real null, \`easier_reps\` integer null, \`timed_reps\` integer null, primary key (\`date\`, \`exercise_id\`, \`set_number\`), constraint \`set_details_date_exercise_id_foreign\` foreign key (\`date\`, \`exercise_id\`) references \`set_logs\` (\`date\`, \`exercise_id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`set_details__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`set_number\`, \`reps\`, \`weight_kg\`, \`easier_reps\`, \`timed_reps\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`set_number\`, \`reps\`, \`weight_kg\`, \`easier_reps\`, \`timed_reps\` from \`set_details\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`set_details\`;`);
    this.addSql(`alter table \`set_details__temp_alter\` rename to \`set_details\`;`);

    this.addSql(`create table \`skipped_exercises__temp_alter\` (\`date\` text not null, \`exercise_id\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`skipped_exercises_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`skipped_exercises__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`) select \`rowid\`, \`date\`, \`exercise_id\` from \`skipped_exercises\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`skipped_exercises\`;`);
    this.addSql(`alter table \`skipped_exercises__temp_alter\` rename to \`skipped_exercises\`;`);

    this.addSql(`create table \`day_notes__temp_alter\` (\`date\` text not null primary key, \`note\` text not null);`);
    this.addSql(`insert into \`day_notes__temp_alter\` (\`rowid\`, \`date\`, \`note\`) select \`rowid\`, \`date\`, \`note\` from \`day_notes\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`day_notes\`;`);
    this.addSql(`alter table \`day_notes__temp_alter\` rename to \`day_notes\`;`);

    this.addSql(`create table \`day_efforts__temp_alter\` (\`date\` text not null, \`exercise_id\` integer not null, \`rpe\` integer not null, primary key (\`date\`, \`exercise_id\`), constraint \`day_efforts_rpe_check\` check (rpe BETWEEN 1 AND 10));`);
    this.addSql(`insert into \`day_efforts__temp_alter\` (\`rowid\`, \`date\`, \`exercise_id\`, \`rpe\`) select \`rowid\`, \`date\`, \`exercise_id\`, \`rpe\` from \`day_efforts\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`day_efforts\`;`);
    this.addSql(`alter table \`day_efforts__temp_alter\` rename to \`day_efforts\`;`);

    this.addSql(`create table \`milestones__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`exercise_id\` integer null, \`reps\` integer null, \`weight_kg\` real null, \`note\` text not null default '', \`level_up\` integer not null default 0, constraint \`milestones_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`milestones__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`exercise_id\`, \`reps\`, \`weight_kg\`, \`note\`, \`level_up\`) select \`rowid\`, \`id\`, \`date\`, \`exercise_id\`, \`reps\`, \`weight_kg\`, \`note\`, \`level_up\` from \`milestones\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`milestones\`;`);
    this.addSql(`alter table \`milestones__temp_alter\` rename to \`milestones\`;`);

    this.addSql(`create table \`setting_changes__temp_alter\` (\`exercise_id\` integer not null, \`date\` text not null, \`value\` real not null, primary key (\`exercise_id\`, \`date\`), constraint \`setting_changes_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`setting_changes__temp_alter\` (\`rowid\`, \`exercise_id\`, \`date\`, \`value\`) select \`rowid\`, \`exercise_id\`, \`date\`, \`value\` from \`setting_changes\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`setting_changes\`;`);
    this.addSql(`alter table \`setting_changes__temp_alter\` rename to \`setting_changes\`;`);

    this.addSql(`create table \`profile__temp_alter\` (\`valid_from\` text not null primary key, \`sex\` text not null, \`birth_date\` text not null, \`height_cm\` real not null, \`pal\` real not null, \`goal\` text not null, \`goal_mode\` text not null, \`rate_pct\` real not null, \`fixed_kcal\` real not null, \`macro_mode\` text not null, \`protein_per_kg\` real not null, \`fat_per_kg\` real not null, \`protein_pct\` real not null, \`carbs_pct\` real not null, \`fat_pct\` real not null, \`activity_share\` real not null, \`fibre_min_g\` real not null, \`salt_max_g\` real not null, \`sugar_max_pct\` real not null, \`saturated_fat_max_pct\` real not null, \`tdee_mode\` text not null, \`adaptive_base_kcal\` real null, \`goal_weight_kg\` real null, \`adaptive_activity_kcal\` real null, constraint \`profile_sex_check\` check (sex IN ('male', 'female')), constraint \`profile_height_cm_check\` check (height_cm BETWEEN 100 AND 250), constraint \`profile_pal_check\` check (pal BETWEEN 1 AND 2.5), constraint \`profile_goal_check\` check (goal IN ('cut', 'maintain', 'gain')), constraint \`profile_goal_mode_check\` check (goal_mode IN ('rate', 'kcal')), constraint \`profile_rate_pct_check\` check (rate_pct BETWEEN 0 AND 2), constraint \`profile_fixed_kcal_check\` check (fixed_kcal BETWEEN 0 AND 1500), constraint \`profile_macro_mode_check\` check (macro_mode IN ('perKg', 'ratio')), constraint \`profile_protein_per_kg_check\` check (protein_per_kg >= 0), constraint \`profile_fat_per_kg_check\` check (fat_per_kg >= 0), constraint \`profile_activity_share_check\` check (activity_share BETWEEN 0 AND 1), constraint \`profile_tdee_mode_check\` check (tdee_mode IN ('formula', 'adaptive')), constraint \`profile_goal_weight_kg_check\` check (goal_weight_kg BETWEEN 20 AND 400), constraint \`profile_adaptive_activity_kcal_check\` check (adaptive_activity_kcal >= 0), constraint \`profile_pct_check\` check (abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01));`);
    this.addSql(`insert into \`profile__temp_alter\` (\`rowid\`, \`valid_from\`, \`sex\`, \`birth_date\`, \`height_cm\`, \`pal\`, \`goal\`, \`goal_mode\`, \`rate_pct\`, \`fixed_kcal\`, \`macro_mode\`, \`protein_per_kg\`, \`fat_per_kg\`, \`protein_pct\`, \`carbs_pct\`, \`fat_pct\`, \`activity_share\`, \`fibre_min_g\`, \`salt_max_g\`, \`sugar_max_pct\`, \`saturated_fat_max_pct\`, \`tdee_mode\`, \`adaptive_base_kcal\`, \`goal_weight_kg\`, \`adaptive_activity_kcal\`) select \`rowid\`, \`valid_from\`, \`sex\`, \`birth_date\`, \`height_cm\`, \`pal\`, \`goal\`, \`goal_mode\`, \`rate_pct\`, \`fixed_kcal\`, \`macro_mode\`, \`protein_per_kg\`, \`fat_per_kg\`, \`protein_pct\`, \`carbs_pct\`, \`fat_pct\`, \`activity_share\`, \`fibre_min_g\`, \`salt_max_g\`, \`sugar_max_pct\`, \`saturated_fat_max_pct\`, \`tdee_mode\`, \`adaptive_base_kcal\`, \`goal_weight_kg\`, \`adaptive_activity_kcal\` from \`profile\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`profile\`;`);
    this.addSql(`alter table \`profile__temp_alter\` rename to \`profile\`;`);

    this.addSql(`create table \`weights__temp_alter\` (\`date\` text not null primary key, \`kg\` real not null, constraint \`weights_kg_check\` check (kg BETWEEN 20 AND 400));`);
    this.addSql(`insert into \`weights__temp_alter\` (\`rowid\`, \`date\`, \`kg\`) select \`rowid\`, \`date\`, \`kg\` from \`weights\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`weights\`;`);
    this.addSql(`alter table \`weights__temp_alter\` rename to \`weights\`;`);

    this.addSql(`create table \`waist__temp_alter\` (\`date\` text not null primary key, \`cm\` real not null, \`neck_cm\` real null, constraint \`waist_cm_check\` check (cm BETWEEN 30 AND 250), constraint \`waist_neck_cm_check\` check (neck_cm BETWEEN 20 AND 80));`);
    this.addSql(`insert into \`waist__temp_alter\` (\`rowid\`, \`date\`, \`cm\`, \`neck_cm\`) select \`rowid\`, \`date\`, \`cm\`, \`neck_cm\` from \`waist\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`waist\`;`);
    this.addSql(`alter table \`waist__temp_alter\` rename to \`waist\`;`);

    this.addSql(`create table \`activities__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`code\` text not null, \`minutes\` real not null, \`kcal\` real not null, \`note\` text not null default '', constraint \`activities_minutes_check\` check (minutes > 0));`);
    this.addSql(`insert into \`activities__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`code\`, \`minutes\`, \`kcal\`, \`note\`) select \`rowid\`, \`id\`, \`date\`, \`code\`, \`minutes\`, \`kcal\`, \`note\` from \`activities\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`activities\`;`);
    this.addSql(`alter table \`activities__temp_alter\` rename to \`activities\`;`);

    this.addSql(`create table \`training_minutes__temp_alter\` (\`date\` text not null, \`activity_code\` text not null, \`minutes\` real not null, primary key (\`date\`, \`activity_code\`), constraint \`training_minutes_minutes_check\` check (minutes >= 0));`);
    this.addSql(`insert into \`training_minutes__temp_alter\` (\`rowid\`, \`date\`, \`activity_code\`, \`minutes\`) select \`rowid\`, \`date\`, \`activity_code\`, \`minutes\` from \`training_minutes\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`training_minutes\`;`);
    this.addSql(`alter table \`training_minutes__temp_alter\` rename to \`training_minutes\`;`);

    this.addSql(`create table \`foods__temp_alter\` (\`id\` integer not null primary key, \`kind\` text not null, \`ref_id\` text null, \`name\` text not null, \`brand\` text null, \`unit\` text not null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, \`recipe_weight\` real null, \`recipe_portions\` real null, constraint \`foods_kind_check\` check (kind IN ('own', 'copy', 'recipe')), constraint \`foods_name_check\` check (name <> ''), constraint \`foods_unit_check\` check (unit IN ('g', 'ml')), constraint \`foods_kcal_check\` check (kcal >= 0), constraint \`foods_recipe_weight_check\` check (recipe_weight > 0), constraint \`foods_recipe_portions_check\` check (recipe_portions > 0));`);
    this.addSql(`insert into \`foods__temp_alter\` (\`rowid\`, \`id\`, \`kind\`, \`ref_id\`, \`name\`, \`brand\`, \`unit\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, \`recipe_weight\`, \`recipe_portions\`) select \`rowid\`, \`id\`, \`kind\`, \`ref_id\`, \`name\`, \`brand\`, \`unit\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`, \`recipe_weight\`, \`recipe_portions\` from \`foods\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`foods\`;`);
    this.addSql(`alter table \`foods__temp_alter\` rename to \`foods\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`foods_ref_id_unique\` on \`foods\` (\`ref_id\`);`);

    this.addSql(`create table \`food_barcodes__temp_alter\` (\`barcode\` text not null primary key, \`food_id\` integer not null, \`barcode_key\` text null, \`position\` integer not null default 0, constraint \`food_barcodes_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`food_barcodes__temp_alter\` (\`rowid\`, \`barcode\`, \`food_id\`, \`barcode_key\`, \`position\`) select \`rowid\`, \`barcode\`, \`food_id\`, \`barcode_key\`, \`position\` from \`food_barcodes\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`food_barcodes\`;`);
    this.addSql(`alter table \`food_barcodes__temp_alter\` rename to \`food_barcodes\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`food_barcodes_barcode_key_unique\` on \`food_barcodes\` (\`barcode_key\`);`);
    this.addSql(`CREATE INDEX \`food_barcodes_food\` on \`food_barcodes\` (\`food_id\`);`);

    this.addSql(`create table \`food_portions__temp_alter\` (\`id\` integer not null primary key, \`food_id\` integer not null, \`name\` text not null, \`amount\` real not null, \`position\` integer not null, constraint \`food_portions_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`food_portions_name_check\` check (name <> ''), constraint \`food_portions_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`food_portions__temp_alter\` (\`rowid\`, \`id\`, \`food_id\`, \`name\`, \`amount\`, \`position\`) select \`rowid\`, \`id\`, \`food_id\`, \`name\`, \`amount\`, \`position\` from \`food_portions\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`food_portions\`;`);
    this.addSql(`alter table \`food_portions__temp_alter\` rename to \`food_portions\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`food_portions_food_id_name_unique\` on \`food_portions\` (\`food_id\`, \`name\`);`);

    this.addSql(`create table \`meal_names__temp_alter\` (\`meal\` text not null primary key, \`name\` text not null, constraint \`meal_names_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`meal_names__temp_alter\` (\`rowid\`, \`meal\`, \`name\`) select \`rowid\`, \`meal\`, \`name\` from \`meal_names\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`meal_names\`;`);
    this.addSql(`alter table \`meal_names__temp_alter\` rename to \`meal_names\`;`);

    this.addSql(`create table \`diary_entries__temp_alter\` (\`id\` integer not null primary key, \`date\` text not null, \`meal\` text not null, \`food_id\` integer null, \`name\` text not null, \`brand\` text null, \`amount\` real null, \`unit\` text null, \`portion_name\` text null, \`portion_count\` real null, \`kcal\` real not null, \`protein\` real null, \`carbs\` real null, \`sugar\` real null, \`fat\` real null, \`saturated_fat\` real null, \`fibre\` real null, \`salt\` real null, \`created_at\` text not null, \`sort\` integer not null, \`combo_id\` integer null, constraint \`diary_entries_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete set null, constraint \`diary_entries_name_check\` check (name <> ''), constraint \`diary_entries_amount_check\` check (amount > 0), constraint \`diary_entries_unit_check\` check (unit IN ('g', 'ml')), constraint \`diary_entries_kcal_check\` check (kcal >= 0));`);
    this.addSql(`insert into \`diary_entries__temp_alter\` (\`rowid\`, \`id\`, \`date\`, \`meal\`, \`food_id\`, \`name\`, \`brand\`, \`amount\`, \`unit\`, \`portion_name\`, \`portion_count\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`created_at\`, \`sort\`, \`combo_id\`) select \`rowid\`, \`id\`, \`date\`, \`meal\`, \`food_id\`, \`name\`, \`brand\`, \`amount\`, \`unit\`, \`portion_name\`, \`portion_count\`, \`kcal\`, \`protein\`, \`carbs\`, \`sugar\`, \`fat\`, \`saturated_fat\`, \`fibre\`, \`salt\`, \`created_at\`, \`sort\`, \`combo_id\` from \`diary_entries\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`diary_entries\`;`);
    this.addSql(`alter table \`diary_entries__temp_alter\` rename to \`diary_entries\`;`);
    this.addSql(`CREATE INDEX \`diary_entries_date\` on \`diary_entries\` (\`date\`, \`meal\`, \`sort\`);`);
    this.addSql(`CREATE INDEX \`diary_entries_food\` on \`diary_entries\` (\`food_id\`);`);
    this.addSql(`CREATE INDEX \`diary_entries_food_date\` on \`diary_entries\` (\`food_id\`, \`date\`);`);
    this.addSql(`CREATE INDEX \`diary_entries_combo\` on \`diary_entries\` (\`combo_id\`);`);

    this.addSql(`create table \`day_status__temp_alter\` (\`date\` text not null primary key, \`complete\` integer not null default 0);`);
    this.addSql(`insert into \`day_status__temp_alter\` (\`rowid\`, \`date\`, \`complete\`) select \`rowid\`, \`date\`, \`complete\` from \`day_status\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`day_status\`;`);
    this.addSql(`alter table \`day_status__temp_alter\` rename to \`day_status\`;`);

    this.addSql(`create table \`recipe_ingredients__temp_alter\` (\`id\` integer not null primary key, \`recipe_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, constraint \`recipe_ingredients_recipe_id_foreign\` foreign key (\`recipe_id\`) references \`foods\` (\`id\`) on update no action on delete cascade, constraint \`recipe_ingredients_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`recipe_ingredients_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`recipe_ingredients__temp_alter\` (\`rowid\`, \`id\`, \`recipe_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`) select \`rowid\`, \`id\`, \`recipe_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\` from \`recipe_ingredients\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`recipe_ingredients\`;`);
    this.addSql(`alter table \`recipe_ingredients__temp_alter\` rename to \`recipe_ingredients\`;`);
    this.addSql(`CREATE INDEX \`recipe_ingredients_recipe\` on \`recipe_ingredients\` (\`recipe_id\`, \`position\`);`);
    this.addSql(`CREATE INDEX \`recipe_ingredients_food\` on \`recipe_ingredients\` (\`food_id\`);`);

    this.addSql(`create table \`combos__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`favourite\` integer not null default 0, \`archived\` integer not null default 0, \`created_at\` text not null, \`updated_at\` text not null, constraint \`combos_name_check\` check (name <> ''));`);
    this.addSql(`insert into \`combos__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\`) select \`rowid\`, \`id\`, \`name\`, \`favourite\`, \`archived\`, \`created_at\`, \`updated_at\` from \`combos\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`combos\`;`);
    this.addSql(`alter table \`combos__temp_alter\` rename to \`combos\`;`);

    this.addSql(`create table \`combo_items__temp_alter\` (\`id\` integer not null primary key, \`combo_id\` integer not null, \`food_id\` integer not null, \`amount\` real not null, \`portion_name\` text null, \`portion_count\` real null, \`position\` integer not null, constraint \`combo_items_combo_id_foreign\` foreign key (\`combo_id\`) references \`combos\` (\`id\`) on update no action on delete cascade, constraint \`combo_items_food_id_foreign\` foreign key (\`food_id\`) references \`foods\` (\`id\`) on update no action on delete no action, constraint \`combo_items_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`combo_items__temp_alter\` (\`rowid\`, \`id\`, \`combo_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\`) select \`rowid\`, \`id\`, \`combo_id\`, \`food_id\`, \`amount\`, \`portion_name\`, \`portion_count\`, \`position\` from \`combo_items\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`combo_items\`;`);
    this.addSql(`alter table \`combo_items__temp_alter\` rename to \`combo_items\`;`);
    this.addSql(`CREATE INDEX \`combo_items_combo\` on \`combo_items\` (\`combo_id\`, \`position\`);`);
    this.addSql(`CREATE INDEX \`combo_items_food\` on \`combo_items\` (\`food_id\`);`);

    this.addSql(`create table \`imported_items__temp_alter\` (\`source\` text not null, \`kind\` text not null, \`key\` text not null, \`row_id\` integer null, \`imported_at\` text not null, primary key (\`source\`, \`kind\`, \`key\`), constraint \`imported_items_kind_check\` check (kind IN ('intake', 'activity', 'food', 'weight')));`);
    this.addSql(`insert into \`imported_items__temp_alter\` (\`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\`) select \`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\` from \`imported_items\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`imported_items\`;`);
    this.addSql(`alter table \`imported_items__temp_alter\` rename to \`imported_items\`;`);

    this.addSql(`create table \`idempotency_keys__temp_alter\` (\`key\` text not null primary key, \`method\` text not null, \`path\` text not null, \`status\` integer not null, \`body\` text null, \`created_at\` text not null);`);
    this.addSql(`insert into \`idempotency_keys__temp_alter\` (\`rowid\`, \`key\`, \`method\`, \`path\`, \`status\`, \`body\`, \`created_at\`) select \`rowid\`, \`key\`, \`method\`, \`path\`, \`status\`, \`body\`, \`created_at\` from \`idempotency_keys\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`idempotency_keys\`;`);
    this.addSql(`alter table \`idempotency_keys__temp_alter\` rename to \`idempotency_keys\`;`);

    this.addSql(`create table \`reminder_settings__temp_alter\` (\`id\` integer not null primary key, \`enabled\` integer not null default 0, \`server_url\` text null, \`topic\` text not null default 'training', \`weigh_in_by\` text null default '10:00', \`logged_by\` text null default '20:00', constraint \`reminder_settings_id_check\` check (id = 1));`);
    this.addSql(`insert into \`reminder_settings__temp_alter\` (\`rowid\`, \`id\`, \`enabled\`, \`server_url\`, \`topic\`, \`weigh_in_by\`, \`logged_by\`) select \`rowid\`, \`id\`, \`enabled\`, \`server_url\`, \`topic\`, \`weigh_in_by\`, \`logged_by\` from \`reminder_settings\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`reminder_settings\`;`);
    this.addSql(`alter table \`reminder_settings__temp_alter\` rename to \`reminder_settings\`;`);

    this.addSql(`create table \`reminders_sent__temp_alter\` (\`date\` text not null, \`kind\` text not null, \`sent_at\` text not null, primary key (\`date\`, \`kind\`), constraint \`reminders_sent_kind_check\` check (kind IN ('weighIn', 'logged')));`);
    this.addSql(`insert into \`reminders_sent__temp_alter\` (\`rowid\`, \`date\`, \`kind\`, \`sent_at\`) select \`rowid\`, \`date\`, \`kind\`, \`sent_at\` from \`reminders_sent\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`reminders_sent\`;`);
    this.addSql(`alter table \`reminders_sent__temp_alter\` rename to \`reminders_sent\`;`);

    this.addSql(`create table \`supplements__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`dose\` real not null, \`unit\` text not null, \`water_kg\` real null, \`archived\` integer not null default 0, \`position\` integer not null default 0, \`step\` real null, \`remind_at\` text null, constraint \`supplements_name_check\` check (trim(name) <> ''), constraint \`supplements_dose_check\` check (dose > 0), constraint \`supplements_water_kg_check\` check (water_kg BETWEEN 0 AND 3), constraint \`supplements_step_check\` check (step > 0));`);
    this.addSql(`insert into \`supplements__temp_alter\` (\`rowid\`, \`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\`) select \`rowid\`, \`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\` from \`supplements\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`supplements\`;`);
    this.addSql(`alter table \`supplements__temp_alter\` rename to \`supplements\`;`);
    this.addSql(`CREATE UNIQUE INDEX \`supplements_name_unique\` on \`supplements\` (\`name\`);`);

    this.addSql(`create table \`supplement_intake__temp_alter\` (\`supplement_id\` integer not null, \`date\` text not null, \`amount\` real not null, primary key (\`supplement_id\`, \`date\`), constraint \`supplement_intake_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade, constraint \`supplement_intake_amount_check\` check (amount > 0));`);
    this.addSql(`insert into \`supplement_intake__temp_alter\` (\`rowid\`, \`supplement_id\`, \`date\`, \`amount\`) select \`rowid\`, \`supplement_id\`, \`date\`, \`amount\` from \`supplement_intake\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`supplement_intake\`;`);
    this.addSql(`alter table \`supplement_intake__temp_alter\` rename to \`supplement_intake\`;`);

    this.addSql(`create table \`supplement_reminders_sent__temp_alter\` (\`date\` text not null, \`supplement_id\` integer not null, \`sent_at\` text not null, primary key (\`date\`, \`supplement_id\`), constraint \`supplement_reminders_sent_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`insert into \`supplement_reminders_sent__temp_alter\` (\`rowid\`, \`date\`, \`supplement_id\`, \`sent_at\`) select \`rowid\`, \`date\`, \`supplement_id\`, \`sent_at\` from \`supplement_reminders_sent\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);
    this.addSql(`drop table \`supplement_reminders_sent\`;`);
    this.addSql(`alter table \`supplement_reminders_sent__temp_alter\` rename to \`supplement_reminders_sent\`;`);
  }

}
