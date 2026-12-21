import { Migration } from '@mikro-orm/migrations';

export class Migration20261221060026_bands extends Migration {

  override name = 'Migration20261221060026_bands';

  override up(): void | Promise<void> {
    this.addSql(`create table \`bands\` (\`id\` integer not null primary key, \`user_id\` text not null, \`name\` text not null, \`colour\` text not null, \`min_kg\` real not null, \`max_kg\` real not null, \`owned\` integer not null default 1, \`archived\` integer not null default 0, constraint \`bands_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`bands_name_check\` check (trim(name) <> ''), constraint \`bands_colour_check\` check (colour IN ('yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey')), constraint \`bands_min_kg_check\` check (min_kg > 0), constraint \`bands_range_check\` check (min_kg <= max_kg), constraint \`bands_max_kg_check\` check (max_kg <= 1000), constraint \`bands_owned_check\` check (owned BETWEEN 1 AND 4));`);
    this.addSql(`create unique index \`bands_name_unique\` on \`bands\` (\`user_id\`, \`name\`);`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists \`bands\`;`);
  }

}
