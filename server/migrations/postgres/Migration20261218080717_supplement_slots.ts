import { Migration } from '@mikro-orm/migrations';

export class Migration20261218080717_supplement_slots extends Migration {

  override name = 'Migration20261218080717_supplement_slots';

  override up(): void | Promise<void> {
    this.addSql(`alter table "supplements" add "slot" text collate "C" not null default 'any';`);
    this.addSql(`alter table "supplements" add constraint "supplements_slot_check" check (slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any'));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "supplements" drop constraint "supplements_slot_check";`);
    this.addSql(`alter table "supplements" drop column "slot";`);
  }

}
