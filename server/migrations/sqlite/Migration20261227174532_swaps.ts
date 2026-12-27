import { Migration } from '@mikro-orm/migrations';

export class Migration20261227174532_swaps extends Migration {

  override name = 'Migration20261227174532_swaps';

  override up(): void | Promise<void> {
    this.addSql(`alter table \`skipped_exercises\` add column \`instead_id\` integer null constraint \`skipped_exercises_instead_id_foreign\` references \`exercises\` (\`id\`) on update no action on delete set null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table \`skipped_exercises\` drop column \`instead_id\`;`);
  }

}
