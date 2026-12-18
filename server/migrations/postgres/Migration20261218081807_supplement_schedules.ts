import { Migration } from '@mikro-orm/migrations';

export class Migration20261218081807_supplement_schedules extends Migration {

  override name = 'Migration20261218081807_supplement_schedules';

  override up(): void | Promise<void> {
    this.addSql(`alter table "supplements" add "schedule" text collate "C" not null default 'daily', add "weekdays" int null;`);
    this.addSql(`alter table "supplements" add constraint "supplements_schedule_check" check (schedule IN ('daily', 'optional', 'training', 'weekdays'));`);
    this.addSql(`alter table "supplements" add constraint "supplements_weekdays_check" check (weekdays BETWEEN 1 AND 127);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "supplements" drop constraint "supplements_schedule_check";`);
    this.addSql(`alter table "supplements" drop constraint "supplements_weekdays_check";`);
    this.addSql(`alter table "supplements" drop column "schedule", drop column "weekdays";`);
  }

}
