# Client code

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
  `kept-setting.ts` (a setting the whole app shows, kept on this device for the next start: the units, the theme, the
  rest timer, how often the waist is asked for),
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
  with its icon, in a form, card or page), `Hint` (a calm note, not an error), `ConfirmDialog` (asks before a button deletes something),
  `LineChart`.
- `client/testing/` — the client tests' helpers: `test-api.ts` (the real API with an in-memory database),
  `test-foods.ts`, `test-skills.ts`, `test-setup.ts`, `test-requests.ts`, `test-caches.ts` (see Tests in [Code](code.md)).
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
    you own), `GymsCard` (the gyms you boulder in and their colours), both an `ArchivableCard` (a list whose rows are archived and
    restored, with a form in place), `ExerciseInfo`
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
  `AmountStep` (amount, portion, meal, preview), `typed-amount.ts` (an amount as typed and the choice it stands for, for
  it and `ItemRows`), `ComboStep` (logging a combo), `FoodForm` (own food / correction),
  `FoodsPage` (tabs) with `RecipesPanel` and `CombosPanel`, both with an `ItemsEditor` (name, foods, favourite, and what
  is sent when), `ItemRows` (foods with amounts in recipes and combos, and the picker), `ArchiveButtons` (archive, restore
  and delete in an editor), `MealNamesCard`, `diary-types.ts` (the API's shapes).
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
