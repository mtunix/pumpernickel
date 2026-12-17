import { Migration } from '@mikro-orm/migrations';

export class Migration20261217000332_auth extends Migration {

  override name = 'Migration20261217000332_auth';

  override up(): void | Promise<void> {
    this.addSql(`create table "invites" ("token_hash" text collate "C" not null, "kind" text collate "C" not null, "role" text collate "C" null, "user_id" uuid null, "created_by" uuid null, "created_at" text collate "C" not null, "expires_at" text collate "C" not null, "used_at" text collate "C" null, primary key ("token_hash"));`);
    this.addSql(`create index "invites_user" on "invites" ("user_id");`);

    this.addSql(`create table "devices" ("id" uuid not null, "token_hash" text collate "C" not null, "user_agent" text collate "C" null, "active_user_id" uuid null, "created_at" text collate "C" not null, "last_used_at" text collate "C" not null, primary key ("id"));`);
    this.addSql(`alter table "devices" add constraint "devices_token_hash_unique" unique ("token_hash");`);

    this.addSql(`create table "sessions" ("id" uuid not null, "device_id" uuid not null, "user_id" uuid not null, "method" text collate "C" not null, "created_at" text collate "C" not null, "last_used_at" text collate "C" not null, "expires_at" text collate "C" not null, primary key ("id"));`);
    this.addSql(`create index "sessions_user" on "sessions" ("user_id");`);
    this.addSql(`alter table "sessions" add constraint "sessions_device_user_unique" unique ("device_id", "user_id");`);

    this.addSql(`alter table "invites" add constraint "invites_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "invites" add constraint "invites_created_by_foreign" foreign key ("created_by") references "users" ("id") on update no action on delete set null;`);
    this.addSql(`alter table "invites" add constraint "invites_kind_check" check (kind IN ('invite', 'reset', 'login', 'setup'));`);
    this.addSql(`alter table "invites" add constraint "invites_role_check" check (role IS NULL OR role IN ('admin', 'member'));`);

    this.addSql(`alter table "devices" add constraint "devices_active_user_id_foreign" foreign key ("active_user_id") references "users" ("id") on update no action on delete set null;`);

    this.addSql(`alter table "sessions" add constraint "sessions_device_id_foreign" foreign key ("device_id") references "devices" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "sessions" add constraint "sessions_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "sessions" drop constraint "sessions_device_id_foreign";`);

    this.addSql(`drop table if exists "invites" cascade;`);
    this.addSql(`drop table if exists "devices" cascade;`);
    this.addSql(`drop table if exists "sessions" cascade;`);
  }

}
