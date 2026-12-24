import { Migration } from '@mikro-orm/migrations';

export class Migration20261224100111_assisted extends Migration {

  override name = 'Migration20261224100111_assisted';

  override up(): void | Promise<void> {
    this.addSql(`alter table "exercises" add "assisted" smallint not null default 0;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "exercises" drop column "assisted";`);
  }

}
