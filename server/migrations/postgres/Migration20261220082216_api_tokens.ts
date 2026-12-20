import { Migration } from '@mikro-orm/migrations';

export class Migration20261220082216_api_tokens extends Migration {

  override name = 'Migration20261220082216_api_tokens';

  override up(): void | Promise<void> {
    this.addSql(`create table "api_tokens" ("id" uuid not null, "user_id" uuid not null, "name" text collate "C" not null, "token_hash" text collate "C" not null, "scope" text collate "C" not null, "created_at" text collate "C" not null, "last_used_at" text collate "C" null, "expires_at" text collate "C" null, primary key ("id"));`);
    this.addSql(`alter table "api_tokens" add constraint "api_tokens_token_hash_unique" unique ("token_hash");`);
    this.addSql(`create index "api_tokens_user" on "api_tokens" ("user_id");`);

    this.addSql(`alter table "api_tokens" add constraint "api_tokens_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "api_tokens" add constraint "api_tokens_scope_check" check (scope IN ('read', 'write'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "api_tokens" cascade;`);
  }

}
