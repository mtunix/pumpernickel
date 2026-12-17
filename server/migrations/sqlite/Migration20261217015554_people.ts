import { Migration } from '@mikro-orm/migrations';

export class Migration20261217015554_people extends Migration {

  override name = 'Migration20261217015554_people';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`users\` add column \`last_sign_in_at\` text null;`);

    this.addSql(`alter table \`invites\` add column \`note\` text null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`invites\` drop column \`note\`;`);

    this.addSql(`alter table \`users\` drop column \`last_sign_in_at\`;`);
  }

}
