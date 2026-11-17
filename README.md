# Training log

Small web app for one person: a weekly training plan, ticking off sets per day, and how many
sets were done per muscle group in a week. Runs on the Pi at https://pumpernickel.example.org.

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

## Code

- `server/` — Express API on SQLite (`node:sqlite`, no native modules). `db.ts` has the schema,
  `app.ts` all routes, `dates.ts` the week math. Node runs the `.ts` files directly.
- `client/` — React app (Vite, Tailwind CSS v4, shadcn/ui): `TodayPage` (log sets, details, note, week totals),
  `PlanPage`, `ExercisesPage` (exercises, muscle groups and which belongs to which), `HistoryPage` (+ `LineChart`).
  `sets.ts` reads planned sets like "5–6" and holds the weekly zone. Set changes on the Today page are sent one
  after another (a queue), so quick taps arrive in order; a failed save shows an error and reloads the day.
- `client/components/ui/` — shadcn/ui components (style radix-nova, see `components.json`), copied into the project
  by `npx shadcn@latest add <name>`. They are ours to change: `progress.tsx` passes `value` on for screen readers.
  The theme is in `client/styles.css` (shadcn's neutral colours with an emerald accent, plus the validated `--zone-*`
  ramp of the History grid); dark mode follows the phone.
- Tests: `server/app.test.ts` (API) and `client/*.test.tsx` (pages, against the real API with an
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
