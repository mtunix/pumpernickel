# Training log

Small web app for one person: a weekly training plan, ticking off sets per day, and how many
sets were done per muscle group in a week. It is growing into a nutrition tracker too (plan: `docs/nutrition-plan.md`). Runs on the Pi at https://pumpernickel.example.org.

## How it counts

- An exercise can belong to several muscle groups. Every done set counts fully for each of its groups
  (5 sets of push-ups = 5 for Chest and 5 for Triceps).
- Sessions such as bouldering or light hangs are planned as `1` set, so one session counts as 1.
- A week runs Monday to Sunday. The weekly aim per muscle group is 8–12 sets (the "goldilocks" zone,
  `weeklyZone` in `client/sets.ts`): the week card shows "6 / 8" and marks 8–12 as in the zone, 13+ as above it.
  Its bars run 0–14 with a scale on top: done sets solid, planned ones striped, the 8–12 zone shaded and a line at 8.
- The day's "x of y done" leaves out optional exercises until they are done, and skipped ones. A planned exercise
  without done sets can be skipped on purpose for that date (and the skip undone).
- The week card also shows "+N planned": sets of required, not skipped plan entries from today to Sunday that are
  not done yet (from the lower end of "5–6").
- Reps and kg per set are optional ("Details" on a card, only for done sets). Taking a set back drops its details.
  Exercises measured in seconds (holds) ask for seconds instead of reps; they are stored in the same field.
- Each day can have a note.
- Exercises are archived instead of deleted: an archived exercise leaves the plan and the pickers, its logged sets
  stay (and count). It can be restored; only archived exercises can be deleted for good.
- History → "Your data": `/api/export.json` (all tables) and `/api/export.csv` (one row per done set).
- History: sets per muscle group for the last 8 weeks, training days, and per exercise the sessions with a chart
  (heaviest set if any kg was noted, else most reps, else sets).
- An exercise shows as done (✓) once the lower end of its planned sets is reached ("5–6" → 5).
- Extras: on the Today page any exercise can be added to just that date ("Add extra"). It is stored only as that
  day's log entry, never in the plan, and its sets count like any other.
- The plan repeats every week. Changing it does not change what was logged: sets logged on a day
  still show on that day after the exercise was moved or removed from the plan.

## Screens

A bottom bar (one-handed, respects the phone's safe areas): **Today** (kcal left, macros, week, weight, activities,
link to the training), **Training** (the sets of the day, as described above), **History** (training + weight chart),
**More** (Plan, Exercises, Profile & targets). The app is installable (PWA, see Code).

## Body & energy

- **Profile & targets** (More): sex, birth date, height, PAL, goal, macros, nutrient targets, daily base. Saving stores a
  version that applies from the chosen date (default today); a day is always computed with the version in force on it
  (or the first one for days before it), so changing the goal never rewrites the past. Until a profile exists, Today
  asks for it instead of showing numbers. Defaults: PAL 1.4, lose 0.5 % body weight per week, protein 2.0 g/kg,
  fat 0.8 g/kg, 50 % of activity kcal added, fibre ≥ 30 g, salt ≤ 6 g, sugar and saturated fat ≤ 10 % of kcal each.
- **Weight**: one weigh-in per date (again replaces it, can be deleted). The current weight on a date is the mean of
  the weigh-ins of that date and the 6 days before; under 3 weigh-ins it is marked "few data points"; with none in
  that week the last known 7-day average is used and its date shown. "Per week" compares with the 7-day average 7 days
  earlier (kg and %). History charts the weigh-ins as dots and the 7-day average as a line (last 90 days).
- **Daily target** = base − deficit + share × activity kcal.
  - BMR after Mifflin-St Jeor (age on that day, current weight); base = BMR × PAL. The PAL describes a day *without*
    training. With "accepted estimate" as daily base and a value entered, that value is the base instead.
  - Deficit per day = rate % × current weight × 7,700 kcal/kg ÷ 7, or a fixed kcal amount; negative when gaining.
  - Activity kcal = (MET − 1) × kg × hours (the − 1 is the resting energy already in the base).
  - Macros per kg: protein and fat from the 7-day weight, carbs fill the rest (never below 0); or a % ratio of the
    target. The resulting ratio is shown. Sugar and saturated fat limits are % of the target (4 and 9 kcal/g).
  - Weekly line: the sum of the 7 day targets (Mon–Sun, each with its own settings, weight and activities; days ahead
    use the last known weight) against what was eaten so far.
  - Eaten comes from `eatenByDate` in `server/eaten.ts`, which returns zeros until the diary implements it.
  - The adaptive TDEE estimate is a pure function (`adaptiveTdee` in `server/energy.ts`): 21–28 days, ≥ 80 % of
    them marked complete, ≥ 14 days with a 7-day weight average; TDEE = mean intake of the complete days − slope of
    the least-squares line through the averages (kg/day) × 7,700. Not shown in the app yet.
- **Activities**: types and MET values from the
  [2024 Adult Compendium of Physical Activities](https://pacompendium.com/) (Herrmann SD et al., 2024 Adult Compendium
  of Physical Activities: A third update of the energy costs of human activities. J Sport Health Sci 2024;13(1):6–12).
  Its terms: free to use, also commercially; do not change MET values or combine activities with different MET levels;
  cite the website or publication. All 1,111 activities are in `server/activities/compendium-2024.json`, copied unchanged
  from the official PDF; a curated short list (`curated.ts`) comes first in the search. It has no hangboard entry,
  so hangs count as calisthenics. A manual activity is code + minutes (+ note); its kcal are a snapshot with the current
  weight of that date, so a later weigh-in does not change it.
- **From training**: each exercise has an activity type and minutes per set incl. rest (Exercises page; "Not counted"
  is possible). New exercises: resistance training (02054, 3.5 MET), 3 min/set. When the columns were added to the
  existing database, these were set once: strength exercises 02054 at 3 min, exercises measured in seconds 02024
  (calisthenics, light) at 2 min, Bouldering 15537 (rock climbing, low-to-moderate, 5.8 MET; a session is mostly rest, "free boulder" 15534 at 8.8 MET would overcount) at 90 min (1 set = a session), Light hangs
  02024 at 10 min, Max hangs 02022 (calisthenics, moderate) at 3.5 min. Per date the done sets give per activity type
  minutes = Σ sets × minutes per set, and kcal with the current weight, computed live. Not done and skipped exercises
  count nothing. The minutes can be overridden for a date (kept when sets change) and reset.

## Code

- `server/` — Express API on SQLite (`node:sqlite`, no native modules). `db.ts` has the schema,
  `app.ts` the training routes, `dates.ts` the week math. Node runs the `.ts` files directly.
  - `energy.ts`: the energy math as pure functions (BMR, deficit, activity kcal, day target, macros, nutrient limits,
    least-squares slope, adaptive TDEE). `body.ts`: profile versions and weigh-ins (`/api/profile`, `/api/weights`,
    `/api/weight/:date`). `activities/`: Compendium data, search, manual activities, From training and minutes overrides
    (`/api/activities/search`, `/api/days/:date/activities`, `/api/days/:date/training-minutes/:code`,
    `/api/training-activities`); `convert-compendium.ts` rebuilds the JSON from the PDF. `eaten.ts`: the diary hook.
    `energy-api.ts`: `GET /api/energy/:date`, everything the Today screen shows.
- `client/` — React app (Vite, Tailwind CSS v4, shadcn/ui): `App` (bottom bar), `TodayOverview` (+ `WeightCard`,
  `ActivitiesCard`), `ProfilePage`, `MorePage`, `WeightHistory`, `ExerciseActivityFields`; `TodayPage` is the
  Training screen (log sets, details, note, week totals),
  `PlanPage`, `ExercisesPage` (exercises, muscle groups and which belongs to which), `HistoryPage` (+ `LineChart`).
  `sets.ts` reads planned sets like "5–6" and holds the weekly zone. Set changes on the Today page are sent one
  after another (a queue), so quick taps arrive in order; a failed save shows an error and reloads the day.
- `client/components/ui/` — shadcn/ui components (style radix-nova, see `components.json`), copied into the project
  by `npx shadcn@latest add <name>`. They are ours to change: `progress.tsx` passes `value` on for screen readers.
  The theme is in `client/styles.css` (shadcn's neutral colours with an emerald accent, plus the validated `--zone-*`
  ramp of the History grid); dark mode follows the phone.
- PWA: `client/public/manifest.webmanifest` and `client/public/icons/` (the lucide dumbbell on the emerald accent;
  PNGs made from the SVGs with `inkscape icon.svg -w 512 -h 512 -o icon-512.png` etc.). No service worker yet:
  current Chrome installs without one.
- Tests: `server/*.test.ts` (API and energy math) and `client/*.test.tsx` (pages, against the real API with an
  in-memory database, see `client/test-api.ts`).

## Develop

```sh
npm install
npm test            # all tests
npm run typecheck
npm run dev:server  # API on :3000 (DB in data/training.db)
npm run dev:client  # UI on :5173, proxies /api to :3000
```

## Deploy (on the Pi)

```sh
cd ~/stacks/training
sudo docker compose build && sudo docker compose up -d   # the build runs the tests and type check
```

The database is `./data/training.db` (backed up by `pi-backup`). New tables are created on startup;
columns added to existing tables are listed in `addedColumns` in `server/db.ts` and added on startup too.
