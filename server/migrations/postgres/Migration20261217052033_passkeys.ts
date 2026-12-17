import { Migration } from '@mikro-orm/migrations';

export class Migration20261217052033_passkeys extends Migration {

  override name = 'Migration20261217052033_passkeys';

  override up(): void | Promise<void> {
    this.addSql(`create table "passkeys" ("id" uuid not null, "credential_id" text collate "C" not null, "user_id" uuid not null, "rp_id" text collate "C" not null, "public_key" text collate "C" not null, "counter" bigint not null, "transports" text collate "C" null, "device_type" text collate "C" not null, "backed_up" boolean not null, "name" text collate "C" not null, "created_at" text collate "C" not null, "last_used_at" text collate "C" null, primary key ("id"));`);
    this.addSql(`alter table "passkeys" add constraint "passkeys_credential_id_unique" unique ("credential_id");`);
    this.addSql(`create index "passkeys_user" on "passkeys" ("user_id");`);

    this.addSql(`alter table "passkeys" add constraint "passkeys_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "passkeys" cascade;`);
  }

}
