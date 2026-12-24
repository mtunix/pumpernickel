import { Migration } from '@mikro-orm/migrations';

export class Migration20261224100055_assisted extends Migration {

  override name = 'Migration20261224100055_assisted';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`exercises\` add column \`assisted\` integer not null default 0;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`exercises\` drop column \`assisted\`;`);
  }

}
