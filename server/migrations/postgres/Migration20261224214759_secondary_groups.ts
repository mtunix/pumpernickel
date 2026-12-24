import { Migration } from '@mikro-orm/migrations';

export class Migration20261224214759_secondary_groups extends Migration {

  override name = 'Migration20261224214759_secondary_groups';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercise_groups" add "secondary" smallint not null default 0;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercise_groups" drop column "secondary";`);
  }

}
