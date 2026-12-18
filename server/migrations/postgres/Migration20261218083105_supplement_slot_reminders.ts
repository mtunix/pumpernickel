import { Migration } from '@mikro-orm/migrations';

export class Migration20261218083105_supplement_slot_reminders extends Migration {

  override name = 'Migration20261218083105_supplement_slot_reminders';

  override up(): void | Promise<void> {
    this.addSql(`create table "supplement_slot_reminders_sent" ("user_id" uuid not null, "date" date not null, "slot" text collate "C" not null, "sent_at" text collate "C" not null, primary key ("user_id", "date", "slot"));`);

    this.addSql(`create table "supplement_slot_reminders" ("user_id" uuid not null, "slot" text collate "C" not null, "remind_by" text collate "C" not null, primary key ("user_id", "slot"));`);

    // Each person's earliest reminder time among the active supplements of a time of day becomes the time's, and the
    // reminders sent per supplement become sent for its time (so none goes out twice on the day of the update).
    this.addSql(`insert into "supplement_slot_reminders" ("user_id", "slot", "remind_by") select "user_id", "slot", min("remind_at") from "supplements" where "remind_at" is not null and "archived" = 0 group by "user_id", "slot";`);
    this.addSql(`insert into "supplement_slot_reminders_sent" ("user_id", "date", "slot", "sent_at") select r."user_id", r."date", s."slot", min(r."sent_at") from "supplement_reminders_sent" r join "supplements" s on s."id" = r."supplement_id" group by r."user_id", r."date", s."slot";`);

    this.addSql(`drop table if exists "supplement_reminders_sent" cascade;`);

    this.addSql(`alter table "supplements" drop column "remind_at";`);

    this.addSql(`alter table "supplement_slot_reminders_sent" add constraint "supplement_slot_reminders_sent_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);

    this.addSql(`alter table "supplement_slot_reminders" add constraint "supplement_slot_reminders_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "supplement_slot_reminders" add constraint "supplement_slot_reminders_slot_check" check (slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`create table "supplement_reminders_sent" ("date" date not null, "sent_at" text collate "C" not null, "supplement_id" int not null, "user_id" uuid not null, primary key ("user_id", "date", "supplement_id"));`);

    this.addSql(`drop table if exists "supplement_slot_reminders_sent" cascade;`);
    this.addSql(`drop table if exists "supplement_slot_reminders" cascade;`);

    this.addSql(`alter table "supplements" add "remind_at" text collate "C" null;`);

    this.addSql(`alter table "supplement_reminders_sent" add constraint "supplement_reminders_sent_supplement_id_foreign" foreign key ("supplement_id") references "supplements" ("id") on delete cascade;`);
    this.addSql(`alter table "supplement_reminders_sent" add constraint "supplement_reminders_sent_user_id_foreign" foreign key ("user_id") references "users" ("id") on delete cascade;`);
  }

}
