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

## Food data

Reference foods for the nutrition part live in their own SQLite file, `foods.db` (`FOODS_DB_PATH`, default
`foods.db` next to the training database; `/data/foods.db` in the container). It holds no data of yours and is
rebuilt monthly, so it is left out of the backup.

Sources:

- **BLS 4.0** (Bundeslebensmittelschlüssel, Max Rubner-Institut): 7,140 generic German foods and dishes.
  Open Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), download at
  https://blsdb.de → BLS-Daten → Download (`BLS_4_0_2025_DE.zip`, 14 MB, one .xlsx with 418 columns).
  Attribution: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche
  Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0. The import downloads it each time; the
  repository only has 11 rows of it as a test fixture.
  Used columns: ENERCC (kcal), PROT625, CHO (available carbs), SUGAR, FAT, FASAT, FIBT, NACL (salt; if missing,
  sodium NA × 2.5), ALC (only for the kcal check). Values are per 100 g edible portion, drinks too, so BLS foods
  are always in g. "-" is a gap (null); "<LOD", "<LOQ" and "TR" (traces) count as 0. BLS 4.0 has no portion sizes.
- **Open Food Facts** (ODbL, © the OFF contributors): products whose `countries_tags` contain `en:germany` and
  that have kcal (or kJ ÷ 4.184) per 100, from the daily full export
  (`en.openfoodfacts.org.products.csv.gz`, about 1.5 GB gzipped, 15 GB unpacked, ~4 million products, tab-separated).
  Kept: barcode, name (`product_name`, else `generic_name`, else `abbreviated_product_name`; the export has no
  German-specific name column), first brand, quantity, package size, serving size + amount, unit (ml when the
  quantity or serving names l/cl/ml, else g), the eight nutrients per 100 (salt from sodium × 2.5 if missing,
  values outside 0–100 g dropped), Nutri-Score, scans (`unique_scans_n`) as popularity, countries.
  The fixture is 13 real rows of the export.
- **Open Food Facts, live**: barcodes not in `foods.db` (v2 product API) and the "other countries" list
  (search-a-licious, `search.openfoodfacts.org`, query `… -countries_tags:"en:germany"`). Sent with the
  User-Agent `TrainingLog/1.0 (self-hosted personal app)`; at most 60 product and 8 search calls per minute
  (OFF allows 100 and 10), answers kept 10 minutes, 5 s timeout. Problems come back as an error value
  (`rateLimited`, `timeout`, `unavailable`), never as a crash.

How the import works (`node server/foods/import.ts [--bls path|url|keep] [--off path|url|keep] [--out path] [--force]`):

- Without arguments it downloads both sources. The OFF export is streamed (download → gunzip → line by line),
  never held in memory; only lines containing `en:germany` are split into columns. The BLS zip is saved, its
  .xlsx unpacked next to the output and its 100 MB sheet XML read in chunks (no xlsx library: `zip.ts` and
  `xlsx.ts` are small readers on `node:zlib`). `keep` copies that source from the current `foods.db`.
- It writes `foods.db.new` and renames it over `foods.db` only when both sources have enough rows (at least
  5,000 BLS and 50,000 OFF, and not under 80 % of the last import unless `--force`). Otherwise it exits with
  an error and the old file stays.
- The server keeps `foods.db` open read-only and checks it with one `stat()` per request; when the import has
  renamed a new file into place (other inode/size/mtime) it reopens it, so no restart is needed. Without the
  file, the endpoints answer empty results with `databaseMissing: true`.
- Measured on a laptop (i7-4910MQ) with the first 200 MB of the export (504,000 products, 22,000 kept):
  10 s and 170 MB RSS for the OFF part, 3 s for the BLS. For the whole export that is ~1.5 min on the laptop,
  about 5 min on the Pi plus download time (download and parsing overlap). `foods.db` ends up around 100 MB.
- For development, `--allow-truncated` accepts a cut-off export, e.g.
  `curl -r 0-209715199 -o .cache/off/partial.csv.gz <export url>` (`.cache/` is not committed).

How search works (`GET /api/foods/search?q=…&limit=20` → `{ yours, generic, germany, databaseMissing }`):

- Names (and OFF brands) are folded: lower case, punctuation to spaces, umlauts spelled out (ä → ae, ß → ss),
  plus the words with umlauts just stripped and neighbouring words joined. The query is folded the spelled-out
  way, so "Müsli", "muesli" and "musli" all find "Müsli", and "haferflocken" finds "Hafer Flocken".
- Words of 3+ letters are looked up in an FTS5 trigram index (finds parts of words: "brot" → "Vollkornbrötchen");
  shorter words must start a word. All words must match.
- Order: per word a whole-word match beats the start of a word, which beats a part inside a word; a name that
  starts with the first word goes first. Ties: OFF by scans, then shorter names ("Apfel roh" before
  "Apfel getrocknet"). Queries under 2 letters return nothing.
- Every item has the same shape (see `FoodItem` in `server/foods/item.ts`): `id` (`bls:<code>` / `off:<barcode>`),
  `source` (`bls`, `off`, `off-live`), name, brand, barcodes, unit, `nutrients` per 100 (kcal, protein, carbs,
  sugar, fat, saturatedFat, fibre, salt; null when unknown), `portions` (`{ name, amount }`, OFF serving and
  package), quantity, nutriscore, countries, popularity, and `kcalMismatch`: kcal more than 15 % (and 10 kcal) away
  from 4 × protein + 4 × carbs + 9 × fat (+ 2 × fibre + 7 × alcohol, as on EU labels).
- `yours` is filled by a hook (`yours` in the options of `registerFoodRoutes`, see `server/foods/routes.ts`) for the
  diary's own foods in `training.db`; a copy with `refId` hides that reference food from the other groups.

Other endpoints: `GET /api/foods/ref/:id` (one food; OFF ids not in `foods.db` are looked up live),
`GET /api/foods/barcode/:code` (your foods via the hook → `foods.db` → live OFF, else 404 with `liveError`),
`GET /api/foods/search-other?q=` (`{ items, error }`, live, products not sold in Germany),
`GET /api/foods/status` (import date, source versions, row counts).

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
- `server/foods/` — food data: `import.ts` (import job), `bls.ts`/`off.ts` (the two sources), `zip.ts`/`xlsx.ts`
  (readers for the BLS download), `database.ts` (foods.db layout, search), `store.ts` (opening/reopening foods.db),
  `live.ts` (live OFF API), `routes.ts` (the `/api/foods` endpoints), `fixtures/` (samples of both sources).
- Tests: `server/app.test.ts` (API), `server/foods/foods.test.ts` (food import and endpoints, live OFF faked) and `client/*.test.tsx` (pages, against the real API with an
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

Food database: the `food-import` service in `docker-compose.yml` (profile `import`, same image, 512 MB) builds
`./data/foods.db`. The systemd units in `deploy/` run it monthly (2nd of the month, 03:30, catching up
after downtime) and report failures via `notify-failure@`:

```sh
sudo cp deploy/training-food-import.* /etc/systemd/system/ && sudo systemctl daemon-reload
sudo systemctl enable --now training-food-import.timer
sudo systemctl start training-food-import.service   # first import now (~10 min); journalctl -u training-food-import
```

`foods.db`, `foods.db.new` and `foods.db.bls-*` should be excluded from pi-backup (they are rebuilt from the sources).

The database is `./data/training.db` (backed up by `pi-backup`). New tables are created on startup;
columns added to existing tables are listed in `addedColumns` in `server/db.ts` and added on startup too.
