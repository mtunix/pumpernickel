import { Migration } from '@mikro-orm/migrations';

export class Migration20261224223130_equipment extends Migration {

  override name = 'Migration20261224223130_equipment';

  override up(): void | Promise<void> {
    this.addSql(`alter table "plans" add "equipment" text collate "C" null;`);
    this.addSql(`alter table "plans" add constraint "plans_equipment_check" check (kind = 'holiday' OR equipment IS NULL);`);

    this.addSql(`alter table "exercises" add "equipment" text collate "C" null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop column "equipment";`);

    this.addSql(`alter table "plans" drop constraint "plans_equipment_check";`);
    this.addSql(`alter table "plans" drop column "equipment";`);
  }

}
