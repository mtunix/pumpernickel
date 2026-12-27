import { Migration } from '@mikro-orm/migrations';

export class Migration20261227175416_alcohol extends Migration {

  override name = 'Migration20261227175416_alcohol';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`foods\` add column \`alcohol\` real null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`foods\` drop column \`alcohol\`;`);
  }

}
