import { Migration } from '@mikro-orm/migrations';

export class Migration20261218081804_supplement_schedules extends Migration {

  override name = 'Migration20261218081804_supplement_schedules';

  override up(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`supplements__temp_alter\` (\`id\` integer not null primary key, \`name\` text not null, \`dose\` real not null, \`unit\` text not null, \`water_kg\` real null, \`archived\` integer not null default 0, \`position\` integer not null default 0, \`step\` real null, \`remind_at\` text null, \`slot\` text not null default 'any', \`schedule\` text not null default 'daily', \`weekdays\` integer null, \`user_id\` text not null, constraint \`supplements_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`supplements_name_check\` check (trim(name) <> ''), constraint \`supplements_dose_check\` check (dose > 0), constraint \`supplements_water_kg_check\` check (water_kg BETWEEN 0 AND 3), constraint \`supplements_step_check\` check (step > 0), constraint \`supplements_slot_check\` check (slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')), constraint \`supplements_schedule_check\` check (schedule IN ('daily', 'optional', 'training', 'weekdays')), constraint \`supplements_weekdays_check\` check (weekdays BETWEEN 1 AND 127));`);
    this.addSql(`insert into \`supplements__temp_alter\` (\`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\`, \`slot\`, \`user_id\`) select \`id\`, \`name\`, \`dose\`, \`unit\`, \`water_kg\`, \`archived\`, \`position\`, \`step\`, \`remind_at\`, \`slot\`, \`user_id\` from \`supplements\`;`);
    this.addSql(`drop table \`supplements\`;`);
    this.addSql(`alter table \`supplements__temp_alter\` rename to \`supplements\`;`);
    this.addSql(`create unique index \`supplements_name_unique\` on \`supplements\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`supplements__temp_alter\` (\`archived\` integer not null default 0, \`dose\` real not null, \`id\` integer not null primary key, \`name\` text not null, \`position\` integer not null default 0, \`remind_at\` text null, \`slot\` text not null default 'any', \`step\` real null, \`unit\` text not null, \`user_id\` text not null, \`water_kg\` real null, constraint \`supplements_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade, constraint \`supplements_dose_check\` check (dose > 0), constraint \`supplements_name_check\` check (trim(name) <> ''), constraint \`supplements_slot_check\` check (slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')), constraint \`supplements_step_check\` check (step > 0), constraint \`supplements_water_kg_check\` check (water_kg BETWEEN 0 AND 3));`);
    this.addSql(`insert into \`supplements__temp_alter\` (\`archived\`, \`dose\`, \`id\`, \`name\`, \`position\`, \`remind_at\`, \`slot\`, \`step\`, \`unit\`, \`user_id\`, \`water_kg\`) select \`archived\`, \`dose\`, \`id\`, \`name\`, \`position\`, \`remind_at\`, \`slot\`, \`step\`, \`unit\`, \`user_id\`, \`water_kg\` from \`supplements\`;`);
    this.addSql(`drop table \`supplements\`;`);
    this.addSql(`alter table \`supplements__temp_alter\` rename to \`supplements\`;`);
    this.addSql(`create unique index \`supplements_name_unique\` on \`supplements\` (\`user_id\`, \`name\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
