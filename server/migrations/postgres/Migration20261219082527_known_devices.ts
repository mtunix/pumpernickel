import { Migration } from '@mikro-orm/migrations';

export class Migration20261219082527_known_devices extends Migration {

  override name = 'Migration20261219082527_known_devices';

  override up(): void | Promise<void> {
    this.addSql(`create table "known_devices" ("id" uuid not null, "token_hash" text collate "C" not null, "user_id" uuid not null, "created_at" text collate "C" not null, "last_sign_in_at" text collate "C" not null, primary key ("id"));`);
    this.addSql(`create index "known_devices_user" on "known_devices" ("user_id");`);
    this.addSql(`alter table "known_devices" add constraint "known_devices_token_user_unique" unique ("token_hash", "user_id");`);

    this.addSql(`alter table "known_devices" add constraint "known_devices_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "known_devices" cascade;`);
  }

}
