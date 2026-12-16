import { Migration } from '@mikro-orm/migrations';

export class Migration20261216175159_barcode_position extends Migration {

  override name = 'Migration20261216175159_barcode_position';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`food_barcodes\` add column \`position\` integer not null default 0;`);
    // Written by hand: before this column a food's barcodes were listed in the order of their rowids, the order they
    // were entered in. Numbered 0, 1, … per food in that order, as the app writes them from now on.
    this.addSql(`update \`food_barcodes\` set \`position\` = (select count(*) from \`food_barcodes\` as \`b\` where \`b\`.\`food_id\` = \`food_barcodes\`.\`food_id\` and \`b\`.\`rowid\` < \`food_barcodes\`.\`rowid\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`food_barcodes\` drop column \`position\`;`);
  }

}
