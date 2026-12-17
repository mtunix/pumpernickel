import { Migration } from '@mikro-orm/migrations';

export class Migration20261217032030_identities extends Migration {

  override name = 'Migration20261217032030_identities';

  override up(): void | Promise<void> {
    this.addSql(`create table \`identities\` (\`id\` text not null primary key, \`provider\` text not null, \`subject\` text not null, \`user_id\` text not null, \`email\` text null, \`created_at\` text not null, constraint \`identities_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);
    this.addSql(`create index \`identities_user\` on \`identities\` (\`user_id\`);`);
    this.addSql(`create unique index \`identities_provider_subject_unique\` on \`identities\` (\`provider\`, \`subject\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`identities\`;`);
  }

}
