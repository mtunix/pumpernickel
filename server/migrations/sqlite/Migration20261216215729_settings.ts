import { Migration } from '@mikro-orm/migrations';

export class Migration20261216215729_settings extends Migration {

  override name = 'Migration20261216215729_settings';

  override up(): void | Promise<void> {
    this.addSql(`create table \`instance_settings\` (\`key\` text not null primary key, \`value\` text not null);`);

    this.addSql(`create table \`user_settings\` (\`user_id\` text not null, \`key\` text not null, \`value\` text not null, primary key (\`user_id\`, \`key\`), constraint \`user_settings_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);

    // By hand: the settings move. The food country and setup_checked are the instance's; every other key (language,
    // theme, units, uses, setup_done, and any other) the first user's, who has all the data there is (users).
    // (In the order they were stored: the export lists a table's rows in rowid order on SQLite.)
    this.addSql(`insert into \`instance_settings\` (\`key\`, \`value\`) select \`key\`, \`value\` from \`app_settings\` where \`key\` in ('food_country', 'setup_checked') order by rowid;`);
    this.addSql(`insert into \`user_settings\` (\`user_id\`, \`key\`, \`value\`) select (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1), \`key\`, \`value\` from \`app_settings\` where \`key\` not in ('food_country', 'setup_checked') order by rowid;`);

    this.addSql(`drop table if exists \`app_settings\`;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`create table \`app_settings\` (\`key\` text not null primary key, \`value\` text not null);`);

    // By hand: the settings back in one table, the instance's and the first user's (the others' are lost).
    this.addSql(`insert into \`app_settings\` (\`key\`, \`value\`) select \`key\`, \`value\` from \`instance_settings\`;`);
    this.addSql(`insert into \`app_settings\` (\`key\`, \`value\`) select \`key\`, \`value\` from \`user_settings\` where \`user_id\` = (select \`id\` from \`users\` where \`role\` = 'admin' order by \`created_at\`, \`id\` limit 1);`);

    this.addSql(`drop table if exists \`instance_settings\`;`);
    this.addSql(`drop table if exists \`user_settings\`;`);
  }

}
