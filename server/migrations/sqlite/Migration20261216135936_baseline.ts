import { Migration } from '@mikro-orm/migrations';

export class Migration20261216135936_baseline extends Migration {

  override name = 'Migration20261216135936_baseline';

  override up(): void | Promise<void> {
    this.addSql(`create table \`waist\` (\`date\` text not null primary key, \`cm\` real not null, \`neck_cm\` real null, constraint \`waist_cm_check\` check (cm BETWEEN 30 AND 250), constraint \`waist_neck_cm_check\` check (neck_cm BETWEEN 20 AND 80));`);

    this.addSql(`create table \`weights\` (\`date\` text not null primary key, \`kg\` real not null, constraint \`weights_kg_check\` check (kg BETWEEN 20 AND 400));`);
  }

}
