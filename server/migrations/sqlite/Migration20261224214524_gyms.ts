import { Migration } from '@mikro-orm/migrations';

export class Migration20261224214524_gyms extends Migration {

  override name = 'Migration20261224214524_gyms';

  override up(): void | Promise<void> {
    this.addSql(`create table \`gyms\` (\`id\` integer not null primary key, \`user_id\` text not null, \`name\` text not null, \`archived\` integer not null default 0, constraint \`gyms_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`gyms_name_check\` check (trim(name) <> ''));`);
    this.addSql(`create unique index \`gyms_name_unique\` on \`gyms\` (\`user_id\`, \`name\`);`);

    this.addSql(`create table \`gym_colours\` (\`id\` integer not null primary key, \`user_id\` text not null, \`gym_id\` integer not null, \`name\` text not null, \`swatch\` text not null, \`position\` integer not null, \`archived\` integer not null default 0, constraint \`gym_colours_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`gym_colours_gym_id_foreign\` foreign key (\`gym_id\`) references \`gyms\` (\`id\`) on update no action on delete cascade, constraint \`gym_colours_name_check\` check (trim(name) <> ''), constraint \`gym_colours_swatch_check\` check (swatch IN ('white', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'turquoise', 'green', 'brown', 'grey', 'black')));`);
    this.addSql(`create index \`gym_colours_gym\` on \`gym_colours\` (\`user_id\`, \`gym_id\`);`);
  }

  override down(): void | Promise<void> {

    this.addSql(`drop table if exists \`gyms\`;`);
    this.addSql(`drop table if exists \`gym_colours\`;`);
  }

}
