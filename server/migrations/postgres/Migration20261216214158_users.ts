import { randomUUID } from 'node:crypto';
import { Migration } from '@mikro-orm/migrations';

export class Migration20261216214158_users extends Migration {

  override name = 'Migration20261216214158_users';

  override up(): void | Promise<void> {
    this.addSql(`create table "users" ("id" uuid not null, "username" text collate "C" not null, "display_name" text collate "C" not null, "password_hash" text collate "C" null, "switch_pin_hash" text collate "C" null, "role" text collate "C" not null, "created_at" text collate "C" not null, "disabled_at" text collate "C" null, "delete_after" text collate "C" null, primary key ("id"));`);
    this.addSql(`alter table "users" add constraint "users_username_unique" unique ("username");`);

    this.addSql(`alter table "users" add constraint "users_username_check" check (username <> '' AND username = lower(username));`);
    this.addSql(`alter table "users" add constraint "users_display_name_check" check (display_name <> '');`);
    this.addSql(`alter table "users" add constraint "users_role_check" check (role IN ('admin', 'member'));`);
    // By hand: the first person, an admin without a password (a later version's setup claims it, with a name and a
    // password of its own). Every row there is becomes theirs (the migrations after this one). Also in a new, empty database:
    // there is always someone to answer the requests for. The id is made here, as SQLite has no function for a UUID.
    this.addSql(`insert into "users" ("id", "username", "display_name", "role", "created_at") values ('${randomUUID()}', 'admin', 'Admin', 'admin', '${new Date().toISOString()}');`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "users" cascade;`);
  }

}
