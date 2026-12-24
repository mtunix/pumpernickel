import { Migration } from '@mikro-orm/migrations';

export class Migration20261224215316_climbs extends Migration {

  override name = 'Migration20261224215316_climbs';

  override up(): void | Promise<void> {
    this.addSql(`create table "climbs" ("user_id" uuid not null, "date" date not null, "exercise_id" int not null, "colour_id" int not null, "flashes" int not null, "sends" int not null, "tries" int not null, primary key ("user_id", "date", "exercise_id", "colour_id"));`);

    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands', 'climbs'));`);

    this.addSql(`alter table "climbs" add constraint "climbs_user_id_date_exercise_id_foreign" foreign key ("user_id", "date", "exercise_id") references "set_logs" ("user_id", "date", "exercise_id") on update no action on delete cascade;`);
    this.addSql(`alter table "climbs" add constraint "climbs_colour_id_foreign" foreign key ("colour_id") references "gym_colours" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "climbs" add constraint "climbs_user_id_foreign" foreign key ("user_id") references "users" ("id") on update no action on delete cascade;`);
    this.addSql(`alter table "climbs" add constraint "climbs_flashes_check" check (flashes BETWEEN 0 AND 99);`);
    this.addSql(`alter table "climbs" add constraint "climbs_sends_check" check (sends BETWEEN 0 AND 99);`);
    this.addSql(`alter table "climbs" add constraint "climbs_tries_check" check (tries BETWEEN 0 AND 99);`);
  }

  override down(): void | Promise<void> {
    // (added by hand) The narrower check refuses them: they log their sessions as sets again, which stay.
    this.addSql(`update "exercises" set "track" = 'sets' where "track" = 'climbs';`);
    this.addSql(`drop table if exists "climbs" cascade;`);

    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands'));`);
  }

}
