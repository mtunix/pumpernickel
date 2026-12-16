import { Migration } from '@mikro-orm/migrations';

export class Migration20261216185515_imported_weight_key extends Migration {

  override name = 'Migration20261216185515_imported_weight_key';

  override up(): void | Promise<void> {
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`imported_items__temp_alter\` (\`source\` text not null, \`kind\` text not null, \`key\` text not null, \`row_id\` integer null, \`imported_at\` text not null, primary key (\`source\`, \`kind\`, \`key\`), constraint \`imported_items_kind_check\` check (kind IN ('intake', 'activity', 'food', 'weight')));`);
    // By hand: the rowids are copied too, so the rows keep their order (the order /api/export.json lists them in).
    this.addSql(`insert into \`imported_items__temp_alter\` (\`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\`) select \`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\` from \`imported_items\`;`);
    this.addSql(`drop table \`imported_items\`;`);
    this.addSql(`alter table \`imported_items__temp_alter\` rename to \`imported_items\`;`);
    this.addSql(`pragma foreign_keys = on;`);
    // By hand: a weigh-in's row_id was its rowid in weights, which Postgres has no counterpart of (and nothing read
    // it). The weigh-in an import made is the one on its key, the date.
    this.addSql(`update \`imported_items\` set \`row_id\` = null where \`kind\` = 'weight';`);
  }

  override down(): void | Promise<void> {
    // By hand (the generated one listed the columns out of order and every key column as a primary key of its own).
    this.addSql(`pragma foreign_keys = off;`);
    this.addSql(`create table \`imported_items__temp_alter\` (\`source\` text not null, \`kind\` text not null, \`key\` text not null, \`row_id\` integer not null, \`imported_at\` text not null, primary key (\`source\`, \`kind\`, \`key\`), constraint \`imported_items_kind_check\` check (kind IN ('intake', 'activity', 'food', 'weight')));`);
    // A weigh-in gets its rowid back, or 0 when it has been deleted since.
    this.addSql(`insert into \`imported_items__temp_alter\` (\`rowid\`, \`source\`, \`kind\`, \`key\`, \`row_id\`, \`imported_at\`) select \`rowid\`, \`source\`, \`kind\`, \`key\`, coalesce(\`row_id\`, (select \`w\`.\`rowid\` from \`weights\` as \`w\` where \`w\`.\`date\` = \`key\`), 0), \`imported_at\` from \`imported_items\`;`);
    this.addSql(`drop table \`imported_items\`;`);
    this.addSql(`alter table \`imported_items__temp_alter\` rename to \`imported_items\`;`);
    this.addSql(`pragma foreign_keys = on;`);
  }

}
