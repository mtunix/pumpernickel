import { Migration } from '@mikro-orm/migrations';

export class Migration20261224171238_library_id extends Migration {

  override name = 'Migration20261224171238_library_id';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercises" add "library_id" text collate "C" null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop column "library_id";`);
  }

}
