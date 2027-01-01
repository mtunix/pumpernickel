# Diary

- A day has four meals, stored by key (`breakfast`, `lunch`, `dinner`, `snacks`); their names can be changed under
  More → Settings → Meal names (`meal_names`, not part of the profile versions, so renaming changes no day).
- **Your foods** (`foods`): own foods (from a label, per 100 g or ml, kcal needed, the rest optional = unknown), and
  copies of reference foods. Logging a BLS/USDA/OFF food the first time copies it (name, brand, unit, nutrients, its
  USDA household measures and OFF serving and package as portions, its barcode, its alcohol for the kcal check); later logs use the copy, taken out of
  the archive if it is in it. A log, recipe or combo that is refused makes no copy and restores none. Editing a copy
  is your correction; imports never touch it. Foods have portions ("1 Scheibe = 40 g") and barcodes (with or without
  leading zeros is the same code; a barcode belongs to one food, and one that an archived food has is refused saying so). A food that was logged is archived instead of
  deleted; archived foods are left out of the search and the barcode lookup and can be restored.
- A copy's alcohol (`foods.alcohol`, g per 100) is only for the check of its kcal (`kcalMismatch`, see Food data): most of a
  wine's come from it. It is not shown and stays when the copy is edited; a recipe has its ingredients' share, worked out
  as its nutrients are. Own foods have none. Copies from before it was kept get it when the server starts, from
  `foods.db` (`server/diary/alcohol.ts`), and their recipes with them; one not in there stays as it is, and so
  does one corrected for the missing alcohol (its kcal fit only without it).
- **Entries** (`diary_entries`): date, meal, food (none for a quick add), name, amount in g/ml or a count of a portion,
  and a snapshot of the nutrients of that amount. Changing the food later never changes a logged day; changing an
  entry's amount scales its own snapshot. Unknown nutrients count as 0 in the totals.
- An **amount** is more than 0 and at most 100,000 g or ml (`maxAmount`, `shared/diary/rules.ts`), also one worked out
  from portions (portion × count): of an entry and of a recipe's or combo's items. The app's amount fields say so and
  send nothing more, the server refuses it (400). An entry stored above it before is still shown, moved to another
  meal (the app sends an amount only when it was changed), copied with its meal or day (the copy is the snapshot) and
  deleted; it can't become part of a combo.
- Search group **Yours**: your foods whose name or brand contain all query words (folded like the food search), most
  logged first, then most recently logged. A copy they don't find or that is beyond the limit stands in place of its
  reference food in the other groups (food-data.md). From the add sheet (`?meal=&date=`) they are ranked for that meal first,
  like the suggestions (foods not logged in the last 60 days after the others, by use). A recipe there is marked as
  one: a pot beside its name and "Recipe" as its second line. The barcode lookup asks your foods before `foods.db`.
- **Suggestions** before typing (`server/diary/suggest.ts`, pure functions over the last 60 days of entries):
  - **Suggested**: foods ranked by how likely they are next in that meal. Each entry in the meal counts, halved every
    14 days back; a food's latest entry in another meal adds 0.15 of that (once, so a daily coffee doesn't flood lunch);
    foods that were in this meal on days with a food already logged in it today get 0.5 of that day's weight on top
    ("rice → stew"). Foods already in the meal that day are left out. Replayed over the diary 8 Nov–10 Dec, the food
    logged next was in the top 5 for 66/118 breakfast entries (before: 57), lunch 27/88 (21), dinner 24/113 (22),
    snacks 25/87 (16); almost half of dinner entries are foods never logged before.
  - **One tap**: a suggested food logged with the same amount the last 3 times in that meal ("steady") gets a
    "+ 200 ml" button: logged at once, the sheet stays open, the suggestions are asked again.
  - **Your usual breakfast**: foods logged in the meal on at least half of the days it was logged in the 4 weeks before
    (and at least 4 days), each with the amount taken most often, all ticked; one button logs the ticked ones. Shown
    only with at least two left that aren't logged that day, and not when a suggested combo has exactly those foods.
  - Favourites and combos as before.
  
  A food you logged before starts with the amount of its last entry in that meal (else of its last entry anywhere); a
  product with its serving; else 100 g/ml. An amount logged in a portion is offered with
  what the portion weighs now, as that is what gets logged: 2 slices logged at 40 g each are offered as 100 g once a
  slice weighs 50 g. One in a portion the food no longer has (renamed or removed) is offered in g/ml, as heavy as it
  was. So everywhere a food is offered: the suggestions with their "+", the usual foods, the search, and offline by
  your foods as last loaded (`offered` in `shared/diary/rules.ts`). The entries logged before stay as they are.
- Copy a meal (into the same or another meal) or a whole day from another date; the copies keep the snapshots.
- **Day complete** (`day_status`) marks a day as fully logged (for the adaptive TDEE; `completeDates` in
  `server/diary/diary.ts`). A day with diary entries is marked complete automatically once it is over (the server
  checks at start and once a minute, local time, `completePastDays`), unless it already has a mark either way:
  switching it off after the day ended keeps it incomplete; switching it off today only takes the mark back, so it is
  still completed after midnight. Days with nothing logged stay "nothing logged".
- Today: each meal with its entries (amount, kcal, "P · C · F g"), meal kcal and macros and "+" (opens the add sheet), tap an entry to
  change amount/portion/meal or delete it, "Copy from yesterday" on an empty meal, "Copy whole day from yesterday" on an
  empty day (each only when yesterday has something to copy: `copyable` in the day's answer, its meals' keys), the "Day complete" switch. The numbers above reload after every change.
- The add sheet (full screen): search (250 ms debounce) with Yours, Generic (BLS) in Germany or Generic (USDA) in its six countries, Products in <food
  country> (e.g. "Products in Germany"), and a collapsed
  "Other countries" list that asks the live OFF search only when opened; then the amount (g/ml or a portion, live kcal
  and macros, meal preselected, a warning when kcal don't fit the macros). Also Quick add (name + kcal, macros optional)
  and Create food. The common path: + on a meal → 3 letters → tap the food → Add.
- More → Foods: tabs Foods, Recipes, Combos. Foods: your foods, copies and recipes (Active / Archived), search, edit
  nutrients, portions, barcodes, favourite; archive, restore, delete (only foods never logged and in no recipe or combo;
  tapping a recipe opens it under Recipes).
- **Recipes**: a food of kind `recipe` plus its ingredients (`recipe_ingredients`: food, amount in that food's unit,
  position; a portion name + count only says how it was entered). Ingredients are picked with the same search; a BLS/USDA/OFF
  food is copied into your foods as when logging it. An ingredient can't be a recipe itself (one level, kept simple).
  Optional cooked weight and number of portions (`foods.recipe_weight`, `foods.recipe_portions`):
  - per 100 g = Σ ingredient nutrients ÷ (cooked weight, else Σ raw amounts; ml count as g) × 100. A nutrient is unknown
    only when no ingredient knows it; otherwise unknown ones count as 0 (as in the day totals).
  - with portions, the recipe has one portion "Portion" = weight ÷ portions.
  - The values are worked out again and stored on the foods row whenever the recipe is saved and whenever one of its
    ingredients is changed (`server/diary/recipe-nutrients.ts`), so a recipe is searched ("Yours"), suggested and logged
    like any food. Logged entries keep their snapshot. Nutrients typed into a recipe by hand are overwritten.
- **Combos** (`combos`, `combo_items`: food, amount, portion name + count, position): several foods logged with one tap.
  Made under More → Foods → Combos or with "Save as combo" under a meal on Today (its foods with their amounts; quick adds
  are left out). In the add sheet they show as "Combos" after Yours when searching (name or a food in it), and before
  typing: favourites, combos logged in the last 30 days (that meal first, then most recent), then new ones (made in the last 30 days).
  Picking one lists its foods with editable amounts and a tick each → one entry per ticked food, marked with
  `diary_entries.combo_id` (a combo counts as used once per meal and date). Deleting a combo keeps the entries.
- A food that is an ingredient or in a combo is archived instead of deleted, like a logged one; recipes and combos keep
  working with archived foods.

API: `GET /api/days/:date/diary` (meals with entries and totals, day totals, complete), `POST /api/days/:date/diary`
(`{ meal, foodId | refId, amount | portionName + portionCount }` or `{ meal, quick: { name, nutrients } }`),
`PUT/DELETE /api/diary/:id`, `POST /api/days/:date/diary/copy` (`{ from, meal?, toMeal? }`),
`GET/PUT /api/days/:date/status`, `GET /api/diary/suggestions?meal=&date=`, `GET/PUT /api/meals`,
`GET/POST /api/your-foods` (`?q=`, `?archived=1`), `GET/PUT/DELETE /api/your-foods/:id` (PUT takes only the fields to
change; DELETE answers `{ archived: true }` for a food that was logged or is in a recipe or combo), `GET /api/export-diary.csv`.
A `:date` that is no date (`isDate`) is 400 on all of them, also to read; a `foodId` or `comboId` that is not a number
(or its digits) is no food's or combo's; `PUT /api/meals` takes a list (`[{ key, name }]`), anything else is 400.
Recipes: `GET/POST /api/recipes` (`{ name, cookedWeight?, servings?, favourite?, ingredients: [{ foodId | refId, amount |
portionName + portionCount }] }`), `GET/PUT /api/recipes/:id` (archive and delete via `/api/your-foods/:id`).
Combos: `GET/POST /api/combos` (`{ name, items }` or `{ name, from: { date, meal } }`), `GET /api/combos/suggestions?meal=&date=`,
`GET/PUT/DELETE /api/combos/:id`, `POST /api/days/:date/diary/combo` (`{ comboId, meal, items?: [{ foodId, amount,
portionName?, portionCount? }] }`).
