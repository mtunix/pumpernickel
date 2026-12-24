import { Migration } from '@mikro-orm/migrations';

export class Migration20261224215310_climbs extends Migration {

  override name = 'Migration20261224215310_climbs';

  override up(): void | Promise<void> {
    this.addSql(`create table \`climbs\` (\`user_id\` text not null, \`date\` text not null, \`exercise_id\` integer not null, \`colour_id\` integer not null, \`flashes\` integer not null, \`sends\` integer not null, \`tries\` integer not null, primary key (\`user_id\`, \`date\`, \`exercise_id\`, \`colour_id\`), constraint \`climbs_user_id_date_exercise_id_foreign\` foreign key (\`user_id\`, \`date\`, \`exercise_id\`) references \`set_logs\` (\`user_id\`, \`date\`, \`exercise_id\`) on update no action on delete cascade, constraint \`climbs_colour_id_foreign\` foreign key (\`colour_id\`) references \`gym_colours\` (\`id\`) on update no action on delete cascade, constraint \`climbs_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`climbs_flashes_check\` check (flashes BETWEEN 0 AND 99), constraint \`climbs_sends_check\` check (sends BETWEEN 0 AND 99), constraint \`climbs_tries_check\` check (tries BETWEEN 0 AND 99));`);

    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`exercises__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`measure\` text not null default 'reps', \`archived\` integer not null default 0, \`activity_code\` text null default '02054', \`minutes_per_set\` real not null default 3, \`track\` text not null default 'sets', \`easier\` text null, \`counts_reps\` integer not null default 0, \`bodyweight\` integer not null default 0, \`own_effort\` integer not null default 0, \`timer\` text null, \`setting\` text null, \`rest_seconds\` integer null, \`assisted\` integer not null default 0, \`library_id\` text null, \`user_id\` text not null, constraint \`exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands', 'climbs')), constraint \`exercises_easier_check\` check (easier <> ''), constraint \`exercises_rest_seconds_check\` check (rest_seconds BETWEEN 5 AND 1800));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, \`rest_seconds\`, \`assisted\`, \`library_id\`, \`user_id\`) select \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, \`rest_seconds\`, \`assisted\`, \`library_id\`, \`user_id\` from \`exercises\`;`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

  override down(): void | Promise<void> {
    // (added by hand) The narrower check refuses them: they log their sessions as sets again, which stay.
    this.addSql(`update \`exercises\` set \`track\` = 'sets' where \`track\` = 'climbs';`);
    this.addSql(`drop table if exists \`climbs\`;`);

    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`exercises__temp_alter\` (\`activity_code\` text null default '02054', \`archived\` integer not null default 0, \`assisted\` integer not null default 0, \`bodyweight\` integer not null default 0, \`counts_reps\` integer not null default 0, \`easier\` text null, \`id\` integer not null primary key, \`library_id\` text null, \`measure\` text not null default 'reps', \`minutes_per_set\` real not null default 3, \`name\` text not null, \`own_effort\` integer not null default 0, \`rest_seconds\` integer null, \`setting\` text null, \`timer\` text null, \`track\` text not null default 'sets', \`user_id\` text not null, constraint \`exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade, constraint \`exercises_easier_check\` check (easier <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_rest_seconds_check\` check (rest_seconds BETWEEN 5 AND 1800), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands')));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`activity_code\`, \`archived\`, \`assisted\`, \`bodyweight\`, \`counts_reps\`, \`easier\`, \`id\`, \`library_id\`, \`measure\`, \`minutes_per_set\`, \`name\`, \`own_effort\`, \`rest_seconds\`, \`setting\`, \`timer\`, \`track\`, \`user_id\`) select \`activity_code\`, \`archived\`, \`assisted\`, \`bodyweight\`, \`counts_reps\`, \`easier\`, \`id\`, \`library_id\`, \`measure\`, \`minutes_per_set\`, \`name\`, \`own_effort\`, \`rest_seconds\`, \`setting\`, \`timer\`, \`track\`, \`user_id\` from \`exercises\`;`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
