import { Migration } from '@mikro-orm/migrations';

export class Migration20261224214546_gyms extends Migration {

  override name = 'Migration20261224214546_gyms';

  override up(): void | Promise<void> {
    this.addSql(`create table "gyms" ("id" serial primary key, "user_id" uuid not null, "name" text collate "C" not null, "archived" smallint not null default 0);`);
    this.addSql(`alter table "gyms" add constraint "gyms_name_unique" unique ("user_id", "name");`);

    this.addSql(`create table "gym_colours" ("id" serial primary key, "user_id" uuid not null, "gym_id" int not null, "name" text collate "C" not null, "swatch" text collate "C" not null, "position" int not null, "archived" smallint not null default 0);`);
    this.addSql(`create index "gym_colours_gym" on "gym_colours" ("user_id", "gym_id");`);

    this.addSql(`alter table "gyms" add constraint "gyms_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "gyms" add constraint "gyms_name_check" check (TRIM(BOTH FROM name) <> '');`);

    this.addSql(`alter table "gym_colours" add constraint "gym_colours_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "gym_colours" add constraint "gym_colours_gym_id_foreign" foreign key ("gym_id") references "gyms" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "gym_colours" add constraint "gym_colours_name_check" check (TRIM(BOTH FROM name) <> '');`);
    this.addSql(`alter table "gym_colours" add constraint "gym_colours_swatch_check" check (swatch IN ('white', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'turquoise', 'green', 'brown', 'grey', 'black'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "gym_colours" drop constraint "gym_colours_gym_id_foreign";`);

    this.addSql(`drop table if exists "gyms" cascade;`);
    this.addSql(`drop table if exists "gym_colours" cascade;`);
  }

}
