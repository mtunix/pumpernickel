import { Migration } from '@mikro-orm/migrations';

export class Migration20261217064245_switch_pin extends Migration {

  override name = 'Migration20261217064245_switch_pin';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`sessions\` add column \`pin_failures\` integer not null default 0;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`sessions\` drop column \`pin_failures\`;`);
  }

}
