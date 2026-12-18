# Restructure plan: feature folders with a light layering inside

Status: proposal, not the spec. `docs/reference.md` stays the spec; every step below updates its **Code** section in
the same commit as the move it describes.

## Goal

Organise the code by feature, so one change touches one folder. Inside each feature, keep three kinds of code apart:

- **rules**: pure functions;
- **store**: the tables and the reads and writes through the ORM;
- **routes**: HTTP.

Features depend on each other in one direction only, and a test checks that order.

Not goals:

- **No use-case classes, repository interfaces or DI container.** MikroORM's `EntityManager` is the repository, and
  the tests run against real SQLite in memory, so mockable interfaces would add seams that nothing needs (see
  CLAUDE.md, "the closest, cheapest seam").
- **No change in behaviour.** Every commit keeps the whole suite green without changing what a test asserts. If a test
  has to change more than its import paths, the step is not a move: stop and look.
- **No renames for taste.** A file or folder is renamed only where the current name misleads (listed below).

## Where we are (measured 2026-12-18, `dev` at `cda1dab`)

- About 43,000 lines of source (without tests and migrations) and 28,000 lines of tests.
- **server/**: 39 modules and 46 tests sit loose at the top level. The feature folders that exist are `auth/`,
  `diary/`, `foods/`, `training/`, `activities/`, `import-ont/` and `starter/`.
- **client/**: 80 modules and 39 tests sit flat in `client/`. The folders that exist are `offline/`, `signin/`,
  `setup/`, `i18n/`, `themes/` and `components/ui/`.
- **Mixed files.** Most server files hold a feature's entities, its queries, its logic and its `register…Routes` all
  together. Examples: `training/log.ts` (586 lines), `training/plan.ts` (551), `supplements.ts` (545) and
  `diary/foods.ts` (509).
- **Large client files.** `TodayPage.tsx` has 1,590 lines (it is the *Training* screen, not Today).
  `SupplementsPage.tsx` has 736, `AccountPage.tsx` 723, `PlanPage.tsx` 707 and `setup/WelcomePage.tsx` 629.
- **Runtime import cycles** (type-only imports not counted):
  1. Training and its neighbours: `training/log` ↔ `plan` ↔ `setting` ↔ `records`, plus
     `training/log → weight → creatine → supplements → training/log`.
  2. Diary: `diary/diary` ↔ `foods` ↔ `combos` ↔ `recipes` ↔ `items` ↔ `recipe-nutrients`.
  3. `orm.ts` ↔ `legacy-schema.ts`.

  Most of these come from **entities that live in the files that use them**: `setting.ts` imports `log.ts` only for
  `SetLog`. No entity points at an entity of another feature, apart from `User` (through `owner.ts`).
- **The client already imports server code**, all of it pure: `training/rules`, `diary/rules`, `foods/item`,
  `activities/from-training`, `energy`, `units`, `locale`, `dates`, `theme`, `starter/*`, and through them
  `server/i18n`. This is the real domain layer. It just doesn't have a home of its own yet.
- **Edges that point the wrong way**, besides the cycles:
  - `auth/{header,oidc,passkeys,routes} → db.ts` (`startUser`);
  - `request-em.ts → auth/sessions.ts` (`authOf`);
  - `users.ts → auth/passwords.ts` (username rules);
  - `orm.ts` imports every feature's entities.
- **Features that read other features' tables directly**:
  - `supplements` and `reminders` read `DiaryEntry`;
  - `adaptive` reads `DayStatus` and `DiaryEntry`;
  - `setup` reads `DiaryEntry`, `SetLog` and `Exercise`;
  - `activities` reads `Exercise`;
  - `import-ont` reads `Activity`, `Food`, `DiaryEntry`, `DayStatus` and `Weight`.

## Target structure

### `shared/` (new): pure code that both server and client run

```
shared/
  dates.ts  units.ts  locale.ts  theme.ts  energy.ts      (was server/<same>)
  i18n/                                                   (was server/i18n/: shared rules throw its messages)
  training/rules.ts                                       (was server/training/rules.ts)
  training/starter/  groups.ts exercises.ts templates.ts localized.ts de.ts   (was server/starter/, data only)
  diary/rules.ts                                          (was server/diary/rules.ts)
  food-data/item.ts  food-data/normalize.ts               (was server/foods/; plus barcodeKey from foods/database.ts)
  activities/from-training.ts                             (was server/activities/)
```

Rule: `shared/` imports only `shared/`. It never imports `node:*`, `express` or `@mikro-orm/*`. A pure function used
only by the server stays in its server feature (e.g. `diary/suggest.ts`, `supplements/schedule.ts`).

### `server/`

```
server/
  main.ts  app.ts  cli.ts  db.ts  entities.ts     composition: the only files that may import every feature
  platform/   orm.ts orm-types.ts orm-sqlite.ts legacy-schema.ts owner.ts users.ts request-em.ts request-auth.ts
              request-locale.ts idempotency.ts rate-limit.ts shutdown.ts version.ts client.ts backup.ts csv.ts
  testing/    test-databases.ts test-pglite.ts test-setup.ts
  migrations/ (unchanged)
  settings/  auth/  food-data/  diary/  supplements/  body/  training/  activities/  energy/
  reminders/  import-ont/  setup/  export/
```

Inside a feature:

| File                 | Holds                                                                                                  | May import                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| `entities.ts`        | the feature's tables (`defineEntity`)                                                                  | `platform/owner`, `platform/orm-types`, its own entities            |
| `<topic>.ts`         | reads and writes (an `em` in, plain values out) and server-only logic                                  | its own files, `shared/`, `platform/`, lower features' `index.ts`   |
| `<topic>.routes.ts`  | `register<Topic>Routes(app, deps)`: parsing, checks, status codes, calling the topic's functions       | the above, plus `express`                                           |
| `index.ts`           | what other features may use: functions and types, never entities (except the `…Tables` lists for export) | its own files                                                       |
| `*.test.ts`          | next to the module whose seam it tests; `<topic>.routes.test.ts` for supertest                          | anything                                                            |

Only `*.routes.ts`, `platform/` and the composition files import `express`. Only `entities.ts` (and `platform/`)
call `defineEntity`.

**Feature order.** A feature imports only from features to its left (through their `index.ts`), from `shared/` and
from `platform/`:

```
settings → auth → food-data → diary → supplements → body → training → activities → energy → reminders → import-ont → setup → export
```

The order follows what each feature imports today:

- `auth` needs `settings`.
- `diary` needs `food-data` (nutrients, `refFood`).
- `supplements` needs `diary` (meals).
- `body` needs `supplements`, because creatine's water comes out of the weight trend (`weight.ts → creatine.ts`).
- `training` needs `body` (`loadWeightLog`, for the share of body weight).
- `activities` needs `training` and `body`.
- `energy` needs `body`, `diary`, `activities` and `supplements`.
- `reminders`, `import-ont`, `setup` and `export` sit on top.

The one edge that goes against this order is `supplements → training` (`trainingDates`, for supplements taken on
training days). It is cut by passing the function in from `app.ts` and `main.ts`, the way `refFood` and `fetch` are
passed today.

### `client/`

```
client/
  main.tsx  index.html  sw.js  styles.css  globals.d.ts  public/     (stay: Vite and the build plugins point here)
  app/        Root.tsx App.tsx router.ts pages.ts MorePage.tsx SyncStatus.tsx keyboard.ts app-settings.ts
  common/     api.ts day-data.ts dates.ts units.ts person.ts theme.ts use-busy.ts user-agent.ts
              NotLoaded.tsx ArchivedToggle.tsx LineChart.tsx
  components/ui/  lib/        (shadcn: stay, components.json's aliases point here)
  offline/  i18n/  themes/    (stay)
  testing/    test-api.ts test-caches.ts test-foods.ts test-requests.ts test-setup.ts
  today/      TodayOverview.tsx
  training/   TrainingPage.tsx (was TodayPage.tsx) + day/ (its parts), EmptyDay, HangTimer, timer.ts, sets.ts,
              progression.ts, SettingInputs, RecordsCard, types.ts
  training/plan/       PlanPage + parts, plan-volume.ts
  training/exercises/  ExercisesPage, ExerciseActivityFields
  diary/      DiaryMeals AddFoodSheet FoodSearch AmountStep ComboStep UsualCard FoodForm ItemRows FoodsPage
              RecipesPanel CombosPanel MealNamesCard diary-types.ts
  diary/barcode/  BarcodeScanner barcode.ts zxing-detector.ts
  food-data/  FoodDatabaseCard FoodImport
  body/       WeightCard WeightHistory WaistEntry WaistHistory ProfilePage
  energy/     AdaptiveTdeeCard CheckInCard NutritionHistory NutritionCharts history-types.ts nutrition-types.ts
  activities/ ActivitiesCard
  supplements/ SupplementsPage + parts, SupplementsCard, supplement-types.ts, supplement-hints.ts
  reminders/  RemindersCard
  history/    HistoryPage
  data/       DataPage OntImportCard
  settings/   SettingsPage AboutPage
  accounts/   account.ts AccountPage + parts, UsersPage, Switcher, SignOutButton, signin/ (as is)
  setup/      (as is, WelcomePage split into steps/)
```

The client gets **no `index.ts` barrels**. `pages.ts` splits every page into a chunk of its own, and a barrel
imported by Today could pull a lazy page's code into the first chunk (`pages.test.ts` would catch that, but better
not to invite it). The client also gets no feature order, because its screens are made of several features' cards
(Today shows diary, body, activities, energy and supplements). Its rules are:

- no import cycles;
- server code only from `shared/` (tests excepted: `testing/test-api.ts` runs the real app);
- `client/i18n/` keeps one namespace per feature, as now.

### Renames (only where the name misleads)

- `server/foods/` → `server/food-data/`. Today `foods/` (the reference foods.db) sits next to `diary/foods.ts` (your
  foods). The spec already calls the first one "Food data".
- `server/diary/foods.ts` → `server/diary/your-foods.ts`, for the same reason.
- `client/TodayPage.tsx` → `client/training/TrainingPage.tsx`. The spec has to say "`TodayPage` is the Training
  screen" today.
- `server/auth/tables.ts` → `server/auth/entities.ts`, the same name as in every other feature.

## How the structure is kept: an architecture test

`scripts/architecture.test.ts` (runs in the server project, as `scripts/**/*.test.ts` already does). It reads every
`.ts`/`.tsx` file under `server/`, `shared/`, `client/` and `scripts/`, and the imports of each (runtime and `type`
apart). It then checks:

1. no runtime import cycle (type-only imports don't run, so they don't count);
2. `shared/` imports only `shared/`, and no `node:*`, `express` or `@mikro-orm/*`;
3. `client/` imports server code only from `shared/` (test files and `client/testing/` excepted);
4. the server's feature order (table above), with `platform/` importing no feature;
5. a feature imports another feature only through its `index.ts`;
6. `express` only in `*.routes.ts`, `platform/` and the composition files; `defineEntity` only in `entities.ts` and
   `platform/`.

It is built like `server/raw-sql.test.ts`: an allowlist of known exceptions, each with a reason and the phase that
removes it. An entry that no longer matches anything fails too, so the list can only shrink. No new dependency
(dependency-cruiser and eslint-plugin-boundaries would do this, but ~150 lines of test do it without one, as the
project does elsewhere).

Red before green: each check is added first with an **empty** allowlist. Run it and see it fail, listing today's
violations (the cycles above and so on). Then fill the allowlist with exactly those violations, each with its reason.
Each phase below removes entries, and its last commit leaves its part of the list empty.

## Phases

Every phase is a short-lived branch off `dev`, merged before the next one starts. Each commit is green on its own.
Expected size: about 45–55 commits in all, most of them mechanical.

### Phase 0: guardrails (2 commits)

1. **Check the import structure in a test.** Add `scripts/architecture.test.ts` with checks 1–3, red first as
   described above. Check 1 allowlists the three cycles, check 3 the client's current server imports (phase 1 removes
   them). Checks 4–6 come with the phases that make them meaningful.
2. **Add a codemod for moves**, kept in the session's scratchpad rather than the repo. It is a Node script that takes
   an `old path → new path` map, runs `git mv` and rewrites every relative specifier that resolves to a moved file:
   `from '…'`, `import('…')` (`pages.ts`'s lazy pages), `vi.mock('…')` and `new URL('…', import.meta.url)`. It keeps
   the `.ts` extensions Node's type stripping needs. Each move commit below is "run the codemod with this map, then fix
   the path mentions by hand".

### Phase 1: `shared/` (4 commits)

1. **Make `shared/` a place code can live.**
   - Root `tsconfig.json` `include` gets `"shared"`.
   - `server/tsconfig.json` gets `"../shared"`.
   - `vite.config.ts`'s server project `include` gets `'shared/**/*.test.ts'`.
   - `Dockerfile` gets `COPY shared ./shared` next to `COPY server ./server`.
   - The empty folder can't be committed, so this goes in together with the first move.
2. **Move the cross-cutting pure modules.** `dates`, `units`, `locale`, `theme`, `energy` and `i18n/` go to `shared/`,
   with their pure tests (`energy.test.ts`, `i18n.de.test.ts`). Tests that go through `testApp`
   (e.g. parts of `units.test.ts`, `theme.test.ts`, `locale.test.ts`) stay on the server side, next to the route they
   test; split such a file only if it holds both kinds.
3. **Move the feature rules.**
   - `training/rules.ts` and `diary/rules.ts` move.
   - `foods/item.ts` and `foods/normalize.ts` go to `shared/food-data/`, and `barcodeKey` moves from
     `foods/database.ts` into `shared/food-data/item.ts`.
   - `activities/from-training.ts` moves.
   - The starter data (`groups`, `exercises`, `templates`, `localized`, `de`) goes to `shared/training/starter/`.
   - `starter/starter.ts`, which writes rows, goes to `server/training/starter.ts`.
   - Their tests move with them.
4. **Turn on check 2** (red: add one forbidden import by hand to see it fail, then remove it). Empty check 3's
   allowlist.

Checks at the end of the phase:

- `npm run build`, then compare the list of `dist/assets/*` chunks with the one before. Expect the same chunks,
  sizes within a few bytes.
- `docker build .`, then run the image and `GET /api/health`. The test stage copies everything (`COPY . .`), so only
  the runtime image shows a missing `COPY shared`.

### Phase 2: `server/platform/` and `server/testing/` (3 commits)

1. **Move the infrastructure.** `orm*.ts`, `legacy-schema.ts`, `owner.ts`, `users.ts`, `request-em.ts`,
   `request-locale.ts`, `idempotency.ts`, `rate-limit.ts`, `shutdown.ts`, `version.ts`, `client.ts`, `backup.ts` and
   `csv.ts` go to `platform/`. `test-databases.ts`, `test-pglite.ts` and `test-setup.ts` go to `testing/`, and
   `vite.config.ts` `setupFiles` changes with them. Their tests move too: `orm`, `orm-safety`, `owner`,
   `owners-migration`, `legacy-schema`, `raw-sql`, `rate-limit`, `idempotency`, `shutdown`, `version`, `client`,
   `test-pglite` and `test-setup`. The paths in `raw-sql.test.ts`'s allowlist change in the same commit.
   Cross-feature tests stay at `server/`: `app`, `isolation`, `admin`, `admin-data`, `input-guards`, `jobs` and `cli`.
2. **Take the entity list out of `orm.ts`.** `entities` and `ownedEntities` go to `server/entities.ts` (composition).
   `orm.ts`'s options take the list as an argument from `db.ts`, `scripts/migrations.ts` and `testing/`, so platform
   imports no feature. This also breaks the `orm.ts ↔ legacy-schema.ts` cycle, or shows what is left of it.
3. **Point the wrong-way edges the right way.**
   - `authOf` and `RequestAuth` go to `platform/request-auth.ts` (`request-em` stops importing `auth/`).
   - `usernameLength` and `usernameProblem` go to `platform/users.ts`, or to `shared/` if the client checks names
     too.
   - `startUser` reaches `auth/` as part of the `SignIn` options built in `app.ts`/`main.ts`, so `auth/` stops
     importing `db.ts`.

### Phase 3: entities per feature and the cycles (4 commits)

1. **`training/entities.ts`.** Holds the 12 training entities: `Exercise`, `ExerciseGroup`, `MuscleGroup`, `Plan`,
   `PlanEntry`, `SetLog`, `SetDetail`, `SkippedExercise`, `DayNote`, `DayEffort`, `Milestone` and `SettingChange`.
   After this, the cycle check says what is left. The expected remainder is `log ↔ records` (`recordBefore` /
   `setDetailsOf`), which goes once phase 4 splits the routes out.
2. **`diary/entities.ts`.** Holds `Food`, `FoodBarcode`, `FoodPortion`, `DiaryEntry`, `DayStatus`, `MealName`,
   `Combo`, `ComboItem` and `RecipeIngredient`. `diary.ts` stops registering the food list and meal routes
   (`registerFoodListRoutes` and `registerMealRoutes` are called from `app.ts`).
3. **Cut `supplements → training`.** `registerSupplementRoutes(app, { trainingDates })` gets it from `app.ts`. The
   reminders' slot check (`dueSlotReminders`) gets the same function from where `main.ts` starts the minute check.
   Check every caller of `dueIn`/`slotsOf`.
4. **Empty the cycle allowlist** (whatever remains is fixed here, not allowlisted again).

`npm run migrations -- check` must report no difference after each of these. MikroORM takes the entity list, not
file paths, and names and tables stay the same. Run `TEST_DATABASE_URL=pglite npm test` once at the end of the phase.

### Phase 4: gather and split the features (about 20 commits)

The phase goes bottom-up along the feature order, so each feature's lower neighbours already have an `index.ts`. Per
feature:

- **(a)** move the files in (codemod, path mentions);
- **(b)** `entities.ts`;
- **(c)** split each topic into `<topic>.ts` and `<topic>.routes.ts`;
- **(d)** `index.ts`.

Moving and splitting are separate commits.

| Feature        | Comes from                                                              | Becomes                                                                                                                                                                                                                      | Tests moving in                                                                                    |
| -------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `settings/`    | `settings.ts`                                                           | `entities.ts` (`InstanceSetting`, `UserSetting`), `settings.ts`, `settings.routes.ts` (`/api/settings`)                                                                                                                      | `settings.test.ts`, the route half of `theme.test.ts`/`units.test.ts`/`locale.test.ts`             |
| `auth/`        | as now                                                                  | `tables.ts` → `entities.ts`; `index.ts`. Already shaped well: no further split                                                                                                                                               | `users.test.ts`                                                                                    |
| `food-data/`   | `foods/`                                                                | folder rename; `country-setting.ts` → `country.ts` + `country.routes.ts`; `routes.ts` → `foods.routes.ts`                                                                                                                    | as now                                                                                             |
| `diary/`       | `diary/`                                                                | `your-foods.ts` + `.routes.ts` (was `foods.ts`), `diary.ts` + `.routes.ts`, `meals.ts` + `.routes.ts`, `recipes.ts` + `.routes.ts`, `combos.ts` + `.routes.ts`; `items.ts`, `recipe-nutrients.ts`, `suggest.ts` stay        | `diary-databases.test.ts`                                                                          |
| `supplements/` | `supplements.ts`, `creatine.ts`, `supplement-schedule.ts`               | `entities.ts` (4 entities), `supplements.ts` (slots, due, adherence, slot reminders), `supplements.routes.ts` (the ~230-line route block), `creatine.ts`, `schedule.ts`                                                       | `supplements.test.ts`, `supplement-schedule.test.ts`                                               |
| `body/`        | `body.ts`, `weight.ts`, `waist.ts`                                      | `entities.ts` (`Profile`, `Weight`, `Waist`), `profile.ts`, `weight.ts`, `waist.ts`, `body.routes.ts` (`/api/profile`, `/api/weights`, `/api/weight/:date`), `waist.routes.ts`. `waist.ts` takes `isDate` from `shared/dates` | `body`, `weight`, `waist`                                                                          |
| `training/`    | `training/`                                                             | `plan.ts` + `.routes.ts`, `log.ts` + `.routes.ts` (with `/api/export.csv`), `records.ts` + `.routes.ts`, `setting.ts` + `.routes.ts`, `starter.ts`                                                                           | `training-databases`, `training-extras`, `training-plans`, `training-setting`, `records`           |
| `activities/`  | `activities/`                                                           | `entities.ts` (`Activity`, `TrainingMinutes`), `activities.ts`, `activities.routes.ts`, `curated.ts`, `convert-compendium.ts`                                                                                                 | as now                                                                                             |
| `energy/`      | `day-energy.ts`, `energy-api.ts`, `adaptive.ts`, `nutrition-history.ts`, `goal.ts` | `day-energy.ts`, `energy.routes.ts` (was `energy-api.ts`), `adaptive.ts` + `.routes.ts`, `nutrition-history.ts` + `.routes.ts`, `goal.ts`                                                                     | `day-energy`, `energy-api`, `goal`, `nutrition-history`                                            |
| `reminders/`   | `reminders.ts`                                                          | `entities.ts`, `reminders.ts` (settings, minute check, ntfy), `reminders.routes.ts`                                                                                                                                          | `reminders.test.ts`                                                                                |
| `import-ont/`  | as now                                                                  | `ImportedItem` → `entities.ts`; `index.ts`                                                                                                                                                                                   | as now                                                                                             |
| `setup/`       | `setup.ts`                                                              | `setup.ts` + `setup.routes.ts`                                                                                                                                                                                               | `setup.test.ts`, `setup-people.test.ts`                                                            |
| `export/`      | `export.ts`                                                             | `export.routes.ts`, taking each feature's `…Tables` from its `index.ts`                                                                                                                                                      | `export.test.ts`                                                                                   |

Phase 4's last commits turn on checks 4 and 6 (red first). The phase ends with `server/` holding only `main.ts`,
`app.ts`, `cli.ts`, `db.ts`, `entities.ts`, the cross-feature tests and the folders.

### Phase 5: features talk through `index.ts` (5 commits)

Replace each direct read of another feature's table with a function of the feature that owns it, exported from its
`index.ts`. This extends what the spec already says about writes ("The ONT import, recipes and combos write the diary
… through those modules' write functions, not with SQL of their own") to reads:

| Who reads                           | What                                    | Becomes a function of                                                             |
| ----------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------- |
| `supplements` (`mealsLoggedOn`)     | `DiaryEntry`                            | `diary` (meals logged per date)                                                   |
| `reminders`                         | `DiaryEntry`, `DayStatus`               | `diary` (what was logged, the day complete)                                       |
| `energy/adaptive`                   | `DiaryEntry`, `DayStatus`               | `diary` (`completeDates`, `diaryTotals` already exist)                            |
| `setup` (`markSetupDoneIfUsed`)     | `DiaryEntry`, `SetLog`, `Exercise`      | `diary.hasEntries`, `training.hasData`                                            |
| `activities`                        | `Exercise`                              | `training` (an exercise's activity code)                                          |
| `import-ont`                        | `Activity`, `Food`, `DiaryEntry`, `DayStatus`, `Weight` | the owners' functions, next to the write functions it already uses |

Then turn on check 5 (red first) and empty its allowlist. These commits move queries, so they can change SQL. Run them
on both databases (`TEST_DATABASE_URL=pglite npm test`, plus the `*-databases.test.ts` suites), and update the spec's
sentence about writes to cover reads.

### Phase 6: client feature folders (8 commits)

One commit per group of folders, each moving the components with their tests:

1. `app/` and `common/`;
2. `testing/`;
3. `training/`, including `TodayPage` → `TrainingPage` and its test;
4. `diary/` and `food-data/`;
5. `body/`, `energy/` and `activities/`;
6. `supplements/` and `reminders/`;
7. `history/`, `data/` and `settings/`;
8. `accounts/` (`signin/` moves inside it).

Also in these commits:

- The file names in `client/i18n/en/index.ts`'s comment table change in the same commit as each move.
- Test files named after a flow rather than a component go with the feature they walk: `Offline.test.tsx` →
  `offline/`, `RecipesCombos.test.tsx` → `diary/`, `WaistReminders.test.tsx` → `body/`,
  `FoodCountry.test.tsx` → `food-data/`, `history-setting.test.ts` → `history/`.

After each commit, check that `pages.test.ts` passes and that `dist/assets` has the same lazy chunks.

### Phase 7: split the large client files (6 commits)

Code moves between files only. Each split is one commit; the existing page tests pin the behaviour.

- **`training/TrainingPage.tsx`** (1,590 lines) → `training/day/`:
  - `TrainingPage.tsx`: state and layout, the current `TodayPage` function, ~310 lines;
  - `EntryCard.tsx` (~400 lines);
  - `set-inputs.tsx`: `Stepper`, `SettingField`, `SetFields`, `DoneSetRow`;
  - `rows.tsx`: `DaySegments`, `StatusRing`, `NameBadges`, `LaterRow`, `DoneRow`, `SkippedRow`;
  - `FinishCard.tsx` with `EffortRow`;
  - `AddExtraForm.tsx`;
  - `DayNote.tsx`;
  - `WeekTotals.tsx` with the zone parts.

  If the set queue and the day's state come apart cleanly from the layout, they go into `use-training-day.ts`. If not,
  leave them.
- **`PlanPage.tsx`** → `PlansCard`, `PlanEntryFields` + `AddEntryForm`, `VolumeCard` (+ `GapRow`, `CandidateRow`).
- **`SupplementsPage.tsx`** → `SupplementCard`, `SupplementForm` + `AddSupplement`, `History` + `Week`,
  `PeriodForm`, `SlotReminders`, `TimingHints`.
- **`AccountPage.tsx`** → one file per card: Identities, Name, Delete, Password, Passkeys, PIN, Devices.
- **`setup/WelcomePage.tsx`** → `setup/steps/`, one file per step.
- Server files over ~400 lines after phase 4 (`training/log.ts` and `plan.ts` are likely) get the same treatment if
  they still hold more than one topic.

### Phase 8: documentation (2 commits)

The spec's **Code** section changes path by path along the way. At the end it is rewritten as one paragraph per
folder: `shared/`, `server/platform/`, then each feature in the feature order, then the client folders. The **Tests**
paragraph gets the same rewrite, saying where each kind of test lives.

`CLAUDE.md`:

- update the seam examples (`shared/energy.ts`, `shared/training/rules.ts`, `client/training/progression.ts`,
  `server/testing/test-databases.ts`);
- add a short "Where code goes" section with the in-feature table, the feature order, "rules the client needs go to
  `shared/`", and "the architecture test says when you got it wrong".

## Every commit

- **Only moves, or only one split.** No behaviour change, no test assertion changed. Imports, paths in comments, the
  spec and `raw-sql.test.ts`'s path list change with the move.
- **Search for the old name before committing.** Comments and the spec name files (`(owner.ts)`, `rules.ts, shared
  with the client`). Run `git grep -n '\bweight\.ts\b'` and the like.
- **Run all checks:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`,
  `npm run migrations -- check` and `npm run build`. At the end of each phase, also run
  `TEST_DATABASE_URL=pglite npm test`, `docker build .`, and the runtime image with `GET /api/health`.
- **Commit message per CLAUDE.md.** For example, "Move the pure rules the client uses to shared/", with a body naming
  the map and the checks run.
- **Blame.** Pure move and split commits go into `.git-blame-ignore-revs` (one commit per phase, after the fact,
  since the hashes are only known then), next to the Prettier reformat.

## Risks and how they're handled

| Risk                                                                    | Handled by                                                                                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Runtime image misses `shared/` (the test stage copies everything)       | `COPY shared ./shared` in phase 1; run the runtime image at each phase's end                                 |
| A move drops a `.ts` extension or a lazy `import()`                     | The codemod handles specifiers of every kind; `typecheck` and `pages.test.ts`                                 |
| A barrel brings in a cycle or a load-order (TDZ) error                  | Check 1 counts imports through `index.ts`; the suite runs the whole app; no barrels on the client            |
| Entity moves change the schema                                          | `npm run migrations -- check` after every entity commit                                                       |
| Query moves (phase 5) behave differently on PostgreSQL                  | `TEST_DATABASE_URL=pglite` and the `*-databases` suites for those commits                                    |
| Shared code pulls server-only code into the client bundle              | Check 2; comparing `dist/assets` before and after                                                             |
| Conflicts with feature work in flight                                   | One short branch per phase; finish or park open work in the folders a phase moves before starting it         |
| `git blame` noise                                                       | Move and split commits kept apart from edits, listed in `.git-blame-ignore-revs`                              |

## Decisions to confirm before phase 1

1. **`shared/` as a top-level folder.** The alternative is to keep the pure rules under `server/` and only check that
   the client imports `server/**/rules.ts`. Recommended: `shared/`, because check 2 can then hold the line on what
   "pure" means.
2. **The renames:** `foods/` → `food-data/`, `diary/foods.ts` → `your-foods.ts`, `TodayPage` → `TrainingPage`.
3. **`supplements` below `body` in the order, with `trainingDates` passed in.** The other way to cut the cycle is to
   pass the creatine water log into every `loadWeightLog` caller, which touches far more call sites.
4. **`index.ts` on the server, none on the client.**
5. **A test of our own instead of dependency-cruiser or eslint-plugin-boundaries.**
