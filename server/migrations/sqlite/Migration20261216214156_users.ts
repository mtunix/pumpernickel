import { randomUUID } from 'node:crypto';
import { Migration } from '@mikro-orm/migrations';

export class Migration20261216214156_users extends Migration {

  override name = 'Migration20261216214156_users';

  override up(): void | Promise<void> {
    this.addSql(`create table \`users\` (\`id\` text not null primary key, \`username\` text not null, \`display_name\` text not null, \`password_hash\` text null, \`switch_pin_hash\` text null, \`role\` text not null, \`created_at\` text not null, \`disabled_at\` text null, \`delete_after\` text null, constraint \`users_username_check\` check (username <> '' AND username = lower(username)), constraint \`users_display_name_check\` check (display_name <> ''), constraint \`users_role_check\` check (role IN ('admin', 'member')));`);
    this.addSql(`create unique index \`users_username_unique\` on \`users\` (\`username\`);`);
    // By hand: the first person, an admin without a password (a later version's setup claims it, with a name and a
    // password of its own). Every row there is becomes theirs (the migrations after this one). Also in a new, empty database:
    // there is always someone to answer the requests for. The id is made here, as SQLite has no function for a UUID.
    this.addSql(`insert into \`users\` (\`id\`, \`username\`, \`display_name\`, \`role\`, \`created_at\`) values ('${randomUUID()}', 'admin', 'Admin', 'admin', '${new Date().toISOString()}');`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`users\`;`);
  }

}
