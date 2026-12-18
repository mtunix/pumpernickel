import { Migration } from '@mikro-orm/migrations';

export class Migration20261218083102_supplement_slot_reminders extends Migration {

  override name = 'Migration20261218083102_supplement_slot_reminders';

  override up(): void | Promise<void> {
    this.addSql(`create table \`supplement_slot_reminders_sent\` (\`user_id\` text not null, \`date\` text not null, \`slot\` text not null, \`sent_at\` text not null, primary key (\`user_id\`, \`date\`, \`slot\`), constraint \`supplement_slot_reminders_sent_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade);`);

    this.addSql(`create table \`supplement_slot_reminders\` (\`user_id\` text not null, \`slot\` text not null, \`remind_by\` text not null, primary key (\`user_id\`, \`slot\`), constraint \`supplement_slot_reminders_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on update no action on delete cascade, constraint \`supplement_slot_reminders_slot_check\` check (slot IN ('waking', 'breakfast', 'lunch', 'dinner', 'bed', 'any')));`);

    // Each person's earliest reminder time among the active supplements of a time of day becomes the time's, and the
    // reminders sent per supplement become sent for its time (so none goes out twice on the day of the update).
    this.addSql(`insert into \`supplement_slot_reminders\` (\`user_id\`, \`slot\`, \`remind_by\`) select \`user_id\`, \`slot\`, min(\`remind_at\`) from \`supplements\` where \`remind_at\` is not null and \`archived\` = 0 group by \`user_id\`, \`slot\`;`);
    this.addSql(`insert into \`supplement_slot_reminders_sent\` (\`user_id\`, \`date\`, \`slot\`, \`sent_at\`) select r.\`user_id\`, r.\`date\`, s.\`slot\`, min(r.\`sent_at\`) from \`supplement_reminders_sent\` r join \`supplements\` s on s.\`id\` = r.\`supplement_id\` group by r.\`user_id\`, r.\`date\`, s.\`slot\`;`);

    this.addSql(`drop table if exists \`supplement_reminders_sent\`;`);

    this.addSql(`alter table \`supplements\` drop column \`remind_at\`;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`create table \`supplement_reminders_sent\` (\`date\` text not null primary key, \`sent_at\` text not null, \`supplement_id\` integer not null primary key, \`user_id\` text not null primary key, primary key (\`user_id\`, \`date\`, \`supplement_id\`), constraint \`supplement_reminders_sent_supplement_id_foreign\` foreign key (\`supplement_id\`) references \`supplements\` (\`id\`) on delete cascade, constraint \`supplement_reminders_sent_user_id_foreign\` foreign key (\`user_id\`) references \`users\` (\`id\`) on delete cascade);`);

    this.addSql(`drop table if exists \`supplement_slot_reminders_sent\`;`);
    this.addSql(`drop table if exists \`supplement_slot_reminders\`;`);

    this.addSql(`alter table \`supplements\` add column \`remind_at\` text null;`);
  }

}
