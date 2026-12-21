import { Migration } from '@mikro-orm/migrations';

export class Migration20261221060029_bands extends Migration {

  override name = 'Migration20261221060029_bands';

  override up(): void | Promise<void> {
    this.addSql(`create table "bands" ("id" serial primary key, "user_id" uuid not null, "name" text collate "C" not null, "colour" text collate "C" not null, "min_kg" double precision not null, "max_kg" double precision not null, "owned" int not null default 1, "archived" smallint not null default 0);`);
    this.addSql(`alter table "bands" add constraint "bands_name_unique" unique ("user_id", "name");`);

    this.addSql(`alter table "bands" add constraint "bands_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "bands" add constraint "bands_name_check" check (TRIM(BOTH FROM name) <> '');`);
    this.addSql(`alter table "bands" add constraint "bands_colour_check" check (colour IN ('yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey'));`);
    this.addSql(`alter table "bands" add constraint "bands_min_kg_check" check (min_kg > 0);`);
    this.addSql(`alter table "bands" add constraint "bands_range_check" check (min_kg <= max_kg);`);
    this.addSql(`alter table "bands" add constraint "bands_max_kg_check" check (max_kg <= 1000);`);
    this.addSql(`alter table "bands" add constraint "bands_owned_check" check (owned BETWEEN 1 AND 4);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "bands" cascade;`);
  }

}
