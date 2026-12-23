import { Migration } from '@mikro-orm/migrations';

export class Migration20261223090317_holidays extends Migration {

  override name = 'Migration20261223090317_holidays';

  override up(): void | Promise<void> {
    this.addSql(`create table "kept_apart" ("user_id" uuid not null, "plan_id" int not null, "exercise_id" int not null, primary key ("user_id", "plan_id", "exercise_id"));`);

    this.addSql(`alter table "plans" drop constraint "plans_starts_on_unique";`);
    this.addSql(`alter table "plans" add "kind" text collate "C" not null default 'usual', add "ends_on" date null;`);
    this.addSql(`alter table "plans" add constraint "plans_starts_on_unique" unique ("user_id", "kind", "starts_on");`);
    this.addSql(`alter table "plans" add constraint "plans_kind_check" check (kind IN ('usual', 'holiday'));`);
    this.addSql(`alter table "plans" add constraint "plans_ends_on_check" check ((kind = 'holiday' AND ends_on IS NOT NULL) OR (kind <> 'holiday' AND ends_on IS NULL));`);
    this.addSql(`alter table "plans" add constraint "plans_range_check" check (ends_on >= starts_on);`);

    this.addSql(`alter table "kept_apart" add constraint "kept_apart_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "kept_apart" add constraint "kept_apart_plan_id_foreign" foreign key ("plan_id") references "plans" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "kept_apart" add constraint "kept_apart_exercise_id_foreign" foreign key ("exercise_id") references "exercises" ("id") on update no action on delete cascade;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "kept_apart" cascade;`);

    // Holidays have no place in the plans before them (a usual plan may start the day one does): they go first.
    this.addSql(`delete from "plan_entries" where "plan_id" in (select "id" from "plans" where "kind" = 'holiday');`);
    this.addSql(`delete from "plans" where "kind" = 'holiday';`);

    this.addSql(`alter table "plans" drop constraint "plans_starts_on_unique";`);
    this.addSql(`alter table "plans" drop constraint "plans_kind_check";`);
    this.addSql(`alter table "plans" drop constraint "plans_ends_on_check";`);
    this.addSql(`alter table "plans" drop constraint "plans_range_check";`);
    this.addSql(`alter table "plans" drop column "kind", drop column "ends_on";`);
    this.addSql(`alter table "plans" add constraint "plans_starts_on_unique" unique ("user_id", "starts_on");`);
  }

}
