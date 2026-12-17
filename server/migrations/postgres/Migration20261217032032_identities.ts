import { Migration } from '@mikro-orm/migrations';

export class Migration20261217032032_identities extends Migration {

  override name = 'Migration20261217032032_identities';

  override up(): void | Promise<void> {
    this.addSql(`create table "identities" ("id" uuid not null, "provider" text collate "C" not null, "subject" text collate "C" not null, "user_id" uuid not null, "email" text collate "C" null, "created_at" text collate "C" not null, primary key ("id"));`);
    this.addSql(`create index "identities_user" on "identities" ("user_id");`);
    this.addSql(`alter table "identities" add constraint "identities_provider_subject_unique" unique ("provider", "subject");`);

    this.addSql(`alter table "identities" add constraint "identities_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "identities" cascade;`);
  }

}
