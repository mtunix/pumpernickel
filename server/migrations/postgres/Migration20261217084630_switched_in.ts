import { Migration } from '@mikro-orm/migrations';

export class Migration20261217084630_switched_in extends Migration {

  override name = 'Migration20261217084630_switched_in';

  override up(): void | Promise<void> {
    this.addSql(`alter table "sessions" add "switched_in_at" text collate "C" null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "sessions" drop column "switched_in_at";`);
  }

}
