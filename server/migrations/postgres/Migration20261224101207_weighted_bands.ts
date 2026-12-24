import { Migration } from '@mikro-orm/migrations';

export class Migration20261224101207_weighted_bands extends Migration {

  override name = 'Migration20261224101207_weighted_bands';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands'));`);
  }

  override down(): void | Promise<void> {
    // (added by hand) The narrower check refuses them: kg alone, their sets keep both.
    this.addSql(`update "exercises" set "track" = 'weighted' where "track" = 'weighted_bands';`);
    this.addSql(`alter table "exercises" drop constraint "exercises_track_check";`);
    this.addSql(`alter table "exercises" add constraint "exercises_track_check" check (track IN ('sets', 'amount', 'weighted', 'bands'));`);
  }

}
