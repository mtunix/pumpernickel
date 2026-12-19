import { Migration } from '@mikro-orm/migrations';

export class Migration20261219082525_known_devices extends Migration {

  override name = 'Migration20261219082525_known_devices';

  override up(): void | Promise<void> {
    this.addSql(`create table \`known_devices\` (\`id\` text not null primary key, \`token_hash\` text not null, \`user_id\` text not null, \`created_at\` text not null, \`last_sign_in_at\` text not null, constraint \`known_devices_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`create index \`known_devices_user\` on \`known_devices\` (\`user_id\`);`);
    this.addSql(`create unique index \`known_devices_token_user_unique\` on \`known_devices\` (\`token_hash\`, \`user_id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`known_devices\`;`);
  }

}
