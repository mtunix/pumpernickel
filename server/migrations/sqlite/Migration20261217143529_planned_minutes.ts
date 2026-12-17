import { Migration } from '@mikro-orm/migrations';

export class Migration20261217143529_planned_minutes extends Migration {

  override name = 'Migration20261217143529_planned_minutes';

  override up(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plan_entries__temp_alter\` (\`id\` integer not null primary key, \`plan_id\` integer null, \`weekday\` integer not null, \`position\` integer null, \`exercise_id\` integer not null, \`sets\` text not null, \`reps\` text not null, \`notes\` text not null, \`optional\` integer not null, \`minutes\` real null, \`user_id\` text not null, constraint \`plan_entries_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`plan_entries_weekday_check\` check (weekday BETWEEN 1 AND 7), constraint \`plan_entries_minutes_check\` check (minutes > 0));`);
    this.addSql(`insert into \`plan_entries__temp_alter\` (\`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\`, \`user_id\`) select \`id\`, \`plan_id\`, \`weekday\`, \`position\`, \`exercise_id\`, \`sets\`, \`reps\`, \`notes\`, \`optional\`, \`user_id\` from \`plan_entries\`;`);
    this.addSql(`drop table \`plan_entries\`;`);
    this.addSql(`alter table \`plan_entries__temp_alter\` rename to \`plan_entries\`;`);
    this.addSql(`create index \`plan_entries_plan\` on \`plan_entries\` (\`plan_id\`, \`weekday\`);`);
    this.addSql(`create index \`plan_entries_user\` on \`plan_entries\` (\`user_id\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`plan_entries__temp_alter\` (\`exercise_id\` integer not null, \`id\` integer not null primary key, \`notes\` text not null, \`optional\` integer not null, \`plan_id\` integer null, \`position\` integer null, \`reps\` text not null, \`sets\` text not null, \`user_id\` text not null, \`weekday\` integer not null, constraint \`plan_entries_exercise_id_foreign\` foreign key (\`exercise_id\`) references \`exercises\` (\`id\`) on delete cascade, constraint \`plan_entries_plan_id_foreign\` foreign key (\`plan_id\`) references \`plans\` (\`id\`) on delete cascade, constraint \`plan_entries_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade, constraint \`plan_entries_weekday_check\` check (weekday BETWEEN 1 AND 7));`);
    this.addSql(`insert into \`plan_entries__temp_alter\` (\`exercise_id\`, \`id\`, \`notes\`, \`optional\`, \`plan_id\`, \`position\`, \`reps\`, \`sets\`, \`user_id\`, \`weekday\`) select \`exercise_id\`, \`id\`, \`notes\`, \`optional\`, \`plan_id\`, \`position\`, \`reps\`, \`sets\`, \`user_id\`, \`weekday\` from \`plan_entries\`;`);
    this.addSql(`drop table \`plan_entries\`;`);
    this.addSql(`alter table \`plan_entries__temp_alter\` rename to \`plan_entries\`;`);
    this.addSql(`create index \`plan_entries_plan\` on \`plan_entries\` (\`plan_id\`, \`weekday\`);`);
    this.addSql(`create index \`plan_entries_user\` on \`plan_entries\` (\`user_id\`);`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
