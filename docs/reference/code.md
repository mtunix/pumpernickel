# Code

One bullet per folder: `shared/`, the server's, `scripts/`, `standalone/`, `e2e/` (the client's are in
[Client code](code-client.md), `mcp/` in [MCP adapter](mcp.md)); then what runs through several of
them (units, language & format, adding a theme, the tests).

- `shared/` — pure code that both the server and the client run, so a rule is written once. It imports only
  `shared/`: no server or client code, no package, no Node builtin (`scripts/architecture.test.ts` checks it).
  `dates.ts` dates as text: weeks, ranges, the local date and time; `text.ts` text in the order the databases compare it (`compareText`, which
  `server/platform/orm-types.ts` passes on to the server); `energy.ts` the energy math as pure functions (BMR, deficit
  and pace, activity kcal, day target, macros, nutrient limits, least-squares slope, adaptive TDEE); `units.ts` and
  `locale.ts` (see Units and Language & format below); `profile.ts` which profile version is in force on a date (`versionOn`); `theme.ts` the default theme id and what an id may be; `i18n/`
  the server's words, which shared code says too (see Language & format). And the features' rules the client runs too:
  - `training/rules.ts`: what a set means (done at the lower end of "5–6", which details are kept, what a set may
    hold); `training/bands.ts`: what a band may hold (its colours, its range, how many), what a set's bands may be
    and a combination's range and strength, and whether an exercise's bands resist or help (`rules.ts` imports it, so it imports nothing of `rules.ts`);
    `training/climbs.ts`: what a gym and its colours may hold, a session's boulders per colour, and the hardest of them;
    `training/holidays.ts`: the holiday a date lies in (`holidayOn`, compared as the databases compare text);
  - `training/stall.ts`: whether an exercise's last sessions brought no progress (`stallOf`), and the kg to use in the
    lighter week after it and to go back to then (`lighterWeek`);
  - `training/skills/`: the skills one can follow (see [Skills](skills.md)). `skills.ts`, their steps, targets and needs, plain
    data, each skill in its group; `graph.ts`, which step comes before and after which, and its level, and the tree of
    the skills (`buildsOn`, `opens`, `treeOf`); `sessions.ts`, how a target judges a
    person's sessions (which sets count, when two are in a row); on top of it `reached.ts`, whether a goal
    or a need was reached, also by something harder; `standing.ts`, what the Training day says of
    a step (`daySkill`) and the reps of a new one (`plannedReps`), and `answers.ts`, a skill as the API answers it
    (`skillSummary`, `skillDetail`, and `exercisesOf`, the exercises to read for it), with the types of the answers;
  - `training/week.ts`: what a set counts for a muscle group (`shareOf`) and a week's sets per group, done and still
    planned (`weekTotals`), also run offline by the client;
  - `training/swaps.ts`: what can stand in for an exercise with the equipment there is, the best first;
    `training/instead.ts`: what one swapped in for a day takes over from the planned one, also run offline by the client;
  - `training/starter/`: the starter content, plain data: `groups.ts` the 12 standard muscle groups, `exercises.ts`
    the exercise library (its ids are permanent), `equipment.ts` the equipment there is to need, `match.ts` finding one of
    them by its names, `templates.ts` the starter plans, `week.ts` one of them on the days picked, `localized.ts` + `de.ts` (see Language & format); the server's
    `training/starter.ts` adds them as ordinary rows;
  - `training/library/`: `how-to.en.ts` and `how-to.de.ts`, how each library exercise is done, by its id (`tsc` fails
    when one is missing); only the client's `training/exercises/how-to.ts` loads them, with `import()`
    (`scripts/architecture.test.ts` checks it); `families.ts`, which one is the next easier or harder;
  - `diary/meals.ts`: the keys of the day's four meals, in order (the server, the client and `mcp/` use them);
  - `diary/rules.ts`: scaling an entry's nutrients and how the API rounds them, a changed amount or portion (also the
    portion an entry was logged with), a quick add's name and nutrients, meal and day totals, and how your foods and
    combos are matched and ordered in a search;
  - `supplements.ts`: the units, times of day and schedules a supplement can have, and whether a day's amount is
    complete, partial or above its dose;
  - `food-data/`: `item.ts`, a food item and its nutrients; `packs.ts`, the state of the food packs without a server; `normalize.ts`, the folding for search;
  - `activities/from-training.ts`: From training (done sets → minutes → kcal), also run offline by the client.
  - `day-energy.ts`: everything the app says about a day's energy from its inputs (`dayEnergy`), and the weekly line,
    also run offline by the client.
- `server/` — the Express API; `training.db` through the ORM (see Database). Node runs the `.ts` files directly.
  The composition files put the features together, and only they may import every feature: `main.ts` starts the
  server (the environment's settings, the database, the app, the jobs that run outside requests, the stop on a
  signal); `features.ts` registers the features' routes, for the server and for the app without one alike; `app.ts`
  puts them together with what only a server has (plus `/api/health`, which answers `{ ok: true, version }` for the
  Docker healthcheck and More → About); `cli.ts` the command line (`login-link`, `api-token`, `api-tokens`,
  `revoke-token`, `backup`, `migrate-dry-run`, `row-counts`); `db.ts` opens the database (`openDatabase`: SQLite or
  PostgreSQL, migrations, then `start.ts`); `start.ts` what every start does (`startDatabase`) and what a new person
  needs (`startUser`); `entities.ts` lists every feature's tables for the ORM. The features build on each other in
  this order: `settings`, `auth`, `food-data`, `diary`, `supplements`, `body`, `training`, `activities`, `energy`,
  `reminders`, `import-ont`, `setup`, `export`. A feature's code imports only its own folder, the features before it,
  `platform/` and `shared/`, and another feature only through its `index.ts`, which only re-exports what the feature
  hands out: functions and types, and of its tables only the lists the export takes. Within a feature, the tables are
  in `entities.ts`, the reads, writes and server-only logic in a file per topic (`<topic>.ts`), the HTTP in
  `<topic>.routes.ts`. Only the routes files, `platform/` and the composition files import `express`, and only
  `entities.ts` files and `platform/` define tables (`defineEntity`). A routes file reads and writes no table itself: it
  asks its topic's file (but in `auth/`). Two lasting exceptions take `express` elsewhere:
  `auth/`, whose sign-in flows are HTTP through and through, and `settings/request-locale.ts`, an Express middleware.
  A feature's tables are its own: another feature reads and writes them only through the functions its `index.ts`
  exports, never with queries of its own. The features' code also runs without Node, as an app without a server needs
  it: what the routes, the entities, `start.ts` and SQLite's migrations load imports no `node:` module and no package
  but the ORM. What opens a file, a socket or a process is in a file of its own that a composition file hands in
  (`food-data/store.ts`, `platform/orm.ts`). Left out are the routes only a server has: `auth/`, `import-ont/`,
  `reminders/` and the food import. `scripts/architecture.test.ts` checks all of this. Writes that belong together run
  in one `em.transactional` (nested ones are savepoints).
- `server/platform/` — what every feature builds on. It imports none of them but the list of tables
  (`server/entities.ts`, which the ORM needs; `scripts/architecture.test.ts` checks it): `orm.ts` the ORM (opening
  the databases, migrations, conventions), `orm-options.ts` its options that need no file, `orm-types.ts` column types and helpers shared by the entities (`plainRows`, `rowId`, …),
  `sqlite-driver.ts` its SQLite driver, `orm-sqlite.ts` the connection of it on `node:sqlite`, `async-context.ts` what
  belongs to the request being answered (AsyncLocalStorage), `zip.ts` a reader of zip files, `refusals.ts` what a broken constraint says (see Database), `errors.ts` the answer
  and the log line of any other error (see Accounts and sign-in, Errors no route answers), `json-body.ts` reading a
  request's JSON, `users.ts` the
  people (and what a username may be), `owner.ts` whose rows (see Database), `request-em.ts` each request's
  EntityManager, `idempotency.ts` the Idempotency-Key middleware (see Offline), `rate-limit.ts` the rate limits'
  numbers, their 429, `RATE_LIMIT` and `TRUST_PROXY` (the limiters are installed first thing in `app.ts`, see Rate
  limits), `csv.ts` CSV quoting for both exports, `backup.ts` the copy of
  a SQLite file, `legacy-schema.ts` the adoption of old files, `version.ts` the version this server runs
  (`APP_VERSION` if set and not empty, as a release image is built; otherwise `package.json`'s `version` plus `-dev`),
  `client.ts` the built app (after the API, behind its general rate limit; from `dist/`, or the folder `CLIENT_DIR`
  names, which must hold a build), `listen.ts` the address to listen on (`LISTEN_ADDRESS`: an IP address, or unset
  for every interface) and the listening (an address not this machine's or a port in use stops the start, saying
  where), `headers.ts` the security headers of every answer, and `shutdown.ts` the stop on SIGTERM
  (`docker stop`) or SIGINT (Ctrl-C): no new connections, requests under way get 5 s to finish, the database is
  closed, exit 0 (a second signal, or still running after 8 s: exit 1 at once).
- `server/testing/` — the tests' helpers: `test-databases.ts`, `test-pglite.ts`, `test-setup.ts` (see Database), and
  `requests.ts` (`send`: a request as the client sends it, `Content-Type: application/json` with a body or without,
  that fails the test on any answer but 2xx or the status it names; `expectStatus`: the same check, for a helper
  that sends its own way), and `training.ts` (for the skills' tests: library exercises added, sets logged and planned
  through the routes).
- `server/settings/` — key/value settings as JSON (`settings.ts`): a person's in `user_settings`, the units, the
  language, the theme, the rest timer, how secondary muscle groups count, the equipment they have and the skills
  they follow; the instance's in
  `instance_settings`, the food country, `setup_checked`, `instance_setup_done`, `device_data_owner` and `backed_up_at`. The two tables are in `entities.ts`,
  `GET/PUT /api/settings` in `settings.routes.ts`. `request-locale.ts`: each request runs in its locale (see Language & format).
- `server/auth/` — signing in (see Accounts and sign-in): `settings.ts` (how people sign in, from the environment), `me.ts` (what `/api/me` says of the person, also without a server),
  `passwords.ts`, `cookies.ts`, `tokens.ts`, `entities.ts` (devices, sessions, invites, identities, passkeys, API tokens),
  `sessions.ts`, `request-auth.ts` (whom signing in found for a request), `known-devices.ts` (the devices a person signed in on, which failed tries for their name don't lock
  out), `api-tokens.ts` (API tokens: the Bearer sign-in, the routes a token reaches, `GET /api/me/token`; making, listing and
  revoking them),
  `links.ts` (the one-time links), `redeem.ts` (using one), `setup.ts` (the first admin, and
  `changeAccounts`), `auth.routes.ts`, `answers.ts` (what the routes of signing in share: their options, `me`, the
  answers several give alike), `ending.ts` (ending a person's sessions, links and tokens; the delete of an account), `guards.ts`
  (`requirePerson`, `requireAdmin`, `refuseAdding`), `limits.ts` (the rate limits of failed sign-ins), `csrf.ts`, `people.ts` (the admin's management of people), `purge.ts` (removing
  deleted accounts), `header.ts` (`AUTH=header`), `oidc.ts`, `passkeys.ts` (passkeys), `switch.ts` (the switcher and
  the PIN), `ways-in.ts` (a person's ways in, and re-authentication before one is added), `sealed.ts` (the
  signed flow cookies); for tests only `fake-oidc.ts` and `fake-authenticator.ts`. Its `index.ts` hands out only
  `requireAdmin`. Not split into topics and routes, as its flows are HTTP through and through.
- `server/food-data/` — the food data (see Food data): `import.ts` (the import job), `import-runner.ts` (the import
  run by the server, in a child process `import-child.ts`; its API in `import-runner.routes.ts`),
  `import-schedule.ts` (first start, monthly, `FOOD_IMPORT`), `fake-import.ts` (a fake child for tests),
  `countries.ts` (the food countries), `country.ts` (the food country setting; its API in `country.routes.ts`),
  `import-country.ts` (the import job's),
  `bls.ts`/`usda.ts`/`off-export.ts` (the sources), `off.ts` (what an OFF product becomes), `xlsx.ts` (the reader for
  the BLS download, with `platform/zip.ts`), `database-writer.ts` (foods.db layout, filling one), `database-file.ts` (the
  import's, in a file), `pack.ts` (food packs), `download.ts` (a source from a path or URL), `database.ts` (search, and what the file says of itself: `foodsInfo`), `store.ts` (opening/reopening foods.db), `live.ts` (the live OFF API),
  `foods.routes.ts` (the `/api/foods` endpoints), `fixtures/` (samples of the sources). Its `index.ts` hands out
  `barcodeKey`, the `YourFoods` hook, the type of the reference food look-up (`RefFood`).
- `server/diary/` — the food diary and your foods. `your-foods.ts`: your foods, portions, barcodes, the "yours" search
  hook, suggestions; `createFood` makes a food with its portions and barcodes, also for recipes, copies and the
  import. `suggest.ts` scores foods per meal, steady amounts and the usual foods. `meals.ts`: meal keys and names.
  `diary.ts`: entries (logging, changing, copying), day complete, `diaryTotals`; `diary-csv.ts`: the diary CSV.
  `recipes.ts` and `combos.ts`, with `items.ts` (their foods with amounts) and `recipe-nutrients.ts` (a recipe's per-100 values); `alcohol.ts` fills in the alcohol of older copies at the start:
  recipes and combos write the diary and your foods through those modules' write functions, not with SQL of their
  own (recipes keep their columns and nutrients on `foods`). Each topic's routes are in its `.routes.ts`:
  `/api/your-foods`, the diary's (entries, copying, the day's status, suggestions, the diary CSV; `diary.routes.ts`
  registers the meals' and your foods' routes first), `/api/meals`, `/api/recipes` and `/api/combos` (with logging a
  combo). Its rules are `shared/diary/rules.ts`.
- `server/supplements/` — `supplements.ts`: adding, changing and removing supplements (archived instead once taken),
  which supplements are due on which dates, the Supplements list with its 28 days, the adherence of a range for the
  check-in. `intake.ts`: the days taken (Today's card, taking and clearing a day or a period, the history).
  `slots.ts`: the times of day and their reminder times, the times whose reminder has come (`dueSlotReminders`,
  `markSlotReminderSent`). `schedule.ts`: when a supplement is due by its schedule (pure). `adherence.ts`: the days
  taken among the days due, complete at the dose (pure). `creatine.ts`: the stores and the water they hold
  (`waterLog`). The routes (`/api/supplements`) are in `supplements.routes.ts`. The training
  days (for supplements taken on them) come in as a function, `trainingDates` of `training/sources.ts`, from `app.ts`,
  `energy/nutrition-history.ts` and `reminders/reminders.ts`: supplements sit below training and don't import it.
- `server/body/` — `weight.ts`: the weigh-ins (`putWeighIn`, `deleteWeighIn`) and the weight log (the weigh-ins of a
  range, current weight, 7-day averages, trend). `profile.ts`: the profile versions (`saveProfile` stores one).
  `waist.ts`: the waist and neck measurements and the Navy body fat. Their routes are in `body.routes.ts`
  (`/api/profile`, `/api/weights`, `/api/weight/:date`) and `waist.routes.ts` (`/api/waist`).
- `server/training/` — `plan.ts` (the weekly plan), `exercises.ts` (the exercises and the groups they train), `groups.ts` (the
  muscle groups), `log.ts` (the training log: sets done, set details, extras, skips, efforts, day notes), read back as the Training day
  (`day.ts`), the week's sets per muscle group, the history and an exercise's sessions (`week.ts`), what other
  features count, the sets for From training and the training days (`sources.ts`), and the CSV of the sets (`csv.ts`);
  `swaps.ts` (an exercise done instead of a planned one); `asks.ts` (what each day of a range asks for: its exercises in the day's order,
  each with the sets and reps still wanted of it, done, skipped, extra, optional and which one it stands in for), from which the day, the
  week, From training and the check-in lay out their answers;
  `records.ts` (personal records and milestones), `sessions.ts` (what was logged of exercises before a date: their sets and
  their sessions, those a holiday keeps apart and the usual ones), `stall.ts` (what else says whether one is in a stall), `review.ts` (a
  week in short, for the check-in), `setting.ts` (an exercise's setting over time and its level-ups), `bands.ts` (the
  bands you own), `gyms.ts` (the gyms you boulder in and their colours), `climbs.ts` (the boulders of a session),
  `skills.ts` (the skills a person follows, and what is read to say how far they are), `skill-step.ts` (`moveStep`:
  another step of a skill in the plan; `previewStep`: what that would do),
  `starter.ts` (adds the starter content as ordinary rows); their rules are `shared/training/rules.ts`, `bands.ts`,
  `climbs.ts` and `stall.ts` there. Each topic's routes are in its `.routes.ts`:
  `plan.routes.ts` (`/api/groups`, `/api/plans`, `/api/holidays`, `/api/plan`), `exercises.routes.ts`
  (`/api/exercises`), `log.routes.ts` (the Training day `/api/days/:date`, the week `/api/weeks/:date`,
  `/api/history/:date`, an exercise's sessions, `/api/climbs`,
  `/api/export.csv`),
  `records.routes.ts` (`/api/milestones`, `/api/records`), `setting.routes.ts` (a day's setting), `skills.routes.ts` (`/api/skills`),
  `bands.routes.ts` (`/api/bands`) and `gyms.routes.ts` (`/api/gyms`). The plans over time are `plan.ts`'s,
  on the em they are given, and the routes keep the parsing: `addPlan` (after the last plan, as a copy of its
  entries), `changePlan` (a start date between its neighbours, a note) and `deletePlan` (the last plan, never the only
  one), each in one transaction; the holidays (`holidaysOf`, each with the exercises it keeps apart, `addHoliday` as a
  copy of the usual plan of its first day, `changeHoliday`, `deleteHoliday` while it has not ended, `keepApart`), each
  in one transaction; the plan of a date
  (`planIdIn`, a pure function of the calendar, the usual plans and the holidays (`holidayOn`, shared), which
  `calendarOf` reads once for a range of dates; `planIdOn`; `usualPlanIdOn` for the starter template); whether a session
  is kept apart (`keptApart`, pure, of the calendar's holidays), which `day.ts`'s Last time follows; a plan's entries,
  of the plan given or of the plan of a date (`entriesOf`, `addEntry` at the end of its day, `changeEntry`, to the end
  of another weekday, each with whether its plan keeps its exercise apart, `deleteEntry`), a day's order
  (`orderDay`), and an archived
  exercise taken out of the plan of a date, the later ones and the holidays not ended (`takeOutOfPlansFrom`, in the
  exercise's update; `dropArchived`, when a change of the plans' dates may bring one back); `hasPlan`, which the routes ask first where an unknown plan answers before what was sent. What
  a change refuses it answers as an outcome (`Refused`), nothing written, which the routes turn into a status;
  `exercises.ts` does the same (`addExercise`, `copyExercise`, `changeExercise` with its level-ups and the plans an
  archived one leaves, `deleteExercise`, each in one transaction), and so does `starter.ts` (`addStarter`).
- `server/activities/` — `activities.ts`: Compendium data, search, manual activities (`insertActivity`,
  `deleteActivity`), From training (`shared/activities/from-training.ts`) and minutes overrides; their routes in
  `activities.routes.ts` (`/api/activities/search`, `/api/days/:date/activities`,
  `/api/days/:date/training-minutes/:code`, `/api/training-activities`). `curated.ts`: the Compendium codes shown
  first and offered for exercises. `convert-compendium.ts` rebuilds the JSON (`compendium-2024.json`) from the PDF.
- `server/energy/` — `day-energy.ts`: the day energy, the one place that puts a date's numbers together from the
  profile version, the weight log, the activities and the diary (`energyDays`, `energyDay`), worked out by
  `shared/day-energy.ts`. `goal.ts`: the goal weight forecast (pure, used by the day energy). `rounding.ts`: the
  decimals answered. `energy.routes.ts`: `GET /api/energy/:date`, everything the Today screen shows (a day energy and
  its week). `adaptive.ts`: the adaptive estimate over the last 28 days and accepting it (`saveProfile` in
  `body/profile.ts` stores a version).
  `nutrition-history.ts`: the history range, diet phases and the weekly check-in. Their routes are in
  `adaptive.routes.ts` (`/api/adaptive-tdee/:date`) and `nutrition-history.routes.ts` (`/api/nutrition-history`,
  `/api/check-in/:date`).
- `server/reminders/` — `reminders.ts`: the settings and the minute check. `ntfy.ts`: the servers allowed and
  sending a message. The routes are in `reminders.routes.ts`.
- `server/import-ont/` — `ont.ts` (reading ONT's export, JSON and CSV), `import.ts` (what an import does, worked out
  once: the dry run counts it, the import carries it out; activity matching, conflicts, `imported_items`; the entries,
  foods, weigh-ins, activities and day complete go in through the diary, your foods, `body/weight.ts` and
  `activities.ts`, as the app's own routes write them, and what is there already is read through them too),
  `import.routes.ts` (its route), `entities.ts` (the `imported_items` table), `fixture-zip.ts` and `fixtures/` (a
  made-up export in ONT's format).
- `server/setup/` — the first run (see First run): `setup.ts` (`setup_done` and `uses`, the instance's step of the
  setup, and the one-time `setup_done` for a database that was in use before); its routes `GET/PUT /api/setup`
  and `POST /api/setup/starter` (the starter content, added by `training/starter.ts`) in `setup.routes.ts`.
- `server/export/` — `export.ts`: what `/api/export.json` holds; its route in `export.routes.ts`.
- `scripts/` — tools run by Node directly (type-checked with `scripts/tsconfig.json`, the server's settings):
  `check-licenses.ts` (`npm run licenses:check`, see Develop), `migrations.ts` (`npm run migrations`), `icons.ts`
  (PWA in [Client code](code-client.md)), `test-lock.ts` (test runs take turns), `processes.ts` (what it and two others
  below ask of a process by its pid), `red-check.ts` (`npm run red-check`, see Develop) with its vitest
  reporter `red-check-reporter.ts`, `is-test-code.ts` (which files are test code, for it and the architecture check),
  `orm-spike-measure.ts` (start-up time, memory and request times of checkouts side by side), `screenshots.ts` (`npm run
  screenshots`, see Develop), `dev-instance.ts` and `shot.ts` (a throwaway instance and a look at it, see Develop;
  `instance-guard.ts` ends its server with it), `demo-data.ts` (the made-up data of `screenshots.ts` and
  `dev-instance.ts --seed`), `food-packs.ts` (the food packs, see Food data), `phone.ts` (the phone-sized Chromium they look through); and `architecture.test.ts`, the
  import structure above, and `spec-citations.test.ts`, the citations of the spec (`docs/reference.md`, its index,
  says how to cite it).
- `standalone/` — the app without a server, in the browser alone (see [Without a server](standalone.md)): `main.tsx` the
  page's entry, `transport.ts` and `unanswered.ts` its requests to the worker, `tabs.ts` which tab has the worker,
  `calls.ts` what page and worker say to each other;
  `worker.ts` and `serve.ts` the worker, `app.ts` the features' routes in it, `router.ts` and `body.ts` in place of
  Express, `turns.ts` and `node-globals.ts` in place of Node's, `transaction.ts` a change and its key at once, `open.ts`,
  `wasm-sqlite.ts` and `database.ts` the database; `foods/` the reference foods from their packs (`packs.ts` which are here
  and the work, `fill-worker.ts` and `fill.ts` the work itself, `sqlite.ts` their databases, `store.ts` the downloads,
  `routes.ts`, `browser.ts` and `site.ts` what they need of the browser and the site, `vite-plugin.ts` the packs beside the
  build); `backup.ts` the backup file and the restore, `page-backups.ts` and `forget-before.ts` the page's side of them;
  `Cover.tsx` what is shown while its data can't be had, `WayOut.tsx` and `rescue.ts` the copy and the restore then;
  `vite.config.ts` its build, `static-host.ts` what a web server would add to it.
- `e2e/` — the end-to-end tests (Playwright, see Develop; type-checked with `e2e/tsconfig.json`, the server's settings
  and the browser's types): a `*.spec.ts` per journey, `app.ts` what they share, `server.ts` the server they run
  against.
- Units: `shared/units.ts` (conversions, unit labels, the load step, number + unit formatting in the locale now:
  `formatNumber`, `inputNumber`, `parseNumber`, `formatKcal`, `formatCount`), the setting app-wide in
  `client/common/units.ts`.
- Language & format (see Screens): `shared/locale.ts` (the setting's values, the locale from `navigator.languages`
  or `Accept-Language`, `currentLocale()`: the request's on the server, the app's on the client),
  `server/settings/request-locale.ts` (each request runs in its locale, an AsyncLocalStorage; `withLocale`,
  `storedLocale`), `shared/i18n/` (the server's words: `en.ts` the source of truth, `de.ts` the same shape, `t()`),
  `shared/training/starter/localized.ts` + `de.ts` (starter content in the language now). Client: `client/i18n/`
  ([Client code](code-client.md)), `client/app/app-settings.ts` (the setting once per start) and `client/common/dates.ts` (dates and times).
  No i18n library: plain objects and small functions for plurals were enough, and the types check completeness.
  **Adding a language**: add its locale to `languageSettings`/`locales` in `shared/locale.ts` (and to
  `localeFromLanguages`, `languageOf` and `Language`), copy `client/i18n/en/` to `client/i18n/<xx>/` (each file
  typed `Messages['<namespace>']` as in `de/`), add it to `loaders` in `client/i18n/index.ts` and to `localeNames`,
  copy `shared/i18n/en.ts` to `<xx>.ts` (typed `ServerMessages`) and add it to `serverMessages`, translate the
  starter content (`shared/training/starter/de.ts` as the model) and the how-to texts (`shared/training/library/`, a
  loader in `client/training/exercises/how-to.ts`) and the muscles' names (`client/training/figure/muscle-names.ts`), then run `npm run typecheck`: every missing text is an error.
- **Adding a theme**: copy `client/themes/rye-field.theme.ts` to `client/themes/<id>.theme.ts`, set `id` to `<id>`
  and a `name`, change the colours, then run `npm run typecheck` (a missing colour is an error) and `npm test` (the
  contrast checks). It shows in More → Settings without any other change.
- Tests:
  - `shared/**/*.test.ts`: the pure rules (the energy math, the day energy, sets, diary entries, From training).
  - `server/<feature>/*.test.ts` and `server/platform/*.test.ts`: a module or its routes (the API through
    `supertest`); `server/*.test.ts`: what crosses the features (the app put together, people kept apart, admins,
    what a request may send, the jobs outside requests, the command line, the server in German).
    `server/testing/`: the helpers they share, with tests of their own.
  - `client/**/*.test.tsx`: pages, against the real API with an in-memory database (`client/testing/test-api.ts`;
    live OFF is offline there unless a test passes a fake `fetch`, and `client/testing/test-foods.ts` builds a
    `foods.db` from the fixtures; the scanner tests fake the camera and `BarcodeDetector`). The client tests run in
    en-GB (`client/testing/test-setup.ts`), so they find the English texts.
  - Offline: `client/offline/*.test.ts` (queue with fake-indexeddb, writes over loaded data, offline search),
    `client/offline/Offline.test.tsx` (pages with the network switched off), `client/sw.test.ts` (the worker against
    a fake Cache API), `server/platform/idempotency.test.ts`.
  - `scripts/*.test.ts`: the tools and the structure (`scripts/check-licenses.test.ts`: SPDX expressions, the
    lockfile check, the current `package-lock.json`).
  - `e2e/*.spec.ts`: the happy paths end to end, in a browser against the built app (Playwright; see Develop).
  - By topic: `server/platform/version.test.ts` (the version from `APP_VERSION` or `package.json`),
    `client/settings/AboutPage.test.tsx` (the version online and offline). Food data: `server/food-data/foods.test.ts`
    (food import and endpoints, live OFF faked), `usda.test.ts` (USDA), `server/food-data/import-runner.test.ts` and
    `import-schedule.test.ts` (the import in the app, a fake child and fake timers; one test forks the real child on
    the fixtures), `client/food-data/FoodImport.test.tsx`. Diary: `server/diary/diary.test.ts`,
    `server/diary/recipes.test.ts` (recipes, combos). Reminders: `server/reminders/reminders.test.ts` (fake time
    and fetch). Waist: `server/body/waist.test.ts`. First run:
    `server/setup/setup.test.ts` (setup_done for new and existing databases, starter content),
    `server/training/starter.test.ts` (every activity code is in the Compendium, every template entry is a library
    exercise, every id ever released is still there, every group and movement pattern has its exercises),
    `client/setup/WelcomePage.test.tsx` and `client/setup/empty-states.test.tsx`. Units:
    `server/settings/units.test.ts` (conversions, round trips, the step, the setting and the server's messages) and
    `client/common/units.test.tsx` (Settings, the setup, weigh-in, sets, profile and an amount in oz with imperial).
    Language & format: `server/settings/locale.test.ts` (locale from the browser and `Accept-Language`, numbers
    written and read per locale, messages per request) and `client/i18n/*.test.tsx` (dates and times per locale,
    Settings switching live, the setup's language step, German renders of the pages).
