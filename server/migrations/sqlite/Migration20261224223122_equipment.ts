import { Migration } from '@mikro-orm/migrations';

export class Migration20261224223122_equipment extends Migration {

  override name = 'Migration20261224223122_equipment';

  override up(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plans__temp_alter\` (\`id\` integer not null primary key, \`kind\` text not null default 'usual', \`starts_on\` text not null, \`ends_on\` text null, \`note\` text not null default '', \`equipment\` text null, \`user_id\` text not null, constraint \`plans_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`plans_kind_check\` check (kind IN ('usual', 'holiday')), constraint \`plans_ends_on_check\` check ((kind = 'holiday' AND ends_on IS NOT NULL) OR (kind <> 'holiday' AND ends_on IS NULL)), constraint \`plans_range_check\` check (ends_on >= starts_on), constraint \`plans_equipment_check\` check (kind = 'holiday' OR equipment IS NULL));`);
    this.addSql(`insert into \`plans__temp_alter\` (\`id\`, \`kind\`, \`starts_on\`, \`ends_on\`, \`note\`, \`user_id\`) select \`id\`, \`kind\`, \`starts_on\`, \`ends_on\`, \`note\`, \`user_id\` from \`plans\`;`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`user_id\`, \`kind\`, \`starts_on\`);`);
    this.addSql(`pragma foreign_keys = on;`);

    this.addSql(`alter table \`exercises\` add column \`equipment\` text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`exercises\` drop column \`equipment\`;`);

    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plans__temp_alter\` (\`ends_on\` text null, \`id\` integer not null primary key, \`kind\` text not null default 'usual', \`note\` text not null default '', \`starts_on\` text not null, \`user_id\` text not null, constraint \`plans_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade, constraint \`plans_ends_on_check\` check ((kind = 'holiday' AND ends_on IS NOT NULL) OR (kind <> 'holiday' AND ends_on IS NULL)), constraint \`plans_kind_check\` check (kind IN ('usual', 'holiday')), constraint \`plans_range_check\` check (ends_on >= starts_on));`);
    this.addSql(`insert into \`plans__temp_alter\` (\`ends_on\`, \`id\`, \`kind\`, \`note\`, \`starts_on\`, \`user_id\`) select \`ends_on\`, \`id\`, \`kind\`, \`note\`, \`starts_on\`, \`user_id\` from \`plans\`;`);
    this.addSql(`drop table \`plans\`;`);
    this.addSql(`alter table \`plans__temp_alter\` rename to \`plans\`;`);
    this.addSql(`create unique index \`plans_starts_on_unique\` on \`plans\` (\`user_id\`, \`kind\`, \`starts_on\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
