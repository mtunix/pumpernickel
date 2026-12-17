import { Migration } from '@mikro-orm/migrations';

export class Migration20261217143532_planned_minutes extends Migration {

  override name = 'Migration20261217143532_planned_minutes';

  override up(): void | Promise<void> {
    this.addSql(`alter table "plan_entries" add "minutes" double precision null;`);
    this.addSql(`alter table "plan_entries" add constraint "plan_entries_minutes_check" check (minutes > 0);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "plan_entries" drop constraint "plan_entries_minutes_check";`);
    this.addSql(`alter table "plan_entries" drop column "minutes";`);
  }

}
