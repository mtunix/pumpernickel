import { Migration } from '@mikro-orm/migrations';

export class Migration20261227174537_swaps extends Migration {

  override name = 'Migration20261227174537_swaps';

  override up(): void | Promise<void> {
    this.addSql(`alter table "skipped_exercises" add "instead_id" int null;`);
    this.addSql(`alter table "skipped_exercises" add constraint "skipped_exercises_instead_id_foreign" foreign key ("instead_id") references "exercises" ("id") on update no action on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "skipped_exercises" drop constraint "skipped_exercises_instead_id_foreign";`);

    this.addSql(`alter table "skipped_exercises" drop column "instead_id";`);
  }

}
