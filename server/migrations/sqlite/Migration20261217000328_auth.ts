import { Migration } from '@mikro-orm/migrations';

export class Migration20261217000328_auth extends Migration {

  override name = 'Migration20261217000328_auth';

  override up(): void | Promise<void> {
    this.addSql(`create table \`invites\` (\`token_hash\` text not null primary key, \`kind\` text not null, \`role\` text null, \`user_id\` text null, \`created_by\` text null, \`created_at\` text not null, \`expires_at\` text not null, \`used_at\` text null, constraint \`invites_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`invites_created_by_foreign\` foreign key (\`created_by\`) references \`users\` (\`id\`) on update no action on delete set null, constraint \`invites_kind_check\` check (kind IN ('invite', 'reset', 'login', 'setup')), constraint \`invites_role_check\` check (role IS NULL OR role IN ('admin', 'member')));`);
    this.addSql(`create index \`invites_user\` on \`invites\` (\`user_id\`);`);

    this.addSql(`create table \`devices\` (\`id\` text not null primary key, \`token_hash\` text not null, \`user_agent\` text null, \`active_user_id\` text null, \`created_at\` text not null, \`last_used_at\` text not null, constraint \`devices_active_user_id_foreign\` foreign key (\`active_user_id\`) references \`users\` (\`id\`) on update no action on delete set null);`);
    this.addSql(`create unique index \`devices_token_hash_unique\` on \`devices\` (\`token_hash\`);`);

    this.addSql(`create table \`sessions\` (\`id\` text not null primary key, \`device_id\` text not null, \`user_id\` text not null, \`method\` text not null, \`created_at\` text not null, \`last_used_at\` text not null, \`expires_at\` text not null, constraint \`sessions_device_id_foreign\` foreign key (\`device_id\`) references \`devices\` (\`id\`) on update no action on delete cascade, constraint \`sessions_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`create index \`sessions_user\` on \`sessions\` (\`user_id\`);`);
    this.addSql(`create unique index \`sessions_device_user_unique\` on \`sessions\` (\`device_id\`, \`user_id\`);`);
  }

  override down(): void | Promise<void> {
    // (By hand: sessions before the devices they refer to.)
    this.addSql(`drop table if exists \`sessions\`;`);
    this.addSql(`drop table if exists \`devices\`;`);
    this.addSql(`drop table if exists \`invites\`;`);
  }

}
