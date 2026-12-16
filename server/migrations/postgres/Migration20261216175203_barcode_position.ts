import { Migration } from '@mikro-orm/migrations';

export class Migration20261216175203_barcode_position extends Migration {

  override name = 'Migration20261216175203_barcode_position';

  override up(): void | Promise<void> {
    this.addSql(`alter table "food_barcodes" add "position" int not null default 0;`);
    // (SQLite numbers the rows it has in their old order. Here there are none to number: until this version the
    // diary wrote its tables in the SQLite file only.)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "food_barcodes" drop column "position";`);
  }

}
