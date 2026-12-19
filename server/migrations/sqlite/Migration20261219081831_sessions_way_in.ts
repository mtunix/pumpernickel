import { Migration } from '@mikro-orm/migrations';

export class Migration20261219081831_sessions_way_in extends Migration {

  override name = 'Migration20261219081831_sessions_way_in';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`sessions\` add column \`passkey_id\` text null;`);
    this.addSql(`alter table \`sessions\` add column \`identity_id\` text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`sessions\` drop column \`passkey_id\`;`);
    this.addSql(`alter table \`sessions\` drop column \`identity_id\`;`);
  }

}
