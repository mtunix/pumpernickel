import { Migration } from '@mikro-orm/migrations';

export class Migration20261223090315_holidays extends Migration {

  override name = 'Migration20261223090315_holidays';

  override up(): void | Promise<void> {
    this.addSql(`create table \`kept_apart\` (\`user_id\` text not null, \`plan_id\` integer not null, \`exercise_id\` integer not null, primary key (\`user_id\`, \`plan_id\`, \`exercise_id\`), constraint \`kept_apart_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`kept_apart_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on update no action on delete cascade, constraint \`kept_apart_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plans__temp_alter\` (\`id\` integer not null primary key, \`kind\` text not null default 'usual', \`starts_on\` text not null, \`ends_on\` text null, \`note\` text not null default '', \`user_id\` text not null, constraint \`plans_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`plans_kind_check\` check (kind IN ('usual', 'holiday')), constraint \`plans_ends_on_check\` check ((kind = 'holiday' AND ends_on IS NOT NULL) OR (kind <> 'holiday' AND ends_on IS NULL)), constraint \`plans_range_check\` check (ends_on >= starts_on));`);
    this.addSql(`insert into \`plans__temp_alter\` (\`id\`, \`starts_on\`, \`note\`, \`user_id\`) select \`id\`, \`starts_on\`, \`note\`, \`user_id\` from \`plans\`;`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`user_id\`, \`kind\`, \`starts_on\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`kept_apart\`;`);

    // Holidays have no place in the plans before them (a usual plan may start the day one does): they go first.
    this.addSql(`delete from \`plan_entries\` where \`plan_id\` in (select \`id\` from \`plans\` where \`kind\` = 'holiday');`);
    this.addSql(`delete from \`plans\` where \`kind\` = 'holiday';`);

    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plans__temp_alter\` (\`id\` integer not null primary key, \`note\` text not null default '', \`starts_on\` text not null, \`user_id\` text not null, constraint \`plans_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade);`);
    this.addSql(`insert into \`plans__temp_alter\` (\`id\`, \`note\`, \`starts_on\`, \`user_id\`) select \`id\`, \`note\`, \`starts_on\`, \`user_id\` from \`plans\`;`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`user_id\`, \`starts_on\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
