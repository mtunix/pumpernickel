# Database

Everything you enter is in one database, `training.db`: a SQLite file by default, or PostgreSQL with `DATABASE_URL`
(README.md, "Database"). `foods.db` is separate, always SQLite, and not described here (Food data).

- **ORM**: the server reads and writes `training.db` only through MikroORM 7. Each table is an entity, defined with
  its feature (`Weight` in `body/entities.ts`, …); `server/entities.ts` lists them all. On SQLite the ORM opens the file
  itself, on one connection, with foreign keys switched on (`server/platform/orm-sqlite.ts`, on `node:sqlite`; the driver is `sqlite-driver.ts`); on PostgreSQL
  it uses `pg`.
- **Write-ahead log (SQLite)**: once a file is opened and its tables are up to date (a file that is refused is left
  as it was), it is switched to `journal_mode = WAL`, with `synchronous = NORMAL` (`writeAhead`,
  `server/platform/orm-sqlite.ts`): the server and the command line share the file, and a reader isn't held up by a write nor
  a write by readers. While the server runs, recent commits are in `training.db-wal` next to the file, so copying
  `training.db` alone then is not a backup (the backup command is: Backup). Closing the database (the server's stop, `shutdown.ts`) writes the log
  into the file and removes it: after a clean stop `training.db` alone is complete. A database in memory (the tests)
  has no log.
- **Backup**: `node server/cli.ts backup <file>` (in the container:
  `docker compose exec pumpernickel node server/cli.ts backup /data/backup-2026-12-18.db`) writes a copy of the
  SQLite file to file, also while the server runs (`server/platform/backup.ts`). It reads the server's environment
  (`DATABASE_URL` or `DB_PATH`) and copies with SQLite's online backup API (`node:sqlite`'s `backup()`) in one step:
  one read transaction, so the copy is the database as of one commit, with what is only in the write-ahead log yet,
  while the server goes on writing (in several steps, a write between two would start the copy over). The file must
  not exist (it is made exclusively, never overwritten: `<file> is there already: a backup never overwrites a file.
  Choose a new name.`); a copy that fails is removed. Without a database there: `There is no database at <path>.`
  With PostgreSQL it copies nothing: `DATABASE_URL is PostgreSQL: back it up with pg_dump (README.md, "Data and
  backups").` Prints `Backed up <database> to <file>.`; exit codes 0, 1 (refused), 2 (usage).
- **Dry run of the migrations**: `node server/cli.ts migrate-dry-run <file>` runs the migrations of the version it
  ships with on a copy of a SQLite file, never on the file itself (`server/platform/dry-run.ts`), e.g. a new image's
  on a backup before the server is restarted on it: `docker run --rm --network none -v <data>:/data <new image> node
  server/cli.ts migrate-dry-run /data/backup.db`. The copy is made with the backup's API (so the file may be the
  server's, while it runs) in a folder of its own in the system's temporary folder (`TMPDIR`), and is removed at the
  end, also when something fails. It is brought up to date as the server's start does it (`openDatabase`: the
  migrations, an old file adopted first, then what every start makes, such as each person's first plan), its rows
  counted and checked with SQLite's `pragma integrity_check` and `pragma foreign_key_check`, before the migrations and
  after: a problem the file had before them already is no problem of the migrations, and fails nothing. It prints what
  was applied (`- applied migration <name>`, or `- no migration to apply: the file is up to date`), each table whose
  rows changed (`- plans: 2 → 3`; `- kept_apart: a new table, 0 rows`; `- weights: 5 → 4 (fewer)`; a table gone with
  rows in it is fewer too), the checks after the migrations (`ok`, or each problem, at most 20 of each, with how many
  were there before them: `foreign_key_check: 2 rows whose parent row is not there, 1 of them there before the
  migrations already`; `integrity_check: ok (before the migrations: 1 problem)`; rows without their parent compared by
  table and parent, as a rebuilt table may number its rows anew), and then `No table lost rows, and both checks pass.`
  (exit code 0; when the file had problems, `No table lost rows, and the migrations made no new problem (the file had
  some before them: above).`) or `Failed: …` with what failed (`rows were lost (<tables>)`, `integrity_check found new
  problems`, `foreign_key_check found new rows without their parent`; 1). Migrations that throw: `The dry
  run failed on the copy of <file>: <error>` (1); no file there: `There is no database at <file>.` (1); 2 for the
  usage. Images older than the command don't have it (the usage, exit code 2).
- **Row counts**: `node server/cli.ts row-counts [file]` prints the rows of each table of a SQLite file (by default
  the server's, `DATABASE_URL` or `DB_PATH`), SQLite's own tables left out, as JSON by table name, e.g.
  `{ "plans": 3, "weights": 120 }` (`server/platform/row-counts.ts`). It reads in one transaction, so it may run while
  the server runs and sees the file as of one commit, and it never writes the file: with a `-wal` next to it (the
  server has it open, or stopped without closing it) on a read-only connection, as one that may write would, closing
  last, write the log into the file; else on a connection that may not write (`PRAGMA query_only`), as a read-only one
  would leave `-wal` and `-shm` files next to a file nobody else has open. No file there:
  `There is no database at <file>.`, one that isn't SQLite: `<file> is not a SQLite database.`, PostgreSQL:
  `DATABASE_URL is PostgreSQL: row-counts counts the rows of a SQLite file.` (exit code 1). The deploy compares them
  before and after (Develop, "Deploy").
- **Migrations**: the tables are made and changed only by migrations, one set per database
  (`server/migrations/sqlite`, `server/migrations/postgres`, each starting with a baseline). They run on every start,
  before the server listens. After changing an entity, `npm run migrations -- create <name>` writes the migration for
  both databases; `npm run migrations -- check` (also in CI) fails when the entities and the migrations disagree.
- **Adopting an old file**: a SQLite file from before the migrations (0.1.x) has tables but no migrations table. On its
  first start it is adopted once (`server/platform/legacy-schema.ts`): brought to the last shape the old code made, checked
  against the baseline, rebuilt exactly as the baseline makes its tables, with all rows, and marked as at the
  baseline, in one transaction. A file that doesn't match is refused with what is wrong and left unchanged; a file of
  another app is refused too. Then the later migrations run as on any database.
- **Same answers on both**: the API answers the same on SQLite and PostgreSQL. The rules for that (transactions, ids,
  upserts, flags, dates, ordering, rounding, raw SQL) are at the top of `server/platform/orm.ts`. Two known differences:
  ids are not reused on PostgreSQL (a deleted or failed insert's id stays gone), and `/api/export.json` lists rows of
  tables without an `id` in key order on PostgreSQL (a food's barcodes by food and position), in the order they
  were written on SQLite (`server/export/export.ts`).
- **Requests**: each request has an EntityManager of its own (`requestEm()`, `server/platform/request-em.ts`), the person's it
  is for; data functions take it as a parameter. Ids and dates from a request are checked before they reach a query.
- **At the same moment**: on PostgreSQL two requests' transactions run side by side and may both read what was there
  before either wrote (READ COMMITTED); on SQLite one waits for the other. Following a skill and moving its step read
  first what they go by, so they take turns for each person (`inTurn` in `server/platform/owner.ts`: the person's row in
  `users` is locked until the transaction ends, on PostgreSQL only). The lock is `FOR NO KEY UPDATE`: `FOR UPDATE` would
  also stop every other request that writes a row of the person's (its foreign key's check), and with one of those
  halfway through, each could wait for the other (a deadlock). They don't take turns with other changes of the plan.
  PGlite has one connection too, so only a PostgreSQL server shows whether it works:
  `server/training/skills.overlap.test.ts` runs those tests with a `postgres://` `TEST_DATABASE_URL`, as CI does.
- **Tests**: `server/testing/test-databases.ts` gives each test a fresh database: SQLite in memory by default, PostgreSQL with
  `TEST_DATABASE_URL` (`pglite` or a `postgres://` URL). Tests that compare the databases run on all of them
  (SQLite in memory, a SQLite file, PGlite). Each test file's PGlite starts from a saved copy of a migrated one
  (`server/testing/test-pglite.ts`, in `node_modules/.cache`, made again when the migrations change). A server test
  has 15 s, room for a machine busy with other runs (`vite.config.ts`; a page test 20 s; a server hook 30 s, as a
  file's `beforeAll` may build a foods database), and 4 times that on PGlite,
  about 3 times as slow as SQLite in memory and slower still on a busy machine (`describeDatabases` gives the tests on
  each database its time; with `TEST_DATABASE_URL=pglite` every test of a file that uses the databases has it); a long
  test (`longTest(ms)`) 4 times its time on PGlite too, and 10 times on a PostgreSQL server, where every query is a
  round trip. Each test has an ORM of its own, which refuses every query once the test is over: a test that ran out of
  time goes on, but what it still sends reaches no other test (on PostgreSQL a file's tests share the tables, emptied
  for each test). A transaction it has open then rolls back, unless the test's own code catches the refusal and goes
  on; either way it ends before the next test empties the tables. So cleanup that touches the database goes in an
  `afterEach` or a fixture, or in an `onTestFinished` registered after `open()` (they run last first); one registered
  before `open()`, an `onTestFailed` or an `afterAll` is refused. The tests hash passwords and PINs at scrypt N=2^10
  instead of 2^15, and `vi.waitFor` keeps trying for 5 s, as Testing Library's waits do
  (`server/testing/test-setup.ts`). Test runs on one machine take turns, from any checkout or worktree
  (`scripts/test-lock.ts`, `/tmp/pumpernickel-tests.lock`): a run that finds another going says whose it is and waits
  for it; not in watch mode, nor with `TEST_LOCK=off`.

**Users and ownership.** Everything someone enters is theirs; nobody else's request reads it, changes it or names it.

- **People in the data**: a `users` table (`server/platform/users.ts`; ids are UUIDs, `uuid` on PostgreSQL, text on SQLite),
  and `user_id` on every table of someone's data, child tables included (not on `users`, `instance_settings`, the sign-in tables and the
  migrations' list): NOT NULL, a foreign key to `users` with ON DELETE CASCADE, the first column of the table's keys
  (a date is unique per person, a name of an exercise, group, band or supplement per person, a barcode per person, …).
  Integer ids stay unique across everyone. Deleting a person deletes every row of theirs, in every table, and nothing
  of anyone else's. The migrations make the first person, an admin `admin` without a password, also in a new
  database, and give them every row there was. A request is the signed-in person's (Accounts and sign-in); with
  `AUTH=none`, the first person's (the oldest admin, `firstUserId`). The sign-in tables (`devices`, `sessions`,
  `invites`, `identities`, `passkeys`, `known_devices`, `api_tokens`) are the instance's: no `user_id` of the owner filter (their
  person column is `personId` in the entities, `user_id` in the table), not in the exports, reached only by
  `server/auth/`.
  `devices.active_user_id`: who is active on the device (The switcher). `sessions.pin_failures` (integer, 0): wrong
  PINs in a row for that person on that device. `sessions.switched_in_at` (or null): when the switcher last made
  the person active there (from then on the session is never a recent sign-in). `sessions.passkey_id`,
  `sessions.identity_id` (or null; no foreign key): the passkey or the OpenID Connect login the session was signed in
  with; sessions from before they were kept have neither and are left alone. `users.switch_pin_hash`: the PIN's scrypt hash, or null.
  `passkeys`: `id`, `credential_id` (unique), `user_id` (ON DELETE CASCADE), `rp_id` (the RP ID it was made for),
  `public_key` (COSE, base64url), `counter` (64 bits), `transports` (JSON, or null), `device_type`, `backed_up`,
  `name`, `created_at`, `last_used_at`; index on `user_id`.
  `api_tokens`: a person's tokens for a program to reach their data: `id`, `user_id` (ON DELETE CASCADE), `name`,
  `token_hash` (the token's SHA-256, unique: the token itself is never stored), `scope` (`read` or `write`, a check),
  `created_at`, `last_used_at` (null until used), `expires_at` (null: until revoked; else ISO in UTC,
  `2027-06-01T00:00:00.000Z`); index on `user_id`. Made by `POST /api/me/tokens` and the command line's `api-token`
  (Accounts and sign-in, "API tokens").
- **Whose rows** (`server/platform/owner.ts`): an EntityManager belongs to one person (`asUser`); the filter `owner` adds
  `user_id = <them>` to every query of someone's data (reads, counts, updates, deletes, the query builder), and every
  row written gets their `user_id`; an EntityManager without a person refuses both. Writing a row as another person's,
  an upsert whose conflict target lacks `user_id` and switching the filter off are refused.
- **Ids of other rows**: a row written that names another row of someone's data by id (an exercise's group, a plan
  entry's exercise, a logged exercise, …) is checked against the person's own rows, by every way of writing
  (`insert`, `upsert`, `nativeUpdate`, the query builder, flushing an entity). Another person's id is refused as an id
  no row has (`NoSuchRow`, a foreign-key error: 400 in a route, "There is no such exercise."), so an answer doesn't tell
  whether it exists; so is a value no row can have as its id (1.5, `abc`, beyond Postgres's integer), which the two
  databases would store differently. The database's foreign keys are on the id alone and would let it through.
- **What a constraint refuses** and no route checked before is a 400 with a message in the request's language, the same
  on both databases and never the database's words (`server/platform/refusals.ts`): a name taken (UNIQUE), a row that
  isn't there (a foreign key), `"goal" is missing.` (NOT NULL), `The value of "sex" is not allowed.` (CHECK), the field
  as the API names it. Any other error of a database (a full disk, a lock held for over 5 s, a mistake in a query) is a
  fault of the server's on both: 500, and its stack in the log (accounts.md, "Errors no route answers").
- **Settings** are a person's (`user_settings`: language, theme, units, uses, setup) or the instance's
  (`instance_settings`: the food country, `setup_checked`, `instance_setup_done`, the keys of the flow cookies
  `oidc_state_key` and `passkey_flow_key` (never exported), `device_data_owner`: set once at
  start to the oldest account, whose is what a device kept from before there were accounts, `Me.first`; `backed_up_at`: the last backup of the app
  without a server). Background work (reminders,
  completing past days, pruning idempotency keys, start-up) runs for each person, on an EntityManager of theirs; but for
  pruning, nothing for a disabled (or deleted) person. Deleted people are removed with all their rows 30 days after
  the delete (Accounts and sign-in, "People"). A failed food import is sent to every admin who is not disabled, in their language.
- **The instance's routes**: two routes change what is everyone's, and only an admin's request does
  (`requireAdmin`, `server/auth/guards.ts`; anyone else's, and an API token's, is answered 403):
  `PUT /api/foods/country` and `POST /api/foods/import`. Reading them (`GET /api/foods/country`, `GET /api/foods/import`) is anyone's. The admin's
  management of accounts (`/api/admin/*`, Accounts and sign-in) reads and writes only `users` and `invites`.
- **Rules for new code**:
  - The person comes from the EntityManager, never from a request's body or query: `requestEm()` in a route, an
    EntityManager handed in to a data function, `userEm(orm, id)` (or `userEmIn(em, id)` in a transaction) for work
    outside requests, one per person. Never `orm.em` itself for someone's data: it has no person and refuses.
  - A new table of someone's data gets `userId: () => owner()` (`server/platform/owner.ts`) as its first property, first in its
    primary key or unique keys, and is listed in `server/entities.ts`; then the filter, the stamping and the checks of ids
    apply to it, and `npm run migrations -- create` writes the column, the foreign key and the cascade. A table of the
    instance's has no `user_id`, and a route that changes it is behind `requireAdmin`.
  - A unique key or an upsert's conflict target of someone's data includes `user_id`.
  - No SQL by hand on someone's data: the ORM, or the query builder with `await qb.applyFilters()`. The filter is never
    switched off. `server/platform/raw-sql.test.ts` (in `npm test`) reads the server's code and fails on SQL by hand
    (`execute` with SQL, the connection, Kysely, `raw()`, `node:sqlite`), a query builder's SQL taken as text, the
    filter switched off, or a query builder in a file that never calls `applyFilters`, outside a short allow-list,
    each entry with its reason (foods.db, adopting a file from before the ORM, the driver, the tests' databases, …).
    A new entry needs a reason why no other person's rows can be reached.
- **How it is tested**: `server/platform/owner.test.ts` (the filter, the stamping, the refusals, the ids of other rows, every
  way of reading and writing, on SQLite and PGlite); `server/isolation.test.ts` (on every database: two people with
  data in every table, made through the API; every route that reads, as B, answers the same as with B alone and shows
  nothing of A's; every route that takes an id or names a row, given A's ids, answers as for an id no row has and
  changes nothing; B's writes to the same keys, names, dates and idempotency keys as A's work and leave A alone; the
  exports are B's alone; deleting A takes A's rows from every table and nothing of B's. The routes are read from the
  Express app, so a new route fails the test until it is in one of its lists or in the exempt list with a reason);
  `server/jobs.test.ts` (the reminders, completing past days and the food import notice with several people, one of
  them disabled); `server/admin.test.ts` (the instance's routes for a member and an admin).
