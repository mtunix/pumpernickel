import { Migration } from '@mikro-orm/migrations';

export class Migration20261224202733_rest_seconds extends Migration {

  override name = 'Migration20261224202733_rest_seconds';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercises" add "rest_seconds" int null;`);
    this.addSql(`alter table "exercises" add constraint "exercises_rest_seconds_check" check (rest_seconds BETWEEN 5 AND 1800);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop constraint "exercises_rest_seconds_check";`);
    this.addSql(`alter table "exercises" drop column "rest_seconds";`);
  }

}
