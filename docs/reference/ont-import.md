# OpenNutriTracker import

More → Data → Import from OpenNutriTracker. In ONT: Settings → Export / Import App Data → Export, JSON or CSV. Choose
the zip; the **dry run** shows the counts per type, the date range, the dates that clash with your data (per type:
skip those dates or replace yours), activities matched only approximately, and ONT's goals (shown, never applied).
What an import does is worked out once (`actionsOf` in `server/import-ont/import.ts`): the dry run counts it, the import
carries it out, writing the entries, activities, weigh-ins and marks of days 200 rows a statement (10,000 entries took
3 s, where one by one 3,000 took 14 s, while nobody else could write), and removing the ones it replaces 200 ids a statement. The dry run comes before the choice per type, so its counts are those of an import that replaces every
clash (a weigh-in in place of yours counts as a clash, not as new); skipping leaves out the clashing dates' items, and
a deleted food only they need.
"Mark imported days complete" is off by default (then the imported days without a mark are marked incomplete, so
they aren't completed automatically). Then **Import** (one transaction). It is written against ONT's source and `docs/export-format.md` (repository state of 9 Nov 2026) and tested
with a fixture built from them (`server/import-ont/fixtures/`).

- The upload is the zip itself as the request body (`Content-Type: application/zip`, up to 64 MB; no multipart, no new
  dependency), streamed into a temporary file (never held in memory as a whole) and read with `server/food-data/zip.ts`.
  Its JSON/CSV files may unpack to at most 24 MB together (parsing takes about 4× that in memory; the container has 256 MB).
  A zip whose central directory is said to reach past the file (a few bytes can claim gigabytes) is refused as no
  zip before anything of it is read.
- **Diary**: `user_intake.json` (or `.csv`). ONT stores the amount already in g/ml (servings and oz are converted when
  logging) and nutrients per 100, so the snapshot is amount × value / 100. Unit ml for `ml`/`fl.oz`, else g (for
  `g/ml` and servings: ml if the food's unit is ml). breakfast/lunch/dinner/snack → our four meals. Salt = sodium × 2.5;
  ONT keeps sodium in mg, except OFF rows from before its `dataVersion` 1 (grams as OFF sends them). Logged as
  `serving` → portion "Serving" × count. The day: ONT timestamps are wall-clock; before the "day starts at" boundary
  (`tracked_day_boundary.json`) an entry belongs to the day before, a timestamp of exactly midnight is a day label and
  stays (ONT's `DayBoundaryCalc`). Of two rows with one id the first wins, as in ONT. Amounts are ONT's, also above the
  100,000 g/ml the app's own entries may have (diary.md): such an entry is shown and moved like an old one.
- **Refused** (400, by the dry run as by the import, naming the file, or the item and its date): a file that is not
  JSON or no list of entries, a date that is none, and an amount, serving or energy below 0. Other values go in as they
  are; an amount of 0 is a quick add.
- **Foods**: ONT's saved custom-meal library is not in its export, so custom foods come from the diary: each custom
  food (by its code, else its name) becomes one of your foods (kind own; its last logged values, a "Serving" portion,
  the code as barcode if it is 8–14 digits and free), and so does each recipe of `user_recipes.json` (nutrients per
  100 g, a portion of total weight ÷ servings); their entries link to them. ONT's Quick add (a custom food of 100 g
  holding the typed values) stays a quick add. OFF and FDC products are entries with name, brand and snapshot, no food.
- **Weights**: `weight_log.json` (JSON only; ONT's CSV export has none), several on a date → the last. A date where you
  have a different weight is a clash; the same weight is not.
- **Activities**: ONT's minutes and kcal (`userKcal` if edited, else `burnedKcal`) are kept. ONT uses Compendium codes,
  partly from the 2011 edition where some codes meant something else (02080 rowing machine = "ski machine" in 2024),
  so its code is used when the 2024 activity of that code starts with the same word; otherwise the 2024 activity
  sharing most words with ONT's name (closest MET on a tie), else a general one per ONT type. ONT's custom activity
  (99999, kcal only) becomes 02060 with 1 minute. The note says `ONT: <name> (<description>)`.
- **Profile**: ONT does not export height, birthday, sex or PAL. The dry run shows the last daily goal from
  `user_tracked_day.json`, `goal_settings.json` (kcal adjustment, macro split) and the last weight, for reference.
- **Idempotent**: every imported entry, activity, food and weigh-in is recorded in `imported_items` (source, kind, ONT id
  or the weigh-in's date → row);
  importing again skips them, also those you deleted since (they don't come back; a deleted food is made again only when
  a new entry needs it). SQLite gives a new row the id of the last one once that is deleted, so a recorded row counts as
  the import's only if it was made before it was recorded (`created_at`, `imported_at`; an activity: if its note
  starts with "ONT: ", as notes never change; one of yours with such a note and such an id is taken for the import's). Else it is one of yours: its date clashes like any other of yours, and a
  food of yours is never taken for ONT's. Intakes with a blank id get one from a hash of their
  fields, as ONT does. Not imported: tracked-day totals, favourites, activity templates, photos.
- `node server/import-ont/fixture-zip.ts json out.zip` writes the fixture as a zip to try it in the app.
