# Food data

Reference foods for the nutrition part live in their own SQLite file, `foods.db` (`FOODS_DB_PATH`, default
`foods.db` next to the training database; `/data/foods.db` in the container). It holds no data of yours and is
rebuilt monthly, so it is left out of the backup.

**Food country.** `foods.db` holds the foods of one country: the Open Food Facts products sold there, plus generic
foods where there is a source for them: BLS for Germany, USDA FoodData Central for the United States, the United
Kingdom, Ireland, Canada, Australia and New Zealand (American foods, but English names: better than none).

- The country is a setting: More → Data → Food database → Food country (stored in `training.db`, the instance setting
  `food_country`, the ISO code, the same for everyone; `GET/PUT /api/foods/country`, see `server/food-data/country.ts` and `country.routes.ts`). Until one is
  picked there it is `FOOD_COUNTRY` from the environment (an ISO 3166-1 alpha-2 code, any case), else `DE`. An unknown
  `FOOD_COUNTRY` stops the server and the import at the start, with the list of codes.
- The countries are a table in `server/food-data/countries.ts`: code, OFF countries tag (`en:united-kingdom`, as in OFF's
  taxonomy), English name as it reads after "in" ("the United Kingdom"), languages (OFF codes, most used first) and
  the generic source: `generic: 'bls'` for Germany, `generic: 'usda'` for US, GB, IE, CA, AU, NZ. 38 countries: the
  EU, UK, CH, NO, US, CA, AU, NZ, MX, BR, IN, JP. Adding one is a line there; `generic` is the only switch for the
  generic foods. Another generic source would be a new `generic` value, a reader like `bls.ts`/`usda.ts` and its
  case in `import.ts`.
- `foods.db` records the country it was built for (meta `country`; a file without it is from before the setting and
  counts as `DE`). When it isn't the food country, the server doesn't use it: the search answers only your foods, the
  barcode lookup goes to live OFF, and the search and `/api/foods/status` say so (`databaseCountry`), so the app shows
  "The food database is for Germany; it needs rebuilding for France." `--bls keep`/`--off keep` refuse a
  `foods.db` of another country.
- To change the country: pick it in the app and confirm ("Switch to France? The food database is rebuilt: about 10
  minutes, downloads about 1.5 GB; your own foods stay."); that saves it and starts the import. Setting
  `FOOD_COUNTRY` (while none is picked) is picked up at the next start. Until the new `foods.db` is there the search
  has only your foods (the old one isn't used).

Sources:

- **BLS 4.0** (Bundeslebensmittelschlüssel, Max Rubner-Institut): 7,140 generic German foods and dishes. Only when
  the food country is Germany; otherwise the import doesn't download it.
  Open Data under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), download at
  https://blsdb.de → BLS-Daten → Download (`BLS_4_0_2025_DE.zip`, 14 MB, one .xlsx with 418 columns).
  Attribution: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche
  Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0. The import downloads it each time; the
  repository only has 11 rows of it as a test fixture.
  Used columns: ENERCC (kcal), PROT625, CHO (available carbs), SUGAR, FAT, FASAT, FIBT, NACL (salt; if missing,
  sodium NA × 2.5), ALC (only for the kcal check). Values are per 100 g edible portion, drinks too, so BLS foods
  are always in g. "-" is a gap (null); "<LOD", "<LOQ" and "TR" (traces) count as 0. BLS 4.0 has no portion sizes.
- **USDA FoodData Central** (U.S. Department of Agriculture, Agricultural Research Service; public domain under
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)): 8,070 generic foods with English names, for US, GB,
  IE, CA, AU, NZ; for other countries it is not downloaded. Two CSV downloads from
  https://fdc.nal.usda.gov/download-datasets, pinned in `server/food-data/usda.ts`: SR Legacy
  (`FoodData_Central_sr_legacy_food_csv_2018-04.zip`, 6 MB, 7,793 foods, final release) and Foundation Foods
  (`FoodData_Central_foundation_food_csv_2026-10-29.zip`, 4 MB, 424 foods, analysed anew; updated twice a year, so the
  URL wants a bump now and then). Citation (as FDC asks): U.S. Department of Agriculture, Agricultural Research Service,
  Beltsville Human Nutrition Research Center. FoodData Central. [Internet]. [cited 2026 Dec 16]. Available from
  https://fdc.nal.usda.gov/.
  Read from each zip's `food.csv` (only the foods in `sr_legacy_food.csv`/`foundation_food.csv`: the Foundation
  `food.csv` also has samples and older versions), `food_nutrient.csv`, `food_portion.csv` and `measure_unit.csv`. Nutrients per 100 g (drinks too, so USDA foods are in g), by FDC nutrient id: kcal 2048
  (Atwater specific factors), else 2047 (general factors), else 1008 (Energy; all SR Legacy foods have only this one,
  many Foundation foods only the Atwater ones); protein 1003; carbs 1005 (by difference) minus fibre 1079, so
  available carbs as on EU labels and in the BLS (with the total, 504 foods failed the kcal check, without 77); sugar
  2000, else 1063 (NLEA); fat 1004; saturated fat 1258; salt = sodium 1093 (mg) × 2.5 / 1000; alcohol 1018 (kcal
  check). Missing is null; foods without energy (49 Foundation foods) are left out. The note "(Includes foods for
  USDA's Food Distribution Program)" is taken off names. A name in both datasets (96) is kept once: more nutrients
  known wins, on a tie the Foundation food. Portions: the household measures with their gram weight, named as given
  ("1 cup, chopped", Foundation units in words: "1 cup, slices", "1 medium"), first as listed, plain weights ("1 oz",
  "1 lb") last, yields ("paired cooked w") left out. USDA has no scans; `popularity` is the number of household
  portions + 1 (common foods have more), 0 for baby foods, fast food, restaurant foods, meals and side dishes, Alaska
  Native and branded foods, so they come last on a tie. The repository has 30 foods of both as a test fixture
  (`usda-sample.zip`, real rows).
- **Open Food Facts** (ODbL, © the OFF contributors): products whose `countries_tags` contain the food country's tag
  (`en:germany`) and that have kcal (or kJ ÷ 4.184) per 100, from the daily full export
  (`en.openfoodfacts.org.products.csv.gz`, about 1.5 GB gzipped, 15 GB unpacked, ~4 million products, tab-separated).
  Kept: barcode, name (`product_name`, else `generic_name`, else `abbreviated_product_name`; the export has no
  per-language name columns, `product_name` is in the product's main language), first brand, quantity, package size, serving size + amount, unit (ml when the
  quantity or serving names l/cl/ml or liters/litres, else g), the eight nutrients per 100 (salt from sodium × 2.5 if missing,
  values outside 0–100 g dropped), Nutri-Score, scans (`unique_scans_n`) as popularity, countries.
  The fixture is 13 real rows of the export.
- **Open Food Facts, live**: barcodes not in `foods.db` (v2 product API) and the "other countries" list
  (search-a-licious, `search.openfoodfacts.org`, query `… -countries:"en:germany"` with the food country's tag,
  `langs` its languages plus `en`; it answers a product's countries as `countries` and its brands as `xx:Name`). Names in the country's languages are asked for (`product_name_de`, …) and
  preferred, in its order (Switzerland: de, fr, it), then `product_name`. Sent with the
  User-Agent `Pumpernickel (+<repository.url>)` (from `package.json`, as the About link); at most 60 product and 8 search calls per minute
  (OFF allows 100 and 10), answers kept 10 minutes (at most 100), 5 s timeout. The products a search found are kept as
  product answers too, so logging one asks OFF nothing more and works when it is down by then. Problems come back as an
  error value (`rateLimited`, `timeout`, `unavailable`), never as a crash; logging a product OFF could not be asked for
  is refused saying so, not as a food that doesn't exist.

**The import in the app.** The server runs the import itself (`server/food-data/import-runner.ts`), so one container is
enough:

- In a child process (`server/food-data/import-child.ts`, forked with its own `--max-old-space-size=384` instead of the
  server's `NODE_OPTIONS` limit, at nice 10), never in the server process. The server keeps answering from the old
  `foods.db` until the child renames the new one into place (see below); the store notices the new file.
- One at a time: a lock in the server's memory. A second start answers 409. A country change while an import for
  the old country runs stops that one and starts the new one. An import still running after 2 hours is killed (a
  stalled download).
- The last import is recorded in `foods.db.import.json` next to `foods.db` (trigger, country, start, end, error), so
  a failure is still shown after a restart and the schedule knows when it last tried. It is a record, not a lock:
  the child quits when the server goes away, and a record without an end (the server stopped meanwhile) counts as
  failed ("Interrupted") and its temporary files are removed.
- Triggers (`server/food-data/import-schedule.ts`): **first start**: no `foods.db`, or one for another country than the
  food country → 30 s after the server starts (not again within 24 h of a failed import, so a restarting container
  doesn't download 1.5 GB each time); **schedule**: the last import (`imported_at` of `foods.db`, also when the CLI
  built it) is 30 days old, or there is no usable `foods.db` → in the next 04:00–05:00 local-time window (`TZ`),
  checked hourly, at most one try a day (a failure is tried again the next night); **country**: a confirmed new
  country in the app; **manual**: "Rebuild now" (or "Build now", "Retry") in More → Data → Food database.
- `FOOD_IMPORT`: `auto` (default, all of the above), `manual` (only the app's button and country change), `off`
  (never from the app: for those who run the CLI themselves; the card then says to run it on the server). Anything
  else stops the server at the start.
- A failure: the card shows "Last import failed: …" with Retry; it is logged; one that started by itself (first start,
  schedule) is sent to ntfy when the reminders are on (`notify` in `server/reminders/reminders.ts`).
- `GET /api/foods/import` → `{ state: idle|running|failed, mode, country, stage (bls|off|index|done), bytes,
  totalBytes, products, kept, startedAt, finishedAt, error, lastSuccessAt, trigger: first-start|schedule|country|manual }`;
  `POST /api/foods/import` (`{ trigger?: manual|country }`) starts one: 202, or 409 while one runs or with
  `FOOD_IMPORT=off`. The card asks every 2 s while one runs (`client/food-data/FoodImport.tsx`: progress bar from bytes of the
  OFF download, products kept).
- Memory: the child peaks at ~170 MB RSS reading OFF (measured, below) plus the index build, within its 384 MB heap
  limit; with the fixtures it peaks at ~85 MB (Node's own baseline). Hence `mem_limit: 768m` for the container.

How the import works (`node server/food-data/import.ts [--country XX] [--bls path|url|keep] [--usda path|url|keep …] [--off path|url|keep] [--out path] [--force]`;
in the container `docker exec -e NODE_OPTIONS=--max-old-space-size=384 training node server/food-data/import.ts`, without
the server's smaller heap limit; the app's import and the CLI must not run at the
same time, so use `FOOD_IMPORT=off` or wait for the app's to finish):

- The country: `--country`, else the one picked in the app (read from `training.db` at `DB_PATH`, if it is there),
  else `FOOD_COUNTRY`, else `DE`.
- Without arguments it downloads the sources of that country (BLS only for Germany, USDA only for its six countries;
  `--bls`/`--usda` for another country is an error; `--usda` is given once per zip). The OFF export is streamed (download → gunzip → line by line),
  never held in memory; only lines containing the country's tag are split into columns. The BLS zip is saved, its
  .xlsx unpacked next to the output and its 100 MB sheet XML read in chunks (no xlsx library: `server/platform/zip.ts` and
  `xlsx.ts` are small readers on `node:zlib`). `keep` copies that source from the current `foods.db`.
- The USDA zips (10 MB) are saved, read and deleted. The USDA's server hands out one of two files at the Foundation
  Foods' address, one of them without `food.csv` and `food_nutrient.csv` (December 2026: every other time): a download
  without them is asked for again, up to 12 times, here and for the food packs. The CSVs are streamed from the zip
  (`zip.ts`) line by line and only the wanted nutrients of the wanted foods are kept: on the laptop 1.5 s to read all 8,070 foods (2.5 s with
  writing them), under 50 MB of heap (it also runs with `--max-old-space-size=48`); a few seconds on a Raspberry Pi 5. Its progress stage is `usda`.
- It writes `foods.db.new` and renames it over `foods.db` only when its sources have enough rows: at least 5,000 BLS,
  5,000 USDA and a sanity floor of 100 OFF rows (`--min-bls`, `--min-usda`, `--min-off`), and, when the current
  `foods.db` is for the same country, not under 80 % of its rows unless `--force`. Otherwise it fails and the old file
  stays. The small OFF floor lets a country with few products be imported; the 80 % check catches a broken export on
  every later import.
- `importFoods()` takes the country as a parameter and reports `log` lines and `progress` (stage, bytes of the
  download read, products) for a caller that shows them.
- The server keeps `foods.db` open read-only and checks it with one `stat()` per request; when the import has
  renamed a new file into place (other inode/size/mtime) it reopens it, so no restart is needed. Without the
  file, the endpoints answer empty results with `databaseMissing: true`.
- Measured on a laptop (i7-4910MQ) with the first 200 MB of the export (504,000 products, 22,000 kept):
  10 s and 170 MB RSS for the OFF part, 3 s for the BLS. For the whole export that is ~1.5 min on the laptop,
  about 5 min on a Raspberry Pi 5 plus download time (download and parsing overlap). `foods.db` ends up around 100 MB.
- For development, `--allow-truncated` accepts a cut-off export, e.g.
  `curl -r 0-209715199 -o .cache/off/partial.csv.gz <export url>` (`.cache/` is not committed).

How search works (`GET /api/foods/search?q=…&limit=20` → `{ yours, generic, products, databaseMissing, country,
databaseCountry }`; `products` are the OFF products of the food country, `country` `{ code, name, generic }`):

- Names (and OFF brands) are folded: lower case, punctuation to spaces, umlauts spelled out (ä → ae, ß → ss),
  plus the words with umlauts just stripped and neighbouring words joined. The query is folded the spelled-out
  way, so "Müsli", "muesli" and "musli" all find "Müsli", and "haferflocken" finds "Hafer Flocken".
- USDA names are English and often plural ("Apples, raw"): there a query word matches by the part its singular and
  plural share ("apples" → "appl", "berries" → "berr", "pies" → "pie") and either form counts as the whole word, so "apple raw" puts
  "Apples, raw, with skin" first and "eggs" finds "Egg, whole, raw, fresh" (`englishForms` in
  `shared/food-data/normalize.ts`). No synonyms: "beef mince" finds nothing, "ground beef" does.
- Words of 3+ letters are looked up in an FTS5 trigram index (finds parts of words: "brot" → "Vollkornbrötchen");
  shorter words must start a word. All words must match.
- Order: per word a whole-word match beats the start of a word, which beats a part inside a word, and a word found
  only in parentheses counts less ("Kräuterquark (aus Magerquark)" after "Speisequark …, Magerquark" for "magerquark");
  a name whose first word is the first query word goes first ("Milch fettarm"), then one that starts with it
  ("Milchreis", "Joghurt-Dip"). Ties: OFF by scans, USDA by its `popularity` (above), then shorter names ("Apfel roh" before
  "Apfel getrocknet"). Queries under 2 letters return nothing.
- Every item has the same shape (see `FoodItem` in `shared/food-data/item.ts`): `id` (`bls:<code>` / `usda:<fdc id>` /
  `off:<barcode>`), `source` (`bls`, `usda`, `off`, `off-live`), name, brand, barcodes, unit, `nutrients` per 100 (kcal, protein, carbs,
  sugar, fat, saturatedFat, fibre, salt; null when unknown), `portions` (`{ name, amount }`, OFF serving and
  package), quantity, nutriscore, countries, popularity, `alcohol` (g per 100, null when unknown; only for the next one), and `kcalMismatch`: kcal more than 15 % (and 10 kcal) away
  from 4 × protein + 4 × carbs + 9 × fat (+ 2 × fibre + 7 × alcohol, as on EU labels).
- `yours` is filled by a hook (`yours` in the options of `registerFoodRoutes`, see `server/food-data/foods.routes.ts`) with your
  foods from `training.db` (see Diary); a copy with `refId` hides that reference food from the other groups. A copy it doesn't
  hold (renamed, so the query finds only the reference food, or beyond the limit) stands in the reference food's place
  there, with your name and values: what is listed is what is logged. An archived copy doesn't, as archived foods are
  left out of the search: the reference food is listed as it is, and logging it takes your copy out of the archive.

Other endpoints: `GET /api/foods/ref/:id` (one food; OFF ids not in `foods.db` are looked up live),
`GET /api/foods/barcode/:code` (your foods via the hook → `foods.db` → live OFF, else 404 with `liveError`),
`GET /api/foods/search-other?q=` (`{ items, error }`, live, products not sold in the food country),
`GET /api/foods/status` (food country, the country of `foods.db`, import date, source versions, row counts; BLS
and USDA without a version and 0 rows when not used), `GET/PUT /api/foods/country` (`{ code, name, generic, from:
stored|env|default, countries }`; PUT `{ code }`, 400 for a code not in the table).

**Food packs** (`scripts/food-packs.ts`, `server/food-data/pack.ts`): the foods as files for an app without a server,
which can't run the import (the export is 1.5 GB, to be read whole). One pack is one source's foods: the BLS, the USDA's,
or the OFF products of one country. The app makes a `foods.db` of its own from a country's generic pack, and its OFF pack
if wanted ([Without a server](standalone.md), "The foods"), with the import's own code (`createFoods` in `server/food-data/database-writer.ts`); so the search answers as
on a server (`server/food-data/pack.test.ts` compares them).

- A pack is gzipped lines of JSON: what it is (format, source, country, date, the download's version, credit and
  licence), a food a line, and last how many foods there are. A pack that is cut off or of another format is refused.
  The folded search names, the barcode keys and the indexes are left out: the device makes them. With the export of
  December 2026 all 38 countries' packs are 143 MB together: France and the United States 35 MB each, Germany 11 MB
  (252,000 products, a `foods.db` of 130 MB), the BLS and the USDA's 0.2 and 0.3 MB.
- `node scripts/food-packs.ts --out <folder>` builds them all, reading the OFF export once for all countries. The folder
  gets the packs, the manifest `foods.json` (`{ format, made, packs: [{ source, country, made, version, file, bytes,
  foods, sha256 }] }`) and `README.txt` (whose data it is). A pack's file name has part of its content's hash, so
  a manifest never names a file of another build.
- The sanity floors are the import's (5,000 BLS, 5,000 USDA, 100 OFF). A country with fewer OFF products has no pack.
  With `--previous <manifest>` (a path or URL: the one in use) a country that lost its pack, or more than 20 % of its
  foods, stops the build (`--force` accepts it), and so do packs of more than 900 MB together (`--max-mb`; a GitHub Pages
  site may have 1 GB). A build that fails leaves the folder as it was. Nothing is uploaded.
- `--copy <manifest>` instead takes the packs beside that manifest as they are, each checked against its SHA-256: a new
  version of the app is published with the packs in use.
- Publishing the packs shares databases made from OFF's and the BLS's: NOTICE.md, "Food packs", says under which terms.

More → Data → Food database: the food country picker (a new country is confirmed first, then the import starts),
which country `foods.db` is for, when it was imported, its rows per source, the message when it is missing or for
another country, and the import: its progress, the last failure with Retry, Rebuild now (`client/food-data/FoodDatabaseCard.tsx`,
`client/food-data/FoodImport.tsx`). The app without a server has its packs there (`client/food-data/FoodPacks.tsx`).
