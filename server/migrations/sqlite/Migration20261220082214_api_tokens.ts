import { Migration } from '@mikro-orm/migrations';

export class Migration20261220082214_api_tokens extends Migration {

  override name = 'Migration20261220082214_api_tokens';

  override up(): void | Promise<void> {
    this.addSql(`create table \`api_tokens\` (\`id\` text not null primary key, \`user_id\` text not null, \`name\` text not null, \`token_hash\` text not null, \`scope\` text not null, \`created_at\` text not null, \`last_used_at\` text null, \`expires_at\` text null, constraint \`api_tokens_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`api_tokens_scope_check\` check (scope IN ('read', 'write')));`);
    this.addSql(`create unique index \`api_tokens_token_hash_unique\` on \`api_tokens\` (\`token_hash\`);`);
    this.addSql(`create index \`api_tokens_user\` on \`api_tokens\` (\`user_id\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`api_tokens\`;`);
  }

}
