import { Migration } from '@mikro-orm/migrations';

export class Migration20261216185517_imported_weight_key extends Migration {

  override name = 'Migration20261216185517_imported_weight_key';

  override up(): void | Promise<void> {
    this.addSql(`alter table "imported_items" alter column "row_id" drop not null;`);
    // By hand, as in SQLite: a weigh-in an import made is the one on its key, the date. (Until this version the import
    // wrote to the SQLite file only, so there are none here; the statement keeps both migrations the same.)
    this.addSql(`update "imported_items" set "row_id" = null where "kind" = 'weight';`);
  }

  override down(): void | Promise<void> {
    // By hand: Postgres has no rowid to give a weigh-in back; 0, as SQLite's down gives a deleted one.
    this.addSql(`update "imported_items" set "row_id" = 0 where "row_id" is null;`);
    this.addSql(`alter table "imported_items" alter column "row_id" set not null;`);
  }

}
