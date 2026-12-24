import { Migration } from '@mikro-orm/migrations';

export class Migration20261224202723_rest_seconds extends Migration {

  override name = 'Migration20261224202723_rest_seconds';

  override up(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`exercises__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`measure\` text not null default 'reps', \`archived\` integer not null default 0, \`activity_code\` text null default '02054', \`minutes_per_set\` real not null default 3, \`track\` text not null default 'sets', \`easier\` text null, \`counts_reps\` integer not null default 0, \`bodyweight\` integer not null default 0, \`own_effort\` integer not null default 0, \`timer\` text null, \`setting\` text null, \`rest_seconds\` integer null, \`assisted\` integer not null default 0, \`library_id\` text null, \`user_id\` text not null, constraint \`exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands')), constraint \`exercises_easier_check\` check (easier <> ''), constraint \`exercises_rest_seconds_check\` check (rest_seconds BETWEEN 5 AND 1800));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, \`assisted\`, \`library_id\`, \`user_id\`) select \`id\`, \`name\`, \`measure\`, \`archived\`, \`activity_code\`, \`minutes_per_set\`, \`track\`, \`easier\`, \`counts_reps\`, \`bodyweight\`, \`own_effort\`, \`timer\`, \`setting\`, \`assisted\`, \`library_id\`, \`user_id\` from \`exercises\`;`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`exercises__temp_alter\` (\`activity_code\` text null default '02054', \`archived\` integer not null default 0, \`assisted\` integer not null default 0, \`bodyweight\` integer not null default 0, \`counts_reps\` integer not null default 0, \`easier\` text null, \`id\` integer not null primary key, \`library_id\` text null, \`measure\` text not null default 'reps', \`minutes_per_set\` real not null default 3, \`name\` text not null, \`own_effort\` integer not null default 0, \`setting\` text null, \`timer\` text null, \`track\` text not null default 'sets', \`user_id\` text not null, constraint \`exercises_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade, constraint \`exercises_easier_check\` check (easier <> ''), constraint \`exercises_measure_check\` check (measure IN ('reps', 'seconds')), constraint \`exercises_minutes_per_set_check\` check (minutes_per_set >= 0), constraint \`exercises_name_check\` check (name <> ''), constraint \`exercises_track_check\` check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands')));`);
    this.addSql(`insert into \`exercises__temp_alter\` (\`activity_code\`, \`archived\`, \`assisted\`, \`bodyweight\`, \`counts_reps\`, \`easier\`, \`id\`, \`library_id\`, \`measure\`, \`minutes_per_set\`, \`name\`, \`own_effort\`, \`setting\`, \`timer\`, \`track\`, \`user_id\`) select \`activity_code\`, \`archived\`, \`assisted\`, \`bodyweight\`, \`counts_reps\`, \`easier\`, \`id\`, \`library_id\`, \`measure\`, \`minutes_per_set\`, \`name\`, \`own_effort\`, \`setting\`, \`timer\`, \`track\`, \`user_id\` from \`exercises\`;`);
    this.addSql(`drop table \`exercises\`;`);
    this.addSql(`alter table \`exercises__temp_alter\` rename to \`exercises\`;`);
    this.addSql(`create unique index \`exercises_name_unique\` on \`exercises\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
