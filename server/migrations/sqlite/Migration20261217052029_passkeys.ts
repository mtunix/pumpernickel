import { Migration } from '@mikro-orm/migrations';

export class Migration20261217052029_passkeys extends Migration {

  override name = 'Migration20261217052029_passkeys';

  override up(): void | Promise<void> {
    this.addSql(`create table \`passkeys\` (\`id\` text not null primary key, \`credential_id\` text not null, \`user_id\` text not null, \`rp_id\` text not null, \`public_key\` text not null, \`counter\` bigint not null, \`transports\` text null, \`device_type\` text not null, \`backed_up\` integer not null, \`name\` text not null, \`created_at\` text not null, \`last_used_at\` text null, constraint \`passkeys_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`create unique index \`passkeys_credential_id_unique\` on \`passkeys\` (\`credential_id\`);`);
    this.addSql(`create index \`passkeys_user\` on \`passkeys\` (\`user_id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`passkeys\`;`);
  }

}
