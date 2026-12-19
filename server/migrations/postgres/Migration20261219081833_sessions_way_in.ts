import { Migration } from '@mikro-orm/migrations';

export class Migration20261219081833_sessions_way_in extends Migration {

  override name = 'Migration20261219081833_sessions_way_in';

  override up(): void | Promise<void> {
    this.addSql(`alter table "sessions" add "passkey_id" uuid null, add "identity_id" uuid null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "sessions" drop column "passkey_id", drop column "identity_id";`);
  }

}
