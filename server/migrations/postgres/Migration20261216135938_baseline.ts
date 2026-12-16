import { Migration } from '@mikro-orm/migrations';

export class Migration20261216135938_baseline extends Migration {

  override name = 'Migration20261216135938_baseline';

  override up(): void | Promise<void> {
    this.addSql(`create table "waist" ("date" date not null, "cm" double precision not null, "neck_cm" double precision null, primary key ("date"));`);
    this.addSql(`alter table "waist" add constraint "waist_cm_check" check (cm BETWEEN 30 AND 250);`);
    this.addSql(`alter table "waist" add constraint "waist_neck_cm_check" check (neck_cm BETWEEN 20 AND 80);`);

    this.addSql(`create table "weights" ("date" date not null, "kg" double precision not null, primary key ("date"));`);
    this.addSql(`alter table "weights" add constraint "weights_kg_check" check (kg BETWEEN 20 AND 400);`);
  }

}
