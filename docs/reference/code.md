# Code

One bullet per folder: `shared/`, the server's, the client's, `scripts/`, `mcp/`, `standalone/`; then what runs through several of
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
  - `training/skills/`: the skills one can follow (see How it counts). `skills.ts`, their steps, targets and needs, plain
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
  `entities.ts` files and `platform/` define tables (`defineEntity`). Two lasting exceptions take `express` elsewhere:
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
  import's, in a file), `pack.ts` (food packs), `download.ts` (a source from a path or URL), `database.ts` (search), `store.ts` (opening/reopening foods.db), `live.ts` (the live OFF API),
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
- `server/training/` — `plan.ts` (the weekly plan), `exercises.ts` (the exercises and the groups they train), `log.ts`
  (the training log: sets done, set details, extras, skips, efforts, day notes), read back as the Training day
  (`day.ts`), the week's sets per muscle group, the history and an exercise's sessions (`week.ts`), what other
  features count, the sets for From training and the training days (`sources.ts`), and the CSV of the sets (`csv.ts`);
  `swaps.ts` (an exercise done instead of a planned one); `asks.ts` (what each day of a range asks for: its exercises in the day's order,
  each with the sets and reps still wanted of it, done, skipped, extra, optional and which one it stands in for), from which the day, the
  week, From training and the check-in lay out their answers;
  `records.ts` (personal records), `stall.ts` (an exercise's sessions, for whether it is in a stall), `review.ts` (a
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
- `client/` — the React app (Vite, Tailwind CSS v4, shadcn/ui). At its top, what Vite and the build plugins point
  at: `main.tsx`, `index.html`, `styles.css`, `globals.d.ts`, `sw.js` and `public/`. The first load is the start
  page's code only (Today, More, the header and its switcher, English): `app/pages.ts` makes every other page
  (Training, History, the pages behind More, the setup, the pages outside the app) a chunk of its own with
  `React.lazy`, loaded when first opened inside a `<Suspense fallback={null}>` (nothing meanwhile, as while a page's
  data loads); `app/pages.test.ts` checks that starting the app loads none of them. The folders are by feature, as on
  the server but in no order (a screen shows several features' cards), and with no `index.ts` barrels: a barrel
  imported by Today could pull a lazy page's code into the first chunk. The client imports server
  code only from `shared/` (its tests aside), and no module imports itself back through a chain of imports
  (`scripts/architecture.test.ts` checks both).
- `client/app/` — the frame: `Root.tsx` (the app or a page outside it; see Accounts and sign-in, "The app"), `App`
  (the bottom bar), `router.ts` (the open page in the URL, see Screens), `today.ts` (which day is today, see Screens),
  `pages.ts` (the lazy pages), `MorePage`, `SyncStatus` (the bar under the header), `LostChanges` (without a server), `keyboard.ts` (the phone's
  on-screen keyboard), `app-settings.ts` (loads the units, the language, the theme, the rest timer's and the waist's setting once
  per start).
- `client/common/` — what several features use: `api.ts` (puts the `offline/` modules together),
  `saved-copies.ts` keeps the phone's saved answers up with the changes sent (see Offline),
  `page-data.ts` (`usePageData`) loads what a page or card shows from one url (Today's numbers, meals and waist, the
  Training day and week, History, most of More with the account cards and Users, a food import's progress, asked again
  while it runs; a form takes only its first answer, or keeps what is typed over the latest (Profile & targets), not to
  undo what is typed): again after a change sent with its `save` (a refused one becomes the error line, a read the server
  refused says why where a page shows it) and once offline changes have synced;
  an answer shown is always read after the changes its `save` sent are on the server or queued. A
  queueable change given to `save` as itself (`offline/writes.ts`) shows at once, as the overlay shows it; one only shown
  (`show`: reps being typed) is laid over the answer to a read already on its way. Only the
  latest answer is shown, so a slower answer for a day already left (quick taps on the arrows) never replaces the day
  shown. `Together.tsx` hides parts of a page that load on their own until none waits any more (`usePageData` says so by
  itself, the backup reminder with `useWaits`), then shows them at once: Today.
  `base.ts` (the folder of the address the app is served from), `own-names.ts` (the app's name in front of what that build keeps in the browser), `standalone.ts` (whether it is the app without a server, see Without
  a server), `dates.ts` (every date and time shown, through Intl in the locale shown), `units.ts` (the unit system app-wide),
  `person.ts` (the active person, each person's localStorage keys; `keptOfPerson`, where a
  module that keeps something of them in memory registers how to forget it when someone else is shown), `theme.ts` (see
  `client/themes/`), `user-agent.ts` (a device's name, for More → Account), `install.ts` (the browser's offer to install the app), `use-busy.ts` (one submit at a time, or one
  per thing), `opened.ts` (the sheet or form that is open, closed only by the answer to its own save),
  `use-debounced.ts` (a value once typing pauses), `unsaved.ts` (what is typed over a saved row, once a part of it is
  saved), `in-turn.ts` (requests sent one after another, for changes that build on each other; and a page's
  changes of its rows, none of one deleted meanwhile), `on-closing.ts` (the
  page closed or put in the background: the last moment to send what is typed), `use-draft.ts` (the fields of a row
  that are typed first and saved when left: what is typed stays over what is read, a field nobody typed in shows what is
  saved, and only a changed text is sent, also when the page is left or closed), `focus.ts` (where the focus goes when a
  change takes away what has it: a form that closes, a row that goes from its list), `NotLoaded` (a page or card never
  loaded on this phone, offline), `ArchivedToggle` (Active / Archived on More → Foods), `ErrorLine` (what went wrong,
  under a form), `Hint` (a calm note, not an error), `ConfirmDialog` (asks before a button deletes something),
  `LineChart`.
- `client/testing/` — the client tests' helpers: `test-api.ts` (the real API with an in-memory database),
  `test-foods.ts`, `test-skills.ts`, `test-setup.ts`, `test-requests.ts`, `test-caches.ts` (see Tests).
- `client/today/` — `TodayOverview`, the Today screen (+ `WeightCard`, `ActivitiesCard` and the other features' cards).
- `client/training/` — `TrainingPage` (the Training screen: Up next card, Later today and Done lines, finish the day,
  week totals), its parts in `day/` (`EntryCard.tsx` the exercise card: its sets in `SetTiles.tsx`, the next step in
  `NextStepHint.tsx`, its fields in `set-inputs.tsx` and its bands in `BandPicker.tsx`, the set they make in `use-next-set.ts`;
  `rows.tsx` the lines, `AddExtraForm.tsx`, `RestBar.tsx` the rest timer's bar, `FinishCard.tsx`
  with `DayNote.tsx`, `WeekTotals.tsx`). `use-day-changes.ts` has the day and sends its changes one after another (a
  queue), so quick taps arrive in order; a failed save shows an error and reloads the day. `use-your-exercises.ts` changes
  an exercise itself from this screen. `sets.ts` shows and parses sets (labels, fields, the suggested next set) and holds the weekly zone;
  `set-fields.ts` which fields a set of an exercise has, their text and the values of what is typed;
  `progression.ts` the next-step hint and the % of body weight; `timer.ts` + `HangTimer.tsx` the hang timer,
  `timer-hooks.ts` the timers' beeps and the screen kept on; `rest.ts` the rest timer's rules, `rest-changes.ts` what a
  change of the day does to the rest under way, `rest-state.ts` that rest and the timer's setting;
  `EmptyDay.tsx` Training on a day with nothing on it (no plan yet, or a rest day and the next planned one, of the
  day's holiday on one);
  `SettingInputs` (an exercise's setting), `RecordsCard` (records and milestones, in History), `ClimbHistory` (the bouldering pyramid, in History), `WeekReview` (last week's
  training in the check-in), `bands.ts` (a band's
  swatch colours, its range and a set's bands as shown), `gyms.ts` (how a gym's colours look, the gym a session starts with, its boulders in short), `Swatch` (a gym's or, as `BandSwatch`, a
  band's colour as a dot), `EquipmentChips` (equipment to tick), `SwapSheet` (what to do instead of an exercise), `types.ts` (the API's shapes).
  - `plan/`: `PlanPage` (More → Plan: the week and which plan is shown; + `PlansCard` the plans' card, `StarterCard` the
    way out of an empty plan, `HolidayCards` the holidays' cards, `use-keep-apart.ts` what a holiday keeps apart,
    `HolidayEquipment` what there is there and what to swap, `PlanEntryFields`, `DateInput` a date saved once it is
    finished, `VolumeCard`),
    `plan-dates.ts` (the usual plan of a date and how plans' and holidays' dates are
    written, for Training too), `plan-volume.ts` (Plan's weekly volume).
  - `skills/`: `SkillsPage` (More → Skills: the list as a tree, or one skill), `SkillRow` (a skill as a line), `SkillPage` (one: following it, its way),
    `SkillPath` (the way with a stop per step), `SkillNext` (the skills that build on it), `StepSheet` (going to another step: the choice and what the plan gets, as `GET /api/skills/:id/step` answers it), `SkillLine` (the sessions so far as a line and a table), `open-skill.ts` (the
    way to a skill's page, and back to where one was on the page before), `skill-text.ts` (how a skill, a target and its amounts are written).
  - `exercises/`: `ExercisesPage` (its tabs), `ExercisesTab` (your exercises, the muscle groups, the archive),
    `ExerciseCard` (one exercise: its line and, opened, its settings; its small fields in `exercise-fields.tsx`, what a set logs in `per-set.ts`, its muscle
    groups in `GroupChips`; `muscles.ts` what a tap on one does and the library's for a linked exercise),
    `LibraryLinks` (the link to the library, and those that could be linked), `ExerciseActivityFields` (each exercise's activity, for From
    training), `ExerciseEquipment` (what an exercise needs), `KitCard` (the equipment you have), `BandsCard` (the bands
    you own), `GymsCard` (the gyms you boulder in and their colours), `ExerciseInfo`
    (how a library exercise is done, its muscles, equipment and variations; its texts through `how-to.ts`),
    `library.ts` (the library's names in the language shown, and which of yours a library exercise is), `yours.ts` (the request that
    changes an exercise; making a library exercise one of yours: added, or restored from the archive).
  - `figure/`: the anatomical figure that does each library exercise (figure.md): `Figure` what the page shows, `stage.ts`
    playing it on a canvas, `render.ts` the drawing (WebGL 2), `player.ts` its timing, `poses.worker.ts` the worker that
    works the poses out; only that one loads `moves.ts` + `moves/` (every exercise's movement), `pace.ts` (how a movement
    is spread over its time), `skeleton.ts`, `muscles.ts`, `mesh.ts` (the body's surface), `gear.ts` and `stance.ts`
    (`scripts/architecture.test.ts` checks it).
    `check.ts` finds what couldn't be done for real; `muscle-names.ts` the muscles' names per language.
- `client/diary/` — `DiaryMeals` (meals on Today; `meal-at.ts`: the meal of the hour) with `EditEntrySheet` and `SaveComboSheet`, `AddFoodSheet` (the add
  sheet; its `toolbar` holds the Scan button), `QuickAddForm`, `FoodSearch` (its lists in `FoodLists`), `UsualCard`,
  `AmountStep` (amount, portion, meal, preview), `ComboStep` (logging a combo), `FoodForm` (own food / correction),
  `FoodsPage` (tabs) with `RecipesPanel` and `CombosPanel`, `ItemRows` (foods with amounts in recipes and combos, and
  the picker), `MealNamesCard`, `diary-types.ts` (the API's shapes).
  - `barcode/`: `BarcodeScanner` (camera view, Scan buttons), `barcode.ts` (detector, twice-in-a-row, what to do with
    a lookup), `zxing-detector.ts` (the lazily loaded fallback).
- `client/food-data/` — `FoodDatabaseCard` (More → Data → Food database), `FoodImport` (the import run by the server),
  `FoodCountrySelect` (the country picker), `FoodPacks` (the same card in the app without a server, and the setup's step),
  `food-data-text.ts` (what the app says about the food data, also in the food search and the setup).
- `client/body/` — `ProfilePage` (`form-fields.tsx`: the parts of its form, also for the setup's About you;
  `profile-form.ts`: what the form shows and saves of the settings; `profile-draft.ts`: what is typed there and not
  saved, kept while the app is open), `WeightCard`, `WeightHistory`, `WaistEntry`,
  `WaistHistory`, `waist-setting.ts` (how often the waist is asked for), `body-types.ts` (the API's waist shapes, also read by `offline/writes.ts`).
- `client/energy/` — `NutritionHistory` (+ `NutritionCharts`: kcal per day, adaptive TDEE per week),
  `AdaptiveTdeeCard` (profile page; its `AdaptiveSuggestion` is also in the check-in), `CheckInCard` (`MondayCheckIn`
  on Today); API shapes and texts in `history-types.ts`, the body & energy API's shapes in
  `nutrition-types.ts`.
- `client/activities/` — `ActivitiesCard`.
- `client/supplements/` — `SupplementsPage` (More → Supplements; its cards and forms next to it), `SupplementsCard`
  (the card on Today) with `SupplementRow`, `supplement-hints.ts` (the timing hints), `supplement-types.ts`.
- `client/reminders/` — `RemindersCard`.
- `client/history/` — `HistoryPage`, with `TrainingWeeks` (sets per muscle group and training days, two tables) and
  `ExerciseProgress` (an exercise's sessions; which measure its chart shows is in `session-chart.ts`).
- `client/data/` — `DataPage`, `download.ts` (its downloads without a server), `OntImportCard` (More → Data); without a
  server `DeviceCard` (where the data is) and the backup file (see Without a server): `backup.ts` (who makes it, set by
  the app's entry), `BackupCard`, `RestoreCard`, `BackupReminder` (on Today), `hand-over.ts` (the share sheet or a
  download).
- `client/settings/` — `SettingsPage` (More → Settings, a card per section: Language & format, Units, Theme, Rest
  timer, and the diary's `MealNamesCard` and the reminders' `RemindersCard`),
  `AboutPage` (version, licence, source link, data credits; the source URL comes from `package.json` through Vite's
  `define`, `client/globals.d.ts`; the version from `GET /api/health`, which the service worker never keeps, so
  offline it shows the last version seen, kept in `localStorage` as `appVersion`, or none).
- `client/accounts/` — signing in (see Accounts and sign-in, "The app"): `account.ts` (who is signed in, signing in
  and out, passkeys, switching), `Switcher.tsx` (the header's switcher, the PIN prompt, the chooser),
  `AccountPage.tsx` (More → Account; its cards next to it), `SignOutButton.tsx` (More's and the switcher's),
  `UsersPage.tsx` (More → Users).
  - `signin/`: `SignInPage`, `SetupPage`, `LinkPage`, `InvitePage`, `ResetPage`, `Frame` with their shared pieces,
    `link-page.tsx` (what the pages opened by a link share: asking what it is for, sending, a link that doesn't work),
    `Passkey.tsx` (a passkey's outcome, the note where they work), `webauthn.ts` (the browser's passkeys, a seam the
    tests replace), `SignInAgain.tsx`, `oidc-result.ts`.
- `client/offline/` — offline: `http.ts` (the transport, fetch unless another is set, and errors), `queue.ts` (write queue, temporary ids, sync), `writes.ts`
  (the queueable changes: a builder each, `writes.sets(…)`, with its url's pattern, its label and what it shows over
  loaded data until sent; the answers they show in, one table), `diary-overlay.ts` (the sums that follow from them in
  the day's diary and its energy), `training-overlay.ts` (what one of the training does to the exercises of its day, once for the
  Training day, the week and the energy), `optimistic.ts` (an entry/activity before the server has it), `local-data.ts` (saved foods, combos, suggestions; offline search with
  the server's `findFoods`/`findCombos`, barcodes), `idb.ts` (IndexedDB, a database per person), `person-data.ts`
  (switching between people, the move from before sign-in, deleting a person's), `status.ts` (online, waiting,
  failed, update), `updates.ts` (service worker, new versions). `client/common/api.ts` puts them together.
- `client/setup/` — first run: `WelcomePage` (the setup at `/welcome`; most steps in `steps/`, one file each, their
  card and tick boxes in `step-parts.tsx`), `setup-check.ts` (whether App opens it), `StarterPlans` (the starter plan
  cards, on an empty Plan and in the setup), `LibrarySheet` (Add from library), `setup-types.ts`.
- `client/i18n/` — the texts: `index.ts` (the setting kept like the units, `useT()` in components, `getT()` elsewhere,
  `useLocale`; only the language shown is loaded: English is in the first chunk, German a chunk of its own loaded
  when first shown, and `client/main.tsx` renders once `languageReady()`), `en/` (the texts by page or feature, put
  together in `en/index.ts`, which lists which files each serves; `en/us.ts` en-US's words over them, its own object
  so a switch from en-GB renders again) and `de/` (typed as `Messages`, so `tsc` fails when
  a German text is missing; the glossary of German terms is at the top of `de/index.ts`).
- `client/themes/` — the colour themes, one file each, `<id>.theme.ts` (`pumpernickel.theme.ts`, the default;
  `rye-field.theme.ts`): `export default defineTheme({ id, name, light, dark })`, where `light` and `dark` give every
  colour of `themeColorNames` (`define.ts`): shadcn's surfaces and texts, primary (buttons, links, selected states,
  macro bars), ring (focus outline), destructive, success (a green for every done, complete or saved state, with
  `success-foreground` on it; `bg-success`, `text-success`), and the `zone-*` ramp of the History grid and kcal bars
  with an ink per fill. `index.ts` finds the files (`import.meta.glob`), lists them (default first, then by name) and
  writes a theme as CSS (`:root` light, `.dark` dark); `client/common/theme.ts` keeps the chosen id (localStorage,
  like the units), puts the theme's CSS in a `<style id="theme-colors">` before the first render, sets the
  `theme-color` meta tags to its backgrounds and toggles `.dark` as the phone is. `themes.test.ts` checks every
  theme: id = file name, every colour in both modes, each text on its background at least 4.5:1 (foreground, card,
  popover, primary, secondary, muted, accent, success, primary, destructive and success as text, the zone inks on
  their fills), and the ramp one-way (OKLab lightness steps of at least 0.06, light → dark in light mode, dark →
  light in dark mode) with each fill at least 2:1 against the card (the dataviz palette validator's ordinal checks).
- `client/components/ui/` — shadcn/ui components (style radix-nova, see `components.json`; their helper in
  `client/lib/`), copied into the project by `npx shadcn@latest add <name>`. They are ours to change:
  `progress.tsx` passes `value` on for screen readers. `client/styles.css` maps shadcn's colour variables to
  Tailwind's classes; the colours themselves come from the chosen theme (`client/themes/`, above); dark mode follows
  the phone.
- PWA: `client/public/manifest.webmanifest` and `client/public/icons/` (the Pumpernickel mark: an isometric dumbbell
  whose plates are pumpernickel slices with seeds on the cut faces, on kraft-paper brown `#C9A77C`; plates `#6B4528`
  / `#2E1C10` / `#4A2E1A`, bar cream `#F6EBD6`; all of it is drawn by `scripts/icons.ts` (`node scripts/icons.ts`
  writes both SVGs and, with Inkscape installed, the PNGs: 192 and 512 from `icon.svg`, maskable 512 from
  `icon-maskable.svg`, `apple-touch-icon.png` (180) from the tile without its rounded corners, as iOS rounds them
  itself), so change the colours there, not in the SVGs; the welcome screen and More → About show `icon.svg` too;
  the manifest's theme and background colour are the default theme's near-black dark background `#17110d`, so the
  Android gesture bar and the splash screen match the bottom bar; the `theme-color` meta tags in `index.html` start
  as the default theme's backgrounds and `client/common/theme.ts` sets them to the chosen theme's). Service worker:
  `client/sw.js`, written to `dist/sw.js` by `sw-plugin.ts` (Vite plugin) and registered by
  `client/offline/updates.ts` (built app only). `licenses-plugin.ts` (Vite plugin) writes
  `dist/third-party-licenses.txt`: the licence of each npm package with code in the bundle, plus zxing-cpp's
  (`licenses/zxing-cpp.txt`); the service worker caches it on first open only.
- `scripts/` — tools run by Node directly (type-checked with `scripts/tsconfig.json`, the server's settings):
  `check-licenses.ts` (`npm run licenses:check`, see Develop), `migrations.ts` (`npm run migrations`), `icons.ts`
  (above), `test-lock.ts` (test runs take turns), `red-check.ts` (`npm run red-check`, see Develop) with its vitest
  reporter `red-check-reporter.ts`, `is-test-code.ts` (which files are test code, for it and the architecture check),
  `orm-spike-measure.ts` (start-up time, memory and request times of checkouts side by side), `screenshots.ts` (`npm run
  screenshots`, see Develop), `dev-instance.ts` and `shot.ts` (a throwaway instance and a look at it, see Develop;
  `instance-guard.ts` ends its server with it), `demo-data.ts` (the made-up data of `screenshots.ts` and
  `dev-instance.ts --seed`), `food-packs.ts` (the food packs, see Food data), `phone.ts` (the phone-sized Chromium they look through); and `architecture.test.ts`, the
  import structure above, and `spec-citations.test.ts`, the citations of the spec (`docs/reference.md`, its index,
  says how to cite it).
- `mcp/` — the MCP adapter: a local MCP server for Claude Code (README.md, "Use it with Claude"), run by Node from a
  checkout (`node mcp/server.ts`; type-checked with `mcp/tsconfig.json`, the server's settings; not in the image). It
  reaches one person's data through the API only, as any program with an API token does (see Accounts and sign-in,
  "API tokens"), so each rule stays where the routes check it; it imports only `mcp/`, `shared/` and packages
  (`@modelcontextprotocol/sdk`, `zod`; `scripts/architecture.test.ts` checks it). `server.ts` the start (stdio; what
  stops it goes to stderr, exit 1), `adapter.ts` the configuration and the tools a token gets, `api.ts` the requests
  (JSON, `Authorization: Bearer`, `X-Pumpernickel: 1` on a change; an answer that isn't 2xx throws with its status and
  the server's `{ error }`; a redirect is not followed, as fetch would make a POST a GET without its body and leave the
  token out on another origin: it throws, naming where to and that `PUMPERNICKEL_URL` should be that address; one not
  answered within 30 s throws, saying so), `tools.ts` the list of the tools, from `food-tools.ts` (foods, recipes, the
  diary), `training-tools.ts` (training, plans, holidays), `setup-tools.ts` (what training is set up with, below) and
  `skill-tools.ts` (the skills, below), and `tool.ts` what a tool is made of. From the environment: `PUMPERNICKEL_URL` (needed:
  http or https) and `PUMPERNICKEL_TOKEN` (optional: without it, a server with `AUTH=none`). With a token the start
  asks `GET /api/me/token`: a `read` token gets only the reading tools; 401 (wrong, revoked or expired), 404 (a server
  that takes no tokens) or no answer stops the start with what to do; the token is never shown. Without one it asks
  `GET /api/me`: 401 (a server that wants a token) stops the start, saying to make one with `api-token`; no answer
  stops it too. The tools, each one route of the token's list (`tokenRoutes`): `whoami` (`GET /api/me`),
  `search_foods`, `get_food`, `list_recipes`, `get_recipe`, `get_day` (reading); `create_food`, `update_food` (only
  the fields given; of the nutrients only those given: it reads the food first, as the route takes them whole),
  `archive_food` (`DELETE /api/your-foods/:id`: archived, or deleted if never used), `create_recipe`, `update_recipe`,
  `log_food`, `update_entry`, `delete_entry`. Training: `get_training_day` (`GET /api/days/:date`), `list_exercises`,
  `list_muscle_groups`, `list_bands`, `list_gyms`, `get_sessions` (an exercise's), `get_records`, `get_week` (`GET
  /api/weeks/:date`), `list_plans`, `get_plan` (by its id, a holiday's too), `list_holidays` (reading);
  `create_exercise` (`POST /api/exercises`, `groupIds` left out: none, `equipment` left out: not said) and
  `copy_exercise` (`POST
  /api/exercises/:id/copy`); `log_sets` (the sets done, `PUT /api/days/:date/exercises/:exerciseId`, then each set
  given, `PUT …/sets/:setNumber`, whole: a field left out is none; then the day read back, answering the exercise's
  entry), `log_climbs` (the boulders of a session, each colour given whole, `PUT …/climbs/:colourId`: a count left out is 0;
  answers the same entry), `skip_exercise`, `unskip_exercise`, `set_effort` (`rpe` null: `DELETE`; without `exerciseId` the day's
  effort of the rest, `0`; an exercise without `ownEffort` is refused, nothing sent), `set_day_note`, `remove_extra` (`DELETE /api/days/:date/exercises/:exerciseId`),
  `swap_exercise` and `undo_swap` (`PUT` and `DELETE …/exercises/:exerciseId/instead/:insteadId`; the first answers the entry of the one swapped in),
  `add_plan_entry`, `update_plan_entry` and `delete_plan_entry` (each names its plan, `planId`, needed: the usual one
  and a holiday's are told apart; the change and the delete read the plan first and refuse an entry not in it, nothing
  sent; the change sends the whole entry with only the fields given changed), `order_plan_day`, `create_holiday`,
  `update_holiday` (only the fields given: it reads the holidays first; an unknown one refused, nothing sent; no tool
  swaps: `update_plan_entry` takes another `exerciseId`, and what you usually have is a setting, which no token reads),
  `delete_holiday` and `keep_apart` (`apart` true: `PUT /api/holidays/:id/apart/:exerciseId`, false: `DELETE`). A
  change that answers nothing (204) answers what it did (`{ skipped: true }`, `{ rpe }`, `{ deleted: true }`, …).
  Their input schemas (zod) are those of the routes (names, types, a real date (`isDate`), the meal keys, no unknown
  field), and refuse what a route would take as something other than asked: `foodId` with `refId` (the route takes
  `refId`), `amount` with `portionName` (the diary takes the portion, a recipe the amount), `portionCount` without
  `portionName` (ignored: `update_entry` with only it would change nothing), a colour given twice to
  `log_climbs`, a set of `log_sets` that isn't one of the sets done (`setNumber` 1 to `setsDone`, once each: the route drops a detail of a set not done); the values the
  server checks, and a refusal is a tool error with its message. Only `log_sets` and
  `log_climbs`, which send a request per set or colour, check each one's values first, with the shared rules
  (`setLimits`, `bandLimits`, `maxClimbs`: reps 0–9,999, kg −500–1,000, up to 3 bands, 0–99 boulders), so a value the server would refuse leaves nothing half written; one refused anyway (a band that isn't
  yours, the server unreachable) is a tool error saying how many sets are done now, which sets were noted and which
  not, and to correct that set and call it again with all the sets (repeating sets the same values, adding nothing); so
  with the colours of `log_climbs`.
  Retrying: every change but an adding one sets what it says (sets done, a set whole, a skip, an entry or holiday
  whole), so the same call again changes no more; the adding ones (`log_food`, `create_food`, `create_recipe`,
  `add_plan_entry`; `create_holiday` again is refused as overlapping, `create_exercise` and `copy_exercise` as a name
  taken) add again, and their descriptions say to look first after an error without an answer. Each description says
  the rules the model needs (per 100 g or ml, a recipe's nutrients from its ingredients and its "Portion", snapshots,
  archiving, dates in the server's time zone; kg always, also when the app shows lb, and as added to the body for
  `bodyweight` exercises; a holiday's plan on its dates and keeping apart; editing the plan of today or later, a
  holiday's while on holiday); annotations: `readOnlyHint` on the readers; `destructiveHint` on every
  change but the adding ones (`add_library_exercises` and `create_gym` too) and `skip_exercise`, as MCP means it (what
  takes something away or replaces it:
  `update_food` the portions and barcodes, `update_recipe` the ingredients, `update_entry` the amount; `log_sets` drops
  a set's details with a lower sets done and replaces those given, `log_climbs` a colour's row; a note, an effort, a plan entry, a day's order, a
  holiday's dates replaced; a food archived, a skip, an entry, a holiday, a switch taken away); `idempotentHint` on
  every change but the adding ones. Tests:
  `adapter.test.ts` (a fake `fetch`, through the SDK's client in memory: each tool's request, answers and refusals,
  the scopes, the start, a redirect, `log_sets` and `log_climbs` failing part way; `createApi` with a fake signal for the 30 s),
  `server.test.ts` (`node mcp/server.ts` over stdio against a `testApp` on a free port with a real token: a recipe
  made, read, logged and its ingredient archived; a holiday made with dips kept apart and changed in its week only,
  its dips logged (3 × 15 and 13 at body weight), "Last time" on holiday and back home; the start without
  `PUMPERNICKEL_URL`), and training set up (exercises of the library, one changed and linked, a gym, the equipment, a
  swap on holiday, the check-in), and a skill followed whose step is planned, reached and moved on from.
  Setting training up (`setup-tools.ts`): `list_library`, `get_library_exercise` (with its how-to and its easier and
  harder variation) and `suggest_swaps` (`swapsFor`, as Training's Swap: with the holiday's equipment on its dates, else
  the usual; `equipment` given comes before both) read the library in `shared/training/`, not a route, and ask the
  server for what is the person's: `GET /api/exercises`, `/api/settings` (the language of its names; automatic:
  English), and for a swap `/api/groups` and the day. `add_library_exercises` (`POST /api/setup/starter` with
  `exercises`; it answers yours, and those not added as one of that name is linked to nothing), `update_exercise`
  (`PUT /api/exercises/:id`: it reads the exercise first for what the route needs every time, and sends only the
  fields given besides; helping groups that are none of its groups, or all of them, are refused, as the route would put
  them right by itself), `link_exercise` (`PUT /api/exercises/:id/library`), `create_gym`, `update_gym` (it reads the gym first; a
  colour missing in `colours` is refused, nothing sent), `get_training_settings` and `update_training_settings`
  (`/api/settings`, of which they show and take only `equipment`, `restTimer` and `secondarySets`) and `get_check_in`
  (`GET /api/check-in/:date`).
  The skills (`skill-tools.ts`): `list_skills` (`GET /api/skills`), `get_skill` (`GET /api/skills/:id`, without the
  line the app draws), both with the skill's `group`, `buildsOn` and `opens` from `shared/`, `follow_skill` (`follow` false: `DELETE`) and `move_step` (`POST /api/skills/:id/step`, with
  `from` or `weekdays`, not both). The server names steps and needs by their library ids; the answers here add the names
  in the language of the settings, which is read first, and what a target counts (`measure`, `perSide`).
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
  (above), `client/app/app-settings.ts` (the setting once per start) and `client/common/dates.ts` (dates and times).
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
