import { Migration } from '@mikro-orm/migrations';

export class Migration20261221063433_band_sets extends Migration {

  override name = 'Migration20261221063433_band_sets';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted', 'bands'));`);

    this.addSql(`alter table "set_details" add "bands" text collate "C" null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted'));`);

    this.addSql(`alter table "set_details" drop column "bands";`);
  }

}
