# How Pumpernickel works

The reference for contributors: what the app counts and how, every screen's behaviour, the API, the food data
pipeline and a map of the code. For installing and running it, see the [README](../README.md) and
[self-hosting.md](self-hosting.md).

## How it counts

- An exercise can belong to several muscle groups. Every done set counts fully for each of its groups
  (5 sets of push-ups = 5 for Chest and 5 for Triceps).
- Sessions such as bouldering or light hangs are planned as `1` set, so one session counts as 1.
- The Training screen starts with
  one line for the date, "Today" and "4 / 6" (under it on a holiday's dates its tag, see Holidays), over a segment per
  exercise. Then one exercise on top ("Up next" in
  the card): the first one still to do (optional ones last), or the one tapped in "Later today". Its card shows the
  target and notes in one line (and "Kept apart from your usual Dips" for a session kept apart), the setting,
  "0 / 1–2 sets · Last time …", a tile per planned set (today's values over
  "was" last time's; sets over the lower end of "5–6" dashed), the hint in one line (tap for all of it), the next set
  with − and + (reps by 1, seconds by 5, kg by 1 below 10 kg and 2.5 from there, lb by 1 below 20 lb and 5 from there, `loadStep` in `shared/units.ts`; one amount sits beside the
  button, more get a labelled row) and one "Log set 3 · 12 × 20 kg" button; Skip at the top, Undo set and Details (the
  done sets' fields, adding a setting) under it. An exercise logged there stays on top once done ("Just done"), with
  "Next: …" to go on. The others are 44 px lines in one card: "Later today" (tap to bring up; exercises without reps
  to note log a set with +), "Done · 4" (sets on the right; tap to open it in place, Fold closes it; skipped ones with
  Undo skip) and "Add an extra" (a sheet from the bottom: filter, one tap adds it). Then effort (rows without a header, a one-line note) and "This week" (one row per
  group with its bar, the 3 furthest behind; "All 12" shows all with scale and legend).
- A week runs Monday to Sunday. The weekly aim per muscle group is 8–12 sets (the "goldilocks" zone,
  `weeklyZone` in `client/training/sets.ts`): the week card shows "6 / 8" and marks 8–12 as in the zone, 13+ as above it.
  It lists the three groups furthest behind ("1 of 12 groups at 8+ sets"); "All 12 muscle groups" shows the rest.
  Its bars run 0–14 with a scale on top: done sets solid, planned ones striped, the 8–12 zone shaded and a line at 8.
  Planned are the sets still to do of each day's required, not skipped entries from today to Sunday (the lower end of
  "5–6", less the sets done that day), by the plan of each date, a holiday's on its dates (`GET /api/weeks/:date`,
  from `?from`, else the date).
- The day's "x of y done" leaves out optional exercises until they are done, and skipped ones. A planned exercise
  without done sets can be skipped on purpose for that date (and the skip undone).
- The week card also shows "+N planned": sets of required, not skipped plan entries from today to Sunday that are
  not done yet (from the lower end of "5–6").
- Reps and kg per set: each exercise says what Today asks for per set (More → Exercises → "Per set, log": just the
  set, reps, seconds, reps + kg, seconds + kg, reps + bands, seconds + bands; `exercises.track` =
  `sets`/`amount`/`weighted`/`bands` plus `measure`; bands per set: see Bands). Tracked
  exercises list their done sets with fields and a next set filled in from the set before it today, else the same set
  last time (or its last set), else the planned reps if they are one number (`suggestedSet` in `client/training/sets.ts`); +
  "Log set" logs it as it stands. The card shows "Last time, Tue 17 Nov: 3, 3 × 25 kg" (the last earlier date with
  details, `previous` in `GET /api/days/:date`; on holiday, see Holidays). Done sets are corrected under "Details"; untracked exercises can still
  note them there.
  Fields are text with a numeric keyboard and take a decimal comma; they save while typing (0.8 s after the last key,
  at once when a field is left, the day changes or the page closes) and what is no number is marked, not saved.
  The server keeps details only for done sets (later writes for a set taken back are dropped), removes a set's
  details when both are emptied, and refuses non-whole reps (0–9,999) and kg outside −500–1,000; the fields mark
  those too. Taking a set back drops its details. These rules are `shared/training/rules.ts`, used by the server, the
  Training screen and the offline writes (`client/offline/writes.ts`) alike. Seconds (holds)
  are stored in the reps field. When `track` was added, exercises with reps or kg noted before got `amount`/`weighted`.
- Easier variation: a tracked exercise can name one each set ends with (More → Exercises → "then easier", e.g. pistol
  squats then "Box pistols"; `exercises.easier`, NULL = none). Today then asks per set for both, "4 + 4"
  (`set_details.easier_reps`, sent as `easierReps`), suggests both, and shows "4 + 4, 4 + 3 reps". It is still one set
  for the muscle groups. In records more reps of the exercise itself win; the easier reps only break a tie ("+1 easier
  rep"). The CSV has the variation and its reps as two extra columns; milestones have no easier reps.
- Reps in the time: a held exercise can count the reps done within each set's seconds (side plank hip dips; More →
  Exercises → "seconds + reps in that time", `exercises.counts_reps`). Today asks per set for seconds and reps
  (`set_details.timed_reps`, sent as `timedReps`), suggests both and shows "12 in 45 s, 10 in 40 s". In records more
  reps win, the seconds break a tie; History charts the most reps within a set. CSV: the column "reps in the time"
  (before "bands").
- Each day can have a note.
- **Effort (RPE)**: once sets are done, Training asks how hard the day felt, session RPE 1–10 (tapping the chosen
  number again clears it). Exercises with "Own effort" (More → Exercises; bouldering is marked when the column is
  added) get a row of their own, all others share one (`day_efforts`, `exercise_id` 0 = the rest; PUT/DELETE
  `/api/days/:date/efforts/:exerciseId`, queued offline). "Last time" shows the effort that applied to the exercise,
  the History's training days show the day's highest effort in their square, an exercise's sessions list theirs.
- **Next step** (`client/training/progression.ts`, double progression): for tracked exercises the planned reps' range ("4–8",
  "10 s") is held against last time's sets. Every set at the top → "go up to 40.5 kg" (+2.5 kg, +1 kg under 10 kg;
  "Use 40.5 kg" fills the next set), with bands → the next bands up ("go up to Red + Blue (18–39 kg)", "Use Red +
  Blue" picks them for the next set; see Bands), or a harder variation without kg (with a nudge when 4+ above the
  plan); a set below the bottom → stay at that weight (or those bands); in the range → one more rep. Top reached at
  RPE 9+ → repeat once more. No hint for reps text without a leading number ("hold", "~10 min").
- **% of body weight**: exercises with "kg added to body weight" (weighted ones; pull-ups, hangs, lock-offs, dips are
  marked when the column is added, `exercises.bodyweight`) show sets as (body + kg) / body, with the 7-day average
  weight of the set's date (`bodyKg` in the day, last time, the record, sessions and records): on Today's "Last time"
  and "Best" lines and the next-step hint, in Records, and as a "% body weight" switch of the History chart.
- **Hang timer** (Timer on cards of holds, of exercises with a saved timer, or with "10 s on / 20 s off" in the plan;
  `client/training/HangTimer.tsx`, `client/training/timer.ts`): get ready 5 s, hang (counting down, or up until "Done" when the hang is
  empty), off between the hangs of a set, rest between sets; beeps for the last 3 s before a hang and at its start and
  end, vibrates, keeps the screen on (Wake Lock). "Let go" ends a hang early. Each finished set is logged (with the
  seconds held when a set is one hang, and the next set's kg or bands, "with Red + Blue" under the clock); it stops
  after the planned sets. Its settings start from
  the plan's reps ("10 s, 3 min rest"; "~10 min, 10 s on / 20 s off" → 20 hangs) and are saved with the exercise
  (`exercises.timer`, JSON) once changed under Settings.
- **New exercise** (More → Exercises): `POST /api/exercises` with `name` (trimmed; blank: 400 "Give the exercise a
  name.") and `groupIds` (the muscle groups it trains, a list of ids, empty for none; anything else is 400, as `PUT
  /api/exercises/:id` answers it). It is made in one transaction with its groups: one that can't be linked (no group
  of that id, another person's) is 400, nothing written. It starts logged as a count of sets.
- **Copy** (More → Exercises, copy icon): a new exercise under the name given with the same groups, per-set logging,
  easier variation, activity and minutes, body weight, own effort and timer; not its plan entries, sets or milestones
  (`POST /api/exercises/:id/copy`).
- **Bands** (More → Exercises → Bands, after the muscle groups; `bands` table, `server/training/bands.ts`,
  `client/training/exercises/BandsCard.tsx`): the resistance bands you own, what makes an exercise harder without kg.
  Each has a name (trimmed, 1–40 characters, unique per person like an exercise's), a colour (yellow, orange, red,
  green, blue, purple, black or grey), the range printed on it (`min_kg`–`max_kg`: the pull grows as it stretches;
  above 0 and up to 1,000 kg, the lower end not above the upper; one value printed: both the same, "To" left empty)
  and how many of it you have (`owned`, 1–4). The list shows a swatch, the name, the range in the units shown
  ("7–16 kg", "15–35 lb"; typed in lb it is stored as the exact kg) and "× 2" for more than one, by the middle of the
  range ((min + max) / 2), then by name. The swatch is the band's own colour in every theme and mode, outlined in the text
  colour at 60 % so it stands off the card at least 3:1 (a black band in dark mode, a yellow one in light mode;
  `client/themes/themes.test.ts`). Choosing a colour names a band still unnamed after it. Added and changed in a
  form in place; Save stays off until it is a band (`isBand` in `shared/training/bands.ts`, which the server checks
  too, as the table's checks do). Bands are never deleted: one is archived (and restored), so the sets done with it
  keep it. `GET /api/bands` (archived ones too, `archived: true`), `POST /api/bands` (`archived` left out: no) and
  `PUT /api/bands/:id` (the whole band, `archived` included: false restores it) send and answer
  `{ id, name, colour, minKg, maxKg, owned, archived }` (kg); a band that is none (a field missing or of another kind)
  is 400, nothing written, a name another of your bands has is 400 "This name is already taken.", and a band that
  isn't yours or no band's id is 404. Band writes need a connection (not queued offline).
  - **Bands per set**: an exercise whose "Per set, log" is "reps + bands" or "seconds (+ reps in that time) + bands"
    (`track` `bands`) is done with bands instead of kg: Today asks per set for the reps (or seconds) and the bands
    used, picked as chips (swatch and name) of the bands not archived (`client/training/day/BandPicker.tsx`). A tap adds
    one more of a band while you have more of it (`owned`) and the set has fewer than 3, else takes that band off; the
    combination shows with its range, the sums of its bands' ends ("Red + Blue · 18–39 kg": red 7–16 + blue 11–23; two
    reds 14–32; `combinationRange` in `shared/training/bands.ts`), in the units shown. The next set is filled in as kg
    are (`suggestedSet`), its bands only while they can still be picked (none archived since, no more than owned). Done
    sets, "Last time", Best and the Done line show the bands where kg would be, by name ("12, 10 × Red + Blue",
    "12 × Red, 10 × Red + Red"; tiles: the swatches); a band this phone doesn't know is "Band 3". Training loads
    `GET /api/bands` (archived ones too), so it shows them offline once loaded; done sets' bands are corrected under
    "Details". A detail carries `bands`: the band ids, sorted ascending, a band used twice twice (`[3, 3, 5]`), null for
    none (stored as `set_details.bands` text `'3,3,5'`, NULL). Sent in any order, they are stored sorted; an empty list
    is none; a detail with only bands is kept, like one with only kg. The server refuses (400 "A set's bands are up to 3
    of your bands, each at most as often as you have it.", nothing written) anything but 0–3 whole ids above 0, an id
    that is not one of your bands, and a band used more often than you have it; archived bands are taken (a set noted
    offline before one was archived is not lost). Today asks an exercise with kg for no bands and one with bands for no
    kg; what a set already holds stays (the API takes both in one set). The day, "last time", the record (`best`), the
    sessions and `/api/records` carry `bands` like `weightKg` (milestones: null, they have no bands). Changing `track`
    changes no set (kg and bands noted stay).
  - **Strength**: a combination's strength is the sum of its bands' middles ((min + max) / 2; red 7–16 + blue 11–23 =
    11.5 + 17 = 28.5, two reds 23), ties broken by the sum of their upper ends (39 against 32), both rounded to the mg
    so ranges typed in lb tie as they do on paper (5 + 5–20 lb and 10–25 lb), never shown as one value
    (`combinationStrength` in `shared/training/bands.ts`). No bands, or a band the list doesn't know, count as 0,
    like no kg. Records rank sets by it (see Records & milestones), from the bands as they are now, archived ones too:
    changing a band's range ranks the sets done with it anew. Records show the bands ("6 × Red + Blue", "Red + Red →
    Red + Blue since 20 Nov"); Today's trophy and "New best" rank with the bands Training loaded. History charts an
    exercise with bands by each session's best set: the middle of its bands' range as the line and dots, the range
    shaded ("Strongest bands per session (kg)", "Range of the bands: 18–39 kg"), the bands by name in the tooltip;
    its sessions list them ("12 × Red, 8 × Red + Blue"). The CSV names them in its last column ("Red + Blue").
  - **Going up** (`bandLadder`, `nextCombination` in `shared/training/bands.ts`): the ladder is every combination of 1
    to 3 of the bands not archived, each at most as often as owned, by strength (then upper ends, then fewer bands).
    With yellow 3–7 (one), red 7–16 (two) and blue 11–23 (one): yellow 5, red 11.5, yellow + red 16.5, blue 17, yellow
    + blue 22, red + red 23, … red + red + blue 40. The next step's bands are those of last time's strongest set, as
    kg take the heaviest; every set at the top → the first rung stronger than those ("go up to Red + Blue (18–39
    kg)", a tie is no step up; archived bands of last time count, the step is onto bands not archived); a set below
    the bottom → "stay at Red + Blue"; at the strongest bands you have → a harder setting when the exercise has one,
    else "with your strongest bands: try a harder variation". No bands last time (or none the list knows) → as
    without kg.
- **Weekly volume** (top of More → Plan, `client/training/plan/plan-volume.ts`): the plan's sets per muscle group (required entries
  at the lower end of "5–6", optional ones apart) against 8–12. Groups below get up to 3 of your exercises that train
  them (those that push no group above 12 first, then ones not planned yet), each addable to a day with the missing
  sets (at most 4) and the reps it is planned with elsewhere; groups above list where their sets come from.
- **Plans over time** (top of More → Plan, `plans` table, `server/training/plan.ts`): a plan applies from its start
  date until the day before the next one starts (no end date stored, so no gaps or overlaps); the first plan also
  covers the days before it. "New plan" starts one after the last, as a copy of it, with an optional note (why it
  changed); edit only what differs. Each day (Today, past days, the week's "+N planned", next-step hints, the timer)
  uses the plan of its date, so earlier days keep what they were planned with. Ended plans are shown read-only;
  the current and later ones can be edited (start date between its neighbours, note). Only the last plan can be
  deleted (the one before then goes on). `GET /api/plans`, `POST/PUT/DELETE /api/plans/:id`; `GET /api/plan?plan=`
  and `POST /api/plan` with `planId` (both default to the plan of today). Entries have `minutes` (in all, or null; see
  Minutes in all under Body & energy): `POST` without it is none, `PUT` without it keeps them, 400 for anything but
  null or a number above 0 up to 1,440. `POST` and `PUT /api/plan/:id` take the whole entry (`weekday` 1–7,
  `exerciseId`, `sets`, `reps` and `notes` as text, `optional` true or false or left out): a field missing or of
  another kind is 400, nothing written. `PUT /api/plan/:id` of no entry of yours (another person's, a deleted one,
  no entry's id) is 404 "There is no such plan entry.", nothing written; `DELETE /api/plan/:id` answers 204 either
  way, as the other deletes of the training do (asked again, it is gone all the same). On first start the existing
  plan became plan 1, starting on the first logged day.
- **Holidays** (`plans` rows of `kind` `holiday`, `server/training/plan.ts`): a few weeks away with other kit (no harness,
  no weights) that leave the usual plans alone. A holiday has a first and a last day (`starts_on`, `ends_on`, both
  included; a usual plan has `kind` `usual` and no `ends_on`) and a week of its own. On its dates it is the plan of the
  date everywhere a usual plan would be (Today, past days, the week's "+N planned", the planned activity and From
  training, the training days that supplements and reminders go by); outside them the usual plans go on as if it
  weren't there, from the day after it ends by themselves. A usual plan that starts within a holiday applies from the
  day after it (holiday 23 Dec – 3 Jan, a new plan from 1 Jan: 1–3 Jan are the holiday's, 4 Jan the new plan's). A new
  holiday starts as a copy of the usual plan in force on its first day (entries, order, minutes in all, optional); edit
  only what differs. Holidays never overlap: 409 "It overlaps your holiday 2026-12-23 – 2027-01-03." (checked in the
  write's transaction: on PostgreSQL two added or moved at the same moment could still both pass). Their dates can
  change at any time, to past days too (a holiday noted late applies to the days already logged; back early: move the
  end). One is deleted only while it has not ended (its last day included; after: 409): its days then follow the usual
  plan again; an ended one stays, as ended plans do. The plans over time leave holidays out: `GET /api/plans` lists only
  the usual plans, "New plan" starts after the last usual one as a copy of it, a holiday's id in
  `PUT/DELETE /api/plans/:id` is 404, and a starter template goes into the usual plan of today, also during a holiday.
  `GET /api/holidays` (by start), `POST /api/holidays` and `PUT /api/holidays/:id` (the whole holiday) take
  `{ startsOn, endsOn, note }` (`note` left out: none; trimmed) and answer `{ id, startsOn, endsOn, note, apart }`
  (`apart`: the ids of the exercises it keeps apart, ascending): a day missing or no date, an end before the start or
  a note that isn't text is 400, nothing written; `DELETE /api/holidays/:id` answers 204; another person's or no
  holiday's id is 404. Its entries are a plan's, with its id as `planId` (`GET /api/plan?plan=`, `POST /api/plan`,
  `PUT`/`DELETE /api/plan/:id`, a day's order); without one, `GET` and `POST /api/plan` use the holiday while one is on
  today. Holiday writes need a connection (not queued offline).
  - **Done differently here** (`kept_apart`: a holiday's plan and an exercise): an exercise done another way on a
    holiday (dips without kg) is kept apart from the usual progression there, its sessions on the holiday's dates. One
    switch per exercise and holiday, not per entry: `PUT /api/holidays/:id/apart/:exerciseId` keeps it apart,
    `DELETE` no longer; both answer 204, asked again too; another person's or no holiday's id (a usual plan's too) or
    exercise's is 404; an archived exercise may be. The holiday's entries say it (`apart`, true on every entry of an
    exercise it keeps apart, dips on Wednesday and Saturday; a usual plan's entries: false); entry writes don't take
    it. It is the holiday's, not its entries': with the exercise's entries deleted, changed to another exercise or gone
    when it is archived, the sessions logged stay apart. A new holiday starts with none kept apart; deleting it or the
    exercise (for good) deletes the switch.
  - **Last time of a session kept apart**: a session (an exercise on a date) is kept apart when the date lies in a
    holiday that keeps that exercise apart, whatever the weekday and whether the holiday still plans it (an extra of
    dips on holiday too; an exercise it doesn't keep apart counts as usual). Worked out each time from the holiday's
    dates and switches, never stored per session: when they change, its sessions follow (dips logged on 23 Dec before
    the holiday from 23 Dec was noted are kept apart once it is). It changes one thing: which earlier session is "Last
    time" (`previous` in `GET /api/days/:date`), and with it the next-step hint, the next set filled in and the hang
    timer's start. A session kept apart goes on from the last one kept apart, of this holiday or an earlier one; every
    other session skips them. Dips at 20 kg on 20 Dec, on holiday at 0 kg on 23 Dec: Last time on 30 Dec (holiday) is
    23 Dec, on 23 Dec none, back home on 6 Jan 20 Dec, also once the holiday's dips entries are deleted, changed or
    archived away; pistols done as at home on 23 Dec are Last time on 6 Jan. Everything else counts them as any
    session: weekly sets, activity kcal, training days, History and records. `GET /api/days/:date` sends `holiday`
    (`{ id, startsOn, endsOn, note, apart }` of the holiday the date lies in, or null) and with each entry `apart` (true
    for a session kept apart).
  - **On the Plan page** (More → Plan, `client/training/plan/PlanPage.tsx`, the holidays' cards `HolidayCards.tsx`): a
    **Holidays** card under the plans lists them, the latest first, as "23 Dec 2026 – 3 Jan 2027 · Lanzarote", the one
    on today marked Now. "New holiday" asks for the first and last day (from today, to 13 days later; the end follows
    the start until the end is changed itself, and stays while the start is cleared) and an optional note: "Starts as a
    copy of your plan of 23 Dec 2026". A tap shows a holiday: its week in the editor of a plan (entries, order, the
    weekly volume; an empty week has no starter plans, those are for an empty usual plan of today), under a card
    "Holiday 23 Dec 2026 – 3 Jan 2027" with its dates and note (each change sent as the whole holiday; a refused one
    says why and goes back), the exercises it keeps apart ("Kept apart", by name, archived ones and ones no longer in
    its week too, each the label of its switch; "Keep apart" adds one of its week's not apart yet) and Delete while it
    has not ended ("Its days follow your usual plan again, and its kept-apart sessions count as usual again."). The
    plans card folds meanwhile to the plan of today, with "Show plan". The page opens on the holiday on today while one
    is on, else on the plan of today. Each entry of a holiday has the switch **Done differently here** (described by
    "Its sets aren't 'Last time' for your usual plan; the hint follows earlier holiday sessions."), which keeps its
    exercise apart (`PUT`) or no longer (`DELETE`); those entries are tagged "kept apart". A switch's change (here or
    in the list) shows at once on every entry of it and in the list, and goes back when refused or offline, saying
    why. A usual plan's entries have no switch, and an entry's own writes never send `apart`. An ended holiday keeps
    its week as it was, read-only (its entries, their switches, order, adding and removing; the server would take the
    writes, as for ended plans), but its dates, note and what it keeps apart still change: dates picked wrong, a
    holiday added afterwards to keep last week's dips apart. Delete is gone (the server answers 409). English (US) says
    vacation.
  - **On Training**: under the date line a tag says "Holiday 23 Dec 2026 – 3 Jan 2027" on its dates (as text, for
    touch and screen readers too; its dates as on the Plan page), from the day's `holiday`; a session kept apart says
    "Kept apart from your usual Dips" in the line with its target and notes (its Last time, hint, next set and timer
    are the server's `previous`, nothing else changes). A rest day on a holiday names the next day of the holiday's
    week ("Next: Friday, …"), from that week alone: its last day isn't checked, so a rest day near its end can name a
    weekday after it, when the usual plan applies again; a holiday whose week has no entries plans nothing ("Nothing
    planned.", not "No plan yet").
- **Order within a day** (Plan page, up/down arrows on each entry of a day with more than one): Today lists a day's
  exercises in that order. `plan_entries.position` (existing entries got their old order, by id); new entries and
  entries moved to another weekday go to the end of the day; a new plan or holiday copies the order.
  `PUT /api/plans/:id/days/:weekday/order` with `entryIds` (each of the day's entries once, first to last).
- Exercises are archived instead of deleted: an archived exercise leaves the plan of today and later ones, and the
  holidays not ended yet (earlier plans and ended holidays keep it), and the pickers, its logged sets
  stay (and count). The plan of today holds its earlier days too: they lose the entry as well (its planned sets, and
  its minutes in all, so their done sets count with the exercise's minutes per set again); start a new plan first to
  keep those days as they were. It can be restored; only archived exercises can be deleted for good. More → Exercises lists
  both A–Z (case-insensitive), like the extras picker.
- More → Data: `/api/export.json` (your data, every table of it: training and nutrition, waist, supplements and their days, reminder
  settings and sent reminders, your settings as `app_settings`, `imported_items`; without `user_id`; not the `idempotency_keys`
  cache, the users or the instance's settings), `/api/export.csv` (one row per done set; its last column "bands"
  names the set's bands, "Red + Blue", empty for none) and `/api/export-diary.csv` (one row per diary entry).
- History: sets per muscle group for the last 8 weeks, training days, and per exercise the sessions with a chart
  (for an exercise with bands the strongest bands with their range, see Bands; else heaviest set if any kg was noted,
  else most reps, else sets).
- **Records & milestones** (History, `server/training/records.ts`, `client/training/RecordsCard.tsx`): an exercise's personal
  record is its best set from logged sets and milestones together — the harder setting first (exercises with one), then
  the stronger bands (their strength, then their upper ends; see Bands), then heavier, then more reps (or seconds); no
  kg counts as bodyweight (0 kg), so bodyweight exercises go by reps (`beats`/`bestOf`/`newRecord` in
  `shared/training/rules.ts`, given the person's bands). Milestones have no bands: for an exercise with bands they
  count as none. `GET /api/records` lists per exercise the steps its record went up by (each day's best
  that beat everything before; the card shows the last and "+9 kg since 28 May"). Milestones are entered by hand
  (`/api/milestones` CRUD): a date and an exercise with reps/seconds and kg (e.g. a max from before the app), or just a
  note ("First 7A boulder"); they go with their exercise when it is deleted. Today: tracked cards show "Best, 28 May:
  1 × 36 kg" (`best` in `GET /api/days/:date` = the record before that date; hidden when it was set last time) and the
  day's set that beats it gets a trophy and a "New best" badge. Milestone writes need a connection (not queued offline).
- An exercise shows as done (✓) once the lower end of its planned sets is reached ("5–6" → 5).
- Extras: on the Training screen any exercise can be added to just that date ("Add extra"). It is stored only as that
  day's log entry, never in the plan, and its sets count like any other. The picker lists the exercises A–Z.
- The plan repeats every week. Changing it does not change what was logged: sets logged on a day
  still show on that day after the exercise was moved or removed from the plan.

## Screens

A bottom bar (one-handed, respects the phone's safe areas): **Today** (one card with kcal left, macros and the week,
its chevron opens the base and the nutrient limits, an exceeded limit is named while folded; then supplements, weight,
meals, activities, link to the training; on Mondays the weekly check-in), **Training** (the sets of the day, as described above),
**History** (nutrition, weight and waist charts, training), **More** (Plan, Exercises, Foods with recipes and combos,
Profile & targets with the meal names and reminders, Supplements, Data, Settings, About). The app is installable (PWA, see Code) and works offline
(see Offline).

**Units** (More → Settings, also asked in the setup): metric (default) or imperial, the `units` key of the person's settings
(`GET/PUT /api/settings`, `{ units: 'metric' | 'imperial' }`). Everything is stored metric (database, API, exports, ONT
import); only what is shown and typed converts. Imperial: body weight, goal weight, creatine water and changes per week
in lb (1 decimal), loads on sets in lb (the − / + step above, the next-step hint, last time, records, History, the hang
timer), height in feet and inches (two fields; shown as 5′ 11″), waist and neck in inches (1 decimal), macros in g per lb
(2 g/kg = 0.91 g/lb), and food amounts in oz (fl oz for foods in ml, US fluid ounce; 2 decimals): typed in oz in the
amount step and the entry sheet (g/ml can still be picked; a portion stays by name, with its weight in oz unless the
name has one: "1 cup, chopped (5.64 oz)", "1 portion (40 g)"), and shown in oz in the meals,
the one-tap buttons (the steady amount converted, e.g. "+ 8 fl oz"), the usual card, combo items, recipe ingredients,
cooked weight and portion weight. Nutrients stay per 100 g, and the own-food form takes g/ml. kcal stay kcal. A typed value is stored as its exact metric value (185 lb = 83.91458845 kg, 5′ 11″ = 180.34 cm, 3 oz =
85.05 g), so it shows as typed again; a converted profile field, recipe or combo amount left as shown keeps its stored
value. The server's
messages with weights or lengths follow the setting too (limits rounded inwards: "between 44.1 and 881.8 lb"). The
client keeps the setting in localStorage (the person's own on that device, see Accounts and sign-in, "The app"), so a
start (also offline) uses the last value known, and asks the server once per start. Conversions, unit labels, the load step and number + unit formatting are all in `shared/units.ts` (shared
with the server), the setting app-wide in `client/common/units.ts` (`useUnits`, `getUnits`). Things the user names stay as
typed: a setting's unit ("55 cm"), supplement doses (g, mg, ml), and the plan's free-text targets.

**Language & format** (More → Settings, above Units; the first question of the setup): Automatic (browser), English
(UK), English (US) or Deutsch, the `language` key of the person's settings (`GET/PUT /api/settings`, `{ language: 'auto' |
'en-GB' | 'en-US' | 'de-DE' }`, default `auto`). It decides both the texts (English for en-GB and en-US, German for
de-DE; en-US says vacation where en-GB says holiday, `client/i18n/en/us.ts`, not in the server's messages) and how
numbers, dates and times are written (Intl with that locale): en-GB "80.5 kg", "Wed 16 Dec", "20:00";
en-US "Wed, Dec 16", "8:00 PM"; de-DE "80,5 kg", "Mi., 16. Dez.", "20:00", kcal grouped "2.450" (English groups
only kcal and counts, "2,450"). Automatic takes the first of the browser's languages (`navigator.languages`) the app
has: any German → de-DE, en-US → en-US, other English → en-GB, none → en-GB. A typed number takes a decimal point or
comma in every language but no thousands separator ("1.234,5" is refused, "1.234" is 1.234), and fields are filled
without grouping. The week starts on Monday in every language. Like the units, the client keeps the setting in
localStorage (the first start offline is already in the right language) and asks the server once per start; a change
shows at once (German the first time once its texts have loaded, a moment: only the language shown is loaded). The server writes its messages (errors the app shows, reminders, default meal names, a quick add's
name, starter content) in the stored language, or with `auto` in the request's `Accept-Language` (the client always
sends the locale it shows), else en-GB; reminders, which have no request, use the stored language (`auto` → en-GB).
Starter content is added in the language of that moment and is ordinary data afterwards (never translated again);
so are meal names once changed. Food country names are shown through `Intl.DisplayNames` outside English (the
server sends English names). Not translated: food names from the databases, Compendium activity descriptions,
anything typed in, the app's name, exports (CSV headers, JSON keys) and log lines.

**Theme** (More → Settings, below Units): the app's colours, **Pumpernickel** (default; the logo's colours: paper and
cream surfaces, rye-brown text, the plate brown as the accent in light mode and kraft in dark mode, on a warm
near-black) or **Rye Field** (the same surfaces with a muted rye-field green as the accent, so done and progress stay
green). Light or dark follows the phone in both. The `theme` key of the person's settings (`GET/PUT /api/settings`,
`{ theme: string }`, a theme id: lower-case words joined by `-`, default `pumpernickel`). The server keeps any
well-formed id, as the themes live in the client only; the client shows the default for an id it has no theme for (a
theme from another build) and keeps the id. Like the units, the client keeps the setting in localStorage and asks the
server once per start; a change shows at once. Each choice shows the theme's background, accent and History ramp in
the mode the phone is in. Whatever means done, complete or success is green in every theme (the theme's `success`
colour): ticks, done exercises and sets and how much of them is done (the day's progress segments, an exercise's
ring, a supplement's ring, the weekly done bars), Just done, All taken, in the zone, new bests and records, the
day-complete switch when on, "✓ weighed in", the protein-hit tick, and Saved messages. The accent is for actions and
choices (buttons, the selected tab or option, Up next and the next set, links, macro bars, charts); the History
grid and kcal bars use the theme's ramp. Warnings stay amber (the offline banner has an amber border so it reads as a
warning on the warm backgrounds), errors red.

The open page is in the URL, so a reload, a bookmark or the phone's back button keeps it (`client/app/router.ts`, no library):
`/` Today, `/training`, `/history`, `/more`, `/more/<plan|exercises|foods|profile|supplements|data|settings|about>`,
`/more/foods/<recipes|combos>`, `/welcome` (the first-run setup, see First run); another day than today on Today and Training is `?date=YYYY-MM-DD`. Opening a page is a
new history entry; another day or Foods tab replaces it (back leaves the page instead of stepping through days). "Back"
in the header steps back to More when you came from there. The server (`server/platform/client.ts`) and the service worker answer
every such address with `index.html`; `/api/*` and missing files (e.g. an old `/assets/*.js`) stay 404.

## First run

A new database starts empty. `GET /api/setup` says whether the first-run setup is still to come (`needed`), what the
app is used for (`uses`: `{ training, nutrition }`, picked in the setup; null before) and the food data's state (as
`/api/foods/status`). `PUT /api/setup` takes `{ uses }` and `{ done: true }` (the setup finished or skipped); both are
kept in the person's settings (`uses`, `setup_done`). Once per database (the instance setting `setup_checked`), every
person who already has a profile, an exercise, a logged set, a weigh-in or a diary entry gets `setup_done` at once: an
install from before the setup existed never sees it. Data added later does not end an open setup; only finishing or skipping it does.

**With several people** each has their own setup (their `setup_done`, once: someone who finished it never sees it
again) and their own starter content (a new person starts with an empty plan of their own, like the first, and adds
the starter plans and library as their own rows). The setup's **instance step**, the food data (its import is one for
everyone), is an admin's and the instance's once: `GET /api/setup` says `instanceSteps: true` only to an admin while no
admin has finished the setup (the instance setting `instance_setup_done`, set when an admin's `PUT /api/setup` says
`done`; at start it is set for an instance whose admin finished before it existed). A member's setup has no food step,
nor an admin's once another admin finished theirs. The food country is in More → Data, an admin's (not in the setup).

Starter content (`shared/training/starter/`) is ordinary data, edited, archived or deleted like anything typed in by
hand:

- 12 muscle groups: Chest, Shoulders, Triceps, Back & lats, Biceps, Quads, Glutes, Hamstrings, Calves, Core,
  Fingers & forearms, Rotator cuff.
- A library of 46 exercises with their groups, what Today asks per set, easier variations (push-up → knee push-ups,
  pull-up → negative pull-ups), % of body weight (dips, max hangs) and the activity a set counts as: weights `02054`
  (3–4 min a set), bodyweight `02022` (2.5 min), holds and light work `02024` (2 min), bouldering `15537` (one set =
  a 90 min session, own effort).
- Five starter plans: **Full body** (Mon, Wed, Fri, gym), **Upper / lower** (Mon, Tue, Thu, Fri, gym),
  **Bodyweight at home** (Mon, Wed, Fri, a pull-up bar), **Climber** (bouldering Mon and Fri, fingers and push on Wed,
  legs, push and core on Sat) and **Build my own** (only the groups). Mostly 2–3 sets in a range of reps.

`POST /api/setup/starter` adds them in one transaction: `{ template, library }` the 12 groups, the template's
exercises (the whole library with `library: true`) and the template's days into the plan that applies today, but only
while that plan has no entries (else 409, and nothing is added); `{ exercises: [names] }` those library exercises
and the groups they train; `{ groups: true }` the 12 groups. Everything is added by name: a group or exercise of
the same name is left exactly as it is (its groups and settings too) and the plan uses it, an archived one stays out
of the plan, and asking twice changes nothing the second time.

**The setup** (`/welcome`, `client/setup/WelcomePage.tsx`): `App` asks `GET /api/setup` once per start and, while it
says `needed`, opens `/welcome` in place of the page (full screen, no bottom bar). Only a fresh answer of the server
counts: offline, with the service worker's saved copy (`X-Served-From: cache`) or on any error the app opens as usual,
so there is no loop back to the setup without a connection (`client/setup/setup-check.ts`). One question per screen,
progress dots at the top, every step can be skipped and "Skip setup" ends it (and opens Today):

1. **Welcome**: the language & format first (English (UK), English (US), Deutsch; preselected from the browser, a tap
   switches at once and saves it, see Screens), what the app does, "Get started", and "I have OpenNutriTracker data"
   (the ONT import card of More → Data). Starter content of the later steps is added in that language.
2. **What is it for?** Training and Nutrition, both ticked; kept as `uses`. It decides the steps that follow and which
   button the last one puts first. Below them the units (Metric / Imperial, see Units), saved as the setting; the
   steps after it ask in them.
3. **About you** (nutrition): sex, birth date, height, today's weight, the activity level of a day without training as
   four plain choices (mostly sitting 1.4, on your feet 1.6, physical job 1.8, very physical 2.0) and the goal (lose,
   keep, gain) with the pace as presets (lose 0.25 / 0.5 / 0.75 %, gain 0.1 / 0.25 % of body weight a week; steady
   picked). Saved through `PUT /api/profile` (from today) and `PUT /api/weights/:date` (the first weigh-in), then it
   shows the day's kcal target from `/api/energy/:date`.
4. **Your training** (training): the starter plans with a preview of the picked one's week, and "Also add the exercise
   library" (off by default). A plan that has entries already is refused with the reason.
5. **Food data** (nutrition; the instance's step: only with `instanceSteps`): the state from `/api/foods/status` in plain words and, while it runs, the food import
   the server started at its first start (its progress, as in More → Data; see Food data), else "Build now".
6. **All set**: marks the setup done on arrival; "Log your first set" (→ Training) and/or "Log your first meal" (→ Today).

Empty screens lead the way, with or without the setup: Training without any plan entries shows **No plan yet** with
"Pick a starter plan" (→ Plan) and "Build your own" (→ Exercises while there are none, else Plan); a day without
entries in a plan that has some is a **Rest day** with the next planned day ("Next: Wednesday, Romanian deadlift,
Overhead press +3"; on a holiday of the holiday's week, see Holidays). An empty plan of today shows **Start from a
template** (the five starter plans, the picked one
with its week) instead of seven empty days, and "Add exercises first" while there are none. Exercises has **Add from
library** (a centred sheet like "Add an extra": search, group filter, one tap adds and the sheet stays open; one you
have already, same name in any case, shows as added) and, without groups, "Add the 12 standard groups"; its long
explanation is folded behind "How exercises work". The "Add an extra" picker offers the library while there are no
exercises at all. Without `foods.db` the food search says where food data comes from and that your own foods,
barcodes (looked up online) and quick add work meanwhile. A new profile has no sex and goal picked; Save waits for
both (an existing profile keeps its values).

## Body & energy

- **Profile & targets** (More): sex, birth date, height, PAL, goal, macros, nutrient targets, daily base. Saving stores a
  version that applies from the chosen date (default today); a day is always computed with the version in force on it
  (or the first one for days before it), so changing the goal never rewrites the past. Until a profile exists, Today
  asks for it instead of showing numbers. Defaults: PAL 1.4, lose 0.5 % body weight per week, protein 2.0 g/kg,
  fat 0.8 g/kg, 50 % of activity kcal added, fibre ≥ 30 g, salt ≤ 6 g, sugar and saturated fat ≤ 10 % of kcal each.
  Under the pace the profile page shows what it means for today's 7-day average weight (`paceHint` in
  `client/body/ProfilePage.tsx`, with `paceKgPerWeek` and `dailyDeficit` of `shared/energy.ts`, as the day target): "0.5 %" → kg a week, kcal a day below/above the base and kg
  a month; "500 kcal" → kg and % a week. Without a weigh-in it asks for one.
- **Weight**: one weigh-in per date (again replaces it, can be deleted). The current weight on a date is the mean of
  the weigh-ins of that date and the 6 days before; under 3 weigh-ins it is marked "few data points"; with none in
  that week the last known 7-day average is used and its date shown. "Per week" compares with the 7-day average 7 days
  earlier (kg and %). History charts the weigh-ins as dots and the 7-day average as a line (last 90 days).
- **Goal weight** (optional, in the profile; it changes no target): Today shows it under the weight with the kg to go
  and two arrival dates, also in the weekly check-in (as of Sunday) and as a dashed line on the weight chart.
  - Trend: the least-squares slope of the daily 7-day averages (without creatine water) over the last 28 days (needs 14
    of them), straight on. With creatine the dates start from the weight once its water has settled.
  - Plan: the pace in the profile. A rate in % shrinks with the weight like the day target does, so it compounds
    (weeks = ln(goal ÷ current) ÷ ln(1 − rate)); a fixed kcal deficit loses the same kg each week.
  - No date when the pace leads away from the goal or would take over 5 years; "reached" once a cut is at or below
    the goal (a gain at or above it). `server/energy/goal.ts`, part of the day energy, sent as `goalWeight` in `/api/energy/:date` and `/api/check-in/:date`.
- **Weight card folds** once the date has a weigh-in and the waist was measured in the 7 days up to it: one line
  "80.2 kg ✓ weighed in 80.5 kg · waist 81 cm" (tap or the chevron opens it; a new date starts folded again). While the
  waist is still loading it counts as measured (the usual day), so a due waist opens the card once known.
- **Waist and neck** (optional, about weekly): one measurement per date (`waist`: `cm` 30–250, optional `neck_cm`
  20–80), entered on Today under the weigh-in ("Measure waist", collapsed); the line shows the last waist and its date,
  below it the neck and the body fat by the US Navy method (men: 495 / (1.0324 − 0.19077·log10(waist − neck) +
  0.15456·log10(height)) − 450, height from the profile in force on that date; women would need the hip, not tracked,
  so none). A waist without a neck uses the last neck before it (the neck changes slowly). History charts the waist
  and the body fat over the last 180 days, the body fat with error bars of ±3.5 % (the equation's standard error of
  estimate for men, Hodgdon & Beckett 1984; `LineChart`'s `error`). API: `GET /api/waist?from=&to=` (rows with `neckCm`, `bodyFatPct`),
  `GET /api/waist/:date` (`{ date, cm, neckCm, last, lastNeck, bodyFatPct }`), `PUT /api/waist/:date`
  (`{ cm, neckCm? }`), `DELETE /api/waist/:date`.
- **Daily target** = base − deficit + share × activity kcal.
  - BMR after Mifflin-St Jeor (age on that day, current weight); base = BMR × PAL. The PAL describes a day *without*
    training. With "accepted estimate" as daily base and a value entered, that value is the base instead.
  - Deficit per day = rate % × current weight × 7,700 kcal/kg ÷ 7, or a fixed kcal amount; negative when gaining.
  - Activity kcal = (MET − 1) × kg × hours (the − 1 is the resting energy already in the base).
  - Macros per kg: protein and fat from the 7-day weight, carbs fill the rest (never below 0); or a % ratio of the
    target. The resulting ratio is shown. Sugar and saturated fat limits are % of the target (4 and 9 kcal/g).
  - Weekly line: the sum of the 7 day targets (Mon–Sun, each with its own settings, weight and activities; days ahead
    use the last known weight) against what was eaten so far. A day without a target (before the first weigh-in) adds
    0 to the target sum (its `target` is null in `week.days`), but what was eaten on it still counts.
  - Eaten comes from `diaryTotals` in `server/diary/diary.ts`: the sums of the diary entries per date (see Diary).
  - All of this is put together in one place, the **day energy** (`energyDays`/`energyDay` in `server/energy/day-energy.ts`):
    a date or a range in, per date the target, eaten, left, macros, nutrient limits, base, pace and goal forecast out,
    rounded for display. Today, the weekly line, the nutrition history, the check-in and the adaptive card read it.
    The current weight, its 7-day averages and its trend come from the weight log (`server/body/weight.ts`).
  - **Adaptive TDEE** (`adaptiveTdee` in `shared/energy.ts`, used by `server/energy/adaptive.ts`): the window is the 28 days
    up to yesterday, starting no earlier than the first logged day. It needs ≥ 21 days, ≥ 80 % of them marked complete
    and ≥ 14 days with a 7-day weight average (mean of the weigh-ins of that day and the 6 before, no fallback);
    TDEE = mean intake of the complete days − slope of the least-squares line through the averages (kg/day) × 7,700.
    The averages are taken without creatine water (see Supplements & creatine).
    That TDEE already holds the window's activities, so it also gives their daily mean (`meanActivityKcal`, all days of
    the window, training and manual as the day energy counts them). It is worked out again each time it is shown
    (nothing stored). Profile & targets shows it with the base it would give and the base in use, or why there is none
    ("Needs 21 days of logging, have 9."). **Use this estimate** saves a copy of the settings in force today as a new
    version from today with daily base "accepted estimate": `adaptive_base_kcal` = the TDEE and
    `adaptive_activity_kcal` = its mean activity (both computed again on the server); **Back to formula** saves one
    with BMR × PAL. Nothing changes on its own.
  - **Adaptive base** (`adaptiveBase`) = accepted TDEE − activity share × its mean activity. The day's activities are
    still credited on top (with the share), so the usual activity is not counted twice: over a window like the
    estimate's the targets average TDEE − deficit, and a day with more activity than usual gets more. Today shows it (under the
    numbers' chevron) as "Adaptive base = 2,551 (TDEE 2,687 − 137 usual activity) − 441 deficit". Versions accepted before
    `adaptive_activity_kcal` existed have NULL there (counts as 0, the old double counting) until accepted again; the
    suggestion compares the base the estimate would give with the base in use.
- **Activities**: types and MET values from the
  [2024 Adult Compendium of Physical Activities](https://pacompendium.com/) (Herrmann SD et al., 2024 Adult Compendium
  of Physical Activities: A third update of the energy costs of human activities. J Sport Health Sci 2024;13(1):6–12).
  Its terms: free to use, also commercially; do not change MET values or combine activities with different MET levels;
  cite the website or publication. All 1,111 activities are in `server/activities/compendium-2024.json`, copied unchanged
  from the official PDF; a curated short list (`curated.ts`) comes first in the search. It has no hangboard entry,
  so hangs count as calisthenics. A manual activity is code + minutes (+ note); its kcal are a snapshot with the current
  weight of that date, so a later weigh-in does not change it. Minutes (a manual activity's, more than 0; minutes per
  set and minutes set by hand, 0 or more) are at most a day, 1440: more is refused (400), as an endless number made the
  day's target empty.
- **From training**: each exercise has an activity type and minutes per set incl. rest (Exercises page; "Not counted"
  is possible). New exercises: resistance training (02054, 3.5 MET), 3 min/set. When the columns were added to the
  existing database, these were set once: strength exercises 02054 at 3 min, exercises measured in seconds 02024
  (calisthenics, light) at 2 min, Bouldering 15537 (rock climbing, low-to-moderate, 5.8 MET; a session is mostly rest, "free boulder" 15534 at 8.8 MET would overcount) at 90 min (1 set = a session), Light hangs
  02024 at 10 min, Max hangs 02022 (calisthenics, moderate) at 3.5 min. Per date the done sets give per activity type
  minutes = Σ sets × minutes per set, and kcal with the current weight, computed live. Not done and skipped exercises
  count nothing. The minutes can be overridden for a date (kept when sets change) and reset.
- **Minutes in all** of a plan entry (Plan page, entries of exercises that count as activity; `plan_entries.minutes`,
  NULL = none): what that entry takes on its weekday, e.g. bouldering `1` × 165 min on Thursday and 45 on Tuesday
  where the exercise has 90 min per set. They replace the exercise's minutes per set on the days of that plan:
  minutes per set = minutes in all ÷ the lower end of the planned sets (`minutesPerSetOf`), for the done sets and for
  Planned. A new plan copies them; changing them changes the kcal of the plan's earlier days too (like minutes per set),
  so start a new plan to keep those as they were.
- **Planned** (today only, the server's date, `plannedTraining` in `shared/activities/from-training.ts`): the sets of
  today's required, not skipped plan entries still to come (lower end of the planned sets − sets done) × minutes per set,
  per activity type, with kcal as From training. Their share (the profile's) is added to the target until they are
  logged, so kcal left is right in the morning: done sets move them to From training (the same minutes, the target
  stays), and an activity type with minutes set by hand that day, or logged as an activity that day (climbing logged
  by hand, also offline), counts as logged (nothing planned for it). Optional
  entries never count. Past and later days never have Planned: the history, the weekly line's other days and the
  adaptive TDEE (its window ends yesterday, and it reads only logged activities) see what was logged. Today shows
  "Planned +528" beside Activities, "Planned, until logged: 50 % of ~1,056 kcal counted" under the chevron, and a
  "Planned today" list (dashed) in the Activities card. `/api/energy/:date` sends `planned`, `plannedKcal`,
  `creditedPlannedKcal` (`activityKcal` and `creditedActivityKcal` stay what was logged).

## Supplements & creatine

- **Supplements** (`supplements`: name, usual dose, unit — g, mg, µg, IU, ml, capsule, tablet, drop, scoop —, `water_kg`,
  archived; `supplement_intake`: one row per supplement and date with the amount). Today has a card right below the numbers: one tap logs the
  usual dose for the shown date (again takes it back), the pencil another amount ("Not taken" clears it); ticks go through
  the offline queue. More → Supplements: add (presets Creatine 5 g, Vitamin D3, Omega-3, Magnesium, Zinc, Calcium), edit, the last
  8 weeks as dots, **Log a period** (every day from–to with an amount, or clear those days: for what was taken before the
  app knew; a loading phase is a period of its own), archive (a supplement ever taken is archived instead of deleted; its
  days stay and still count for the water) and delete for good from Archived. Protein powder belongs in the diary (kcal).
- **Doses in steps** (`supplements.step`, "Per tap"; NULL = the whole dose): one tap on Today adds a step (e.g. 1 of 2
  capsules) up to the dose, the minus takes one back, the pencil sets any amount. A day is **complete** at the dose (or
  above), **partial** below it: a ring fills on Today ("1 of 2 capsules · tap for the next", header "2 of 3 complete ·
  1 partial"), half dots in the 8-week grid, "full on 24, partly on 3 of the last 28 days" (`full28`). Each tap sends the
  day's new total (PUT), so a queued tap sent twice can't count twice. Complete ones shrink to chips under the rest
  ("✓ Creatine 3 g", the creatine stores named below them); a chip opens its row (minus, pencil) to correct a wrong
  tick, a tap on the row folds it back. With every supplement complete the card folds to "✓ All 3 taken" (the chevron
  opens it).
- **Times of day** (`supplements.slot`, "When"): On waking, Breakfast, Lunch, Dinner (named as the meals are, Profile &
  targets → Meals), Before bed, or Any time (`waking`, `breakfast`, `lunch`, `dinner`, `bed`, `any`; the default). Today
  lists the supplements by their time in the order of the day (then by their order), those not complete under the
  time's name; a time with two or more not complete has **Take all** ("Take all at Lunch"), which brings each of them
  to its dose (one PUT each, through the queue). With every supplement at Any time the card names no time.
  `GET /api/supplements/slots`: the times in the order of the day, each `{ key, name, remindBy }`;
  `PUT /api/supplements/slots/:key` (`{ remindBy: "HH:MM" | null }`) answers them all.
- **How often** (`supplements.schedule`): **Every day** (`daily`, the default), **As needed** (`optional`: never
  expected), **Training days** (`training`: a day the plan in force has a required exercise on its weekday, or with sets
  logged), or **On weekdays** (`weekdays`, with `supplements.weekdays`: the chosen ones, Monday 1 to Sunday 7, stored as
  bits 1 = Monday … 64 = Sunday; the API takes and sends `[1, 3, 5]`). A supplement is **due** on a date by its schedule
  (`server/supplements/schedule.ts`). Today shows the ones not due in their time as well (so taking one is a tap), with
  the schedule after the dose ("300 mg · as needed", "5 g · training days", "1,000 IU · Mon, Wed, Fri"), dimmed while
  not taken; the header and "All 3 taken" count those due plus those taken anyway, Take all takes only those due. The
  days counted (28-day line, check-in, the 8-week dots) are the days due: "taken on 3 of 4 training days in the last
  28 days", check-in "Creatine 3/4" (as needed: "Magnesium 3 days"); a day not due and not taken is no missed dot.
  Only supplements due that day are reminded of.
- **Timing hints** (`client/supplements/supplement-hints.ts`, by name in English and German, a product may be several: "Calcium +
  D3"): calcium, zinc, iron and magnesium compete for absorption, so two of calcium + zinc, calcium + iron, calcium +
  magnesium and zinc + iron at the same time of day (not Any time) get "Calcium and Zinc compete for absorption: take
  them at different times."; vitamin D, A, E, K and omega-3 at On waking or Before bed get "Vitamin D3 is taken up
  better with a meal that has some fat." They show above the list on More → Supplements and under When in the form
  (for the time picked); nothing is refused. A new supplement starts at a suggested time: vitamin D, A, E, K and omega-3
  at Lunch, calcium at Dinner, zinc at Breakfast, iron On waking, magnesium Before bed (else Any time), until When is
  changed by hand.
- **Reminders per time of day** (`supplement_slot_reminders`: a time and its "Remind by", local "HH:MM"; no row = no
  reminder; More → Supplements → Reminders, which lists the times in use): with Reminders on (Profile & targets →
  Reminders, ntfy), one push per time, titled by its name, naming its supplements due that day and not complete
  ("Lunch": "Omega-3: 1 of 2 capsules so far · Vitamin D3: not taken yet"). It goes out at the time's Remind by, or for
  Breakfast, Lunch and Dinner 30 minutes after that meal's first entry logged that day (its `created_at` on that local
  date), whichever comes first; once a day per time (`supplement_slot_reminders_sent`). Today names a meal's time
  whose meal is logged and that has supplements due not complete: "Lunch · logged 12:40" (the day answer's slots carry
  `loggedAt`: the `created_at` of the meal's first entry logged on that date, else null; one logged ahead the day
  before doesn't count). Before, each supplement had its own
  time (`remind_at`): the migration `supplement_slot_reminders` made each person's earliest one among the active
  supplements of a time that time's Remind by, and carried the reminders sent that day over.
- **Weekly check-in**: per supplement (the active ones, and archived ones taken on a day counted) last week's complete
  days and partial ones among its due days ("Omega-3 5/7 + 2 partial", `due`: 7 every day, the due days by its
  schedule, null as needed).
- **Creatine** = a supplement with "Holds water" on (`water_kg`, default 1 kg, 0–3; counted in g). Full creatine stores
  hold extra water, which the scale shows but which is neither fat nor muscle. `server/supplements/creatine.ts` estimates the stores s
  (0–1) per day from the days ticked: a day with g grams fills 1 − e^(−g/28) of what is missing (20 g/day: 95 % in 5 days;
  5 g/day: in 17 days; 3 g/day: in 28 days, as Hultman et al. 1996 found 3 g/day for 28 days equal to 6 days of 20 g), a day without lets them fall back by e^(−1/12)
  (under 5 % ~5 weeks after the last dose). Water on a date = `water_kg` × s at the end of the day before (a morning
  weigh-in carries yesterday's dose). Today shows "Stores ≈ 78 % full · ≈ 0.8 kg water · full in ~6 days at 5 g a day"
  (as the day began until today's dose is ticked), or how they run down after stopping; Supplements charts the stores.
- **Where the water counts** (`server/body/weight.ts`): the 7-day average stays the scale's, and so do the kcal targets, BMR,
  macros and activity kcal (1 kg is ~10 kcal of BMR; the body does carry it). Each window also gets the mean water of its
  weigh-in dates (`weight.water`: `kg`, `withoutKg`, `changeKg` = the week's change without water; null until a water-holding
  supplement was logged). Without the water: the **trend** (so the goal forecast's trend date), the **adaptive TDEE**'s
  weight slope (filling up is no surplus, stopping no deficit: 1 kg over 3 weeks would otherwise move the TDEE ~300 kcal),
  and the dashed line on the History weight chart (`withoutWater` in `/api/weights`). The goal forecast's dates start from
  the weight once the water has settled (`goalWeight.waterToComeKg`: still to come while taking it — taken in the last
  3 days —, to go after stopping); "kg to go" and "reached" stay on the scale. Today's weight card shows
  "Incl. ≈ 0.9 kg creatine water · without it 79.3 kg, −0.4 kg per week", the check-in the week's change without water.
- It is an estimate: people hold 0.5–2 kg. If the scale jumped when you started, set that jump as `water_kg`.
- API: `GET/POST /api/supplements` (`?archived=1`, `?date=` for `days28`/`full28` among the `due28` days due, null as
  needed, and `lastTaken`; a supplement has `slot`, `schedule`, `weekdays`), `PUT/DELETE /api/supplements/:id`,
  `GET /api/supplements/day/:date` (`items` with `amount` and `due`, in the order of the day's times; `slots`, as
  `/api/supplements/slots` gives them; `creatine` states), `PUT/DELETE /api/supplements/:id/intake/:date`
  (`{ amount? }`, default the dose), `POST /api/supplements/:id/period` (`{ from, to, amount | null }`, ≤ 400 days),
  `GET /api/supplements/:id/intake?from&to` (days, `notDue`: the dates it wasn't due on, and for creatine the stores and
  water per day).

## Nutrition history & weekly check-in

- History starts with the nutrition (4 or 12 weeks, the switch scopes all of it):
  - **kcal per day**: columns of what was eaten (days not marked complete in the lighter green), that day's target as a
    step line, a ring under the axis for days with nothing logged. Each day's target comes from the day energy, so it uses
    the profile version, weight and activities of that day. Tooltip per day; "Days as a table" is the same as a table.
  - **Weekly averages** (arrows pick the week, the last finished one first): kcal, protein, carbs, fat, fibre, sugar,
    saturated fat and salt per *logged* day (a day with entries) against the mean target of those days; fibre below its
    minimum and the limits above their maximum in red. Plus logged and complete days and the days the protein target
    was reached (eaten protein ≥ that day's target).
  - **Adaptive TDEE** per week: the estimate for the 28 days up to each Sunday (the running week: up to yesterday) as a
    line next to the week's mean BMR × PAL. Weeks without an estimate leave a gap; the table lists them with "–".
  - **Diet phases**: the profile versions merged while the goal and its pace stay the same (a change of PAL or macros
    starts no phase). Shown as shaded bands with their name on the kcal chart and as a list.
- **Weekly check-in** (Today, Mondays; × closes it for that Monday on this device, History → "Weekly check-in" opens it
  again): last week Mon–Sun — the 7-day weight on Sunday vs a week earlier (kg and %) against the goal pace (rate, or
  fixed kcal ÷ 7,700 × 7) and the goal weight forecast, mean intake vs mean target per logged day, protein days, logged and complete days, and the
  adaptive estimate with "Use this estimate" when the base it would give is more than 100 kcal away from the one in use.
- API: `GET /api/nutrition-history?from&to` (days, weeks, phases; at most a year; 12 weeks take ~40 ms on a laptop),
  `GET /api/check-in/:date` (the week before the week of :date), `GET /api/adaptive-tdee/:date`,
  `POST /api/adaptive-tdee/:date/accept`, `POST /api/adaptive-tdee/:date/formula`.

## OpenNutriTracker import

More → Data → Import from OpenNutriTracker. In ONT: Settings → Export / Import App Data → Export, JSON or CSV. Choose
the zip; the **dry run** shows the counts per type, the date range, the dates that clash with your data (per type:
skip those dates or replace yours), activities matched only approximately, and ONT's goals (shown, never applied).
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
  stays (ONT's `DayBoundaryCalc`). Of two rows with one id the first wins, as in ONT.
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
  a new entry needs it). Intakes with a blank id get one from a hash of their
  fields, as ONT does. Not imported: tracked-day totals, favourites, activity templates, photos.
- `node server/import-ont/fixture-zip.ts json out.zip` writes the fixture as a zip to try it in the app.

## Food data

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
  quantity or serving names l/cl/ml, else g), the eight nutrients per 100 (salt from sodium × 2.5 if missing,
  values outside 0–100 g dropped), Nutri-Score, scans (`unique_scans_n`) as popularity, countries.
  The fixture is 13 real rows of the export.
- **Open Food Facts, live**: barcodes not in `foods.db` (v2 product API) and the "other countries" list
  (search-a-licious, `search.openfoodfacts.org`, query `… -countries_tags:"en:germany"` with the food country's tag,
  `langs` its languages plus `en`). Names in the country's languages are asked for (`product_name_de`, …) and
  preferred, in its order (Switzerland: de, fr, it), then `product_name`. Sent with the
  User-Agent `Pumpernickel (+<repository.url>)` (from `package.json`, as the About link); at most 60 product and 8 search calls per minute
  (OFF allows 100 and 10), answers kept 10 minutes, 5 s timeout. Problems come back as an error value
  (`rateLimited`, `timeout`, `unavailable`), never as a crash.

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
  .xlsx unpacked next to the output and its 100 MB sheet XML read in chunks (no xlsx library: `zip.ts` and
  `xlsx.ts` are small readers on `node:zlib`). `keep` copies that source from the current `foods.db`.
- The USDA zips (10 MB) are saved, read and deleted; the CSVs are streamed from the zip (`zip.ts`) line by line and
  only the wanted nutrients of the wanted foods are kept: on the laptop 1.5 s to read all 8,070 foods (2.5 s with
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
  plural share ("apples" → "appl", "berries" → "berr") and either form counts as the whole word, so "apple raw" puts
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
  package), quantity, nutriscore, countries, popularity, and `kcalMismatch`: kcal more than 15 % (and 10 kcal) away
  from 4 × protein + 4 × carbs + 9 × fat (+ 2 × fibre + 7 × alcohol, as on EU labels).
- `yours` is filled by a hook (`yours` in the options of `registerFoodRoutes`, see `server/food-data/foods.routes.ts`) with your
  foods from `training.db` (see Diary); a copy with `refId` hides that reference food from the other groups.

Other endpoints: `GET /api/foods/ref/:id` (one food; OFF ids not in `foods.db` are looked up live),
`GET /api/foods/barcode/:code` (your foods via the hook → `foods.db` → live OFF, else 404 with `liveError`),
`GET /api/foods/search-other?q=` (`{ items, error }`, live, products not sold in the food country),
`GET /api/foods/status` (food country, the country of `foods.db`, import date, source versions, row counts; BLS
and USDA without a version and 0 rows when not used), `GET/PUT /api/foods/country` (`{ code, name, generic, from:
stored|env|default, countries }`; PUT `{ code }`, 400 for a code not in the table).

More → Data → Food database: the food country picker (a new country is confirmed first, then the import starts),
which country `foods.db` is for, when it was imported, its rows per source, the message when it is missing or for
another country, and the import: its progress, the last failure with Retry, Rebuild now (`client/food-data/FoodDatabaseCard.tsx`,
`client/food-data/FoodImport.tsx`).

## Diary

- A day has four meals, stored by key (`breakfast`, `lunch`, `dinner`, `snacks`); their names can be changed under
  Profile & targets → Meals (`meal_names`, not part of the profile versions, so renaming changes no day).
- **Your foods** (`foods`): own foods (from a label, per 100 g or ml, kcal needed, the rest optional = unknown), and
  copies of reference foods. Logging a BLS/USDA/OFF food the first time copies it (name, brand, unit, nutrients, its
  USDA household measures and OFF serving and package as portions, its barcode); later logs use the copy. Editing a copy is your correction; imports
  never touch it. Foods have portions ("1 Scheibe = 40 g") and barcodes (with or without leading zeros is the same
  code; a barcode belongs to one food). A food that was logged is archived instead of deleted; archived foods are left
  out of the search and the barcode lookup and can be restored.
- **Entries** (`diary_entries`): date, meal, food (none for a quick add), name, amount in g/ml or a count of a portion,
  and a snapshot of the nutrients of that amount. Changing the food later never changes a logged day; changing an
  entry's amount scales its own snapshot. Unknown nutrients count as 0 in the totals.
- Search group **Yours**: your foods whose name or brand contain all query words (folded like the food search), most
  logged first, then most recently logged. From the add sheet (`?meal=&date=`) they are ranked for that meal first,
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
  product with its serving; else 100 g/ml.
- Copy a meal (into the same or another meal) or a whole day from another date; the copies keep the snapshots.
- **Day complete** (`day_status`) marks a day as fully logged (for the adaptive TDEE; `completeDates` in
  `server/diary/diary.ts`). A day with diary entries is marked complete automatically once it is over (the server
  checks at start and once a minute, local time, `completePastDays`), unless it already has a mark either way:
  switching it off after the day ended keeps it incomplete; switching it off today only takes the mark back, so it is
  still completed after midnight. Days with nothing logged stay "nothing logged".
- Today: each meal with its entries (amount, kcal, "P · C · F g"), meal kcal and macros and "+" (opens the add sheet), tap an entry to
  change amount/portion/meal or delete it, "Copy from yesterday" on an empty meal, "Copy whole day from yesterday" on an
  empty day, the "Day complete" switch. The numbers above reload after every change.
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
  typing: favourites, combos logged in the last 30 days (that meal first), then new ones (made in the last 30 days).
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
Recipes: `GET/POST /api/recipes` (`{ name, cookedWeight?, servings?, favourite?, ingredients: [{ foodId | refId, amount |
portionName + portionCount }] }`), `GET/PUT /api/recipes/:id` (archive and delete via `/api/your-foods/:id`).
Combos: `GET/POST /api/combos` (`{ name, items }` or `{ name, from: { date, meal } }`), `GET /api/combos/suggestions?meal=&date=`,
`GET/PUT/DELETE /api/combos/:id`, `POST /api/days/:date/diary/combo` (`{ comboId, meal, items?: [{ foodId, amount,
portionName?, portionCount? }] }`).

## Barcode scanning

- "Scan" next to the search in the add sheet opens a full-screen camera view (rear camera, `getUserMedia` with
  `facingMode: environment`; a torch button when the camera has one). EAN-13, EAN-8, UPC-A and UPC-E (expanded to its
  UPC-A). A code counts once it was read twice in a row (a blurry frame can be read wrong once).
- Reading: the browser's `BarcodeDetector` when it supports these formats (Chrome on Android); otherwise
  [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (MIT), loaded only then (a separate 36 kB chunk plus a 950 kB wasm
  file, 410 kB gzipped). The wasm is bundled into `dist/assets/` and served by the app (Express serves it as
  `application/wasm`), not from zxing-wasm's default CDN, so it works without the internet.
- Then the lookup (`GET /api/foods/barcode/:code`: your foods → `foods.db` → live OFF): found → the amount step (a
  product from live OFF is copied into your foods when logged, with its barcode, so the next scan finds the copy);
  not found → Create food with the barcode filled in; OFF not reachable → the message with Retry / Create food / Scan again.
- Camera denied, no camera, or no camera API (it needs HTTPS) → a message; the barcode can always be typed in below the
  camera. Closing the scanner stops the camera.
- The own-food form has a Scan button next to "Add barcode" that only fills in the code.

## Offline

The app keeps working without a connection to the server (no network, VPN down, server restarting).

- **Service worker** (`client/sw.js`, hand-written, ~100 lines; the build fills in a version and the file lists via
  `sw-plugin.ts`, so no workbox). On install it caches the app shell: `index.html`, the JS/CSS bundles (every page's
  chunk and the German texts too, so a page never opened before opens offline as well), fonts, icons and the manifest. The barcode reader (zxing chunk + 950 kB wasm) is cached the first time it is used and kept as long as a
  new build still uses the same file.
- **Each person's own**: with sign-in, everything below is kept per person on the device (the saved answers, the
  queue, the saved foods): see Accounts and sign-in, "The app".
- **Reading**: `GET /api/*` goes to the network first and the answer is saved; without a network (or no answer within
  6 s, or a 502/503/504 of the proxy while the app restarts, or a 429 of the rate limit, see Rate limits) the saved answer of that exact URL is used, so Today, Training and History show the data last seen. The page
  then shows "Offline — showing saved data". Searches, exports and `/api/foods/*` are not saved. The page gives up on any
  read after 10 s (e.g. the food search with the server down) and uses what it has. A page or day never loaded on this
  phone says so (`NotLoaded`, with Try again: Today, Training, the nutrition and training history, the plan) instead of
  staying empty. The Training week is asked for by its Monday (`/api/weeks/<Monday>`), so moving between days of one
  week keeps it on screen.
- **Writing**: the common changes go through a queue (`client/offline/queue.ts`, kept in IndexedDB): logging food
  (food, reference food, quick add, combo), changing and deleting entries, day complete, weigh-ins, waist, sets/skips/
  details/note on Training, manual activities and training minutes. With nothing waiting and a connection they are
  sent at once, one after another; otherwise, or when the request fails for lack of a network (15 s timeout; a 502/503/504
  without the app's JSON, i.e. a reverse proxy while the container restarts, counts as that too; a 429 of the rate
  limit is queued too and sent after its `Retry-After`), they are queued and the app
  shows them right away: the pages lay the waiting changes over what they load. Each queueable change is defined once
  in `client/offline/writes.ts`: its url (one pattern, which its builder fills in and by which a queued one is
  recognised: a page names the change, `writes.sets(…)`, and sends it with `api.send`; `api.put`, `post` and `delete`
  refuse a queueable url), its label in the status bar and what it changes in each answer (entries,
  meal and day totals, eaten and kcal left, weigh-in, waist, activities, sets, From training). Where the server has
  the rule it is imported, not copied: activity kcal and the rounding (`shared/energy.ts`), which set details are kept
  (`shared/training/rules.ts`; a set's bands sorted, `shared/training/bands.ts`), From training and Planned (`shared/activities/from-training.ts`; `/api/energy/:date`
  sends their inputs as `training`, with each exercise's plan entry of the day and whether the date is today, so sets
  and training minutes logged offline move kcal left too, and a planned session done offline leaves Planned) and the diary's
  (`shared/diary/rules.ts`: a changed amount or portion, quick adds, rounding, meal and day totals, the search of your
  foods and combos). The phone works from what the API sent (amounts and nutrients to 2 decimals), the server from
  what it stored, so an entry changed offline can be a rounding step off until it is synced. The target's base and the
  7-day weight stay as last loaded. "N changes waiting to sync" shows under the header. The
  queue is sent in order when the connection is back (the browser's `online` event, opening the app again, every
  30 s); the pages then reload. Other changes (foods, recipes, plan, profile, …) need the connection and say so.
- **Refused changes**: when the server refuses a queued change (e.g. an activity for a day without a weight; a 429 of
  the rate limit is not a refusal), the
  queue stops there and shows "Not saved: …" with the server's message, **Retry** and **Discard change** (discarding
  a new entry also drops the queued changes to it). Later changes wait, so the order always holds.
- **Temporary ids**: an entry or activity created offline gets a negative id. It can be changed or deleted before it
  is synced; when its POST is answered, the real id is remembered (IndexedDB, 30 days) and later requests use it.
- **Idempotency**: every queued write carries an `Idempotency-Key` (a random UUID). The server
  (`server/platform/idempotency.ts`) stores the answer to each key (`idempotency_keys`: per person, key, method, path, status,
  body; kept 7 days, an hourly job forgets older ones) before sending it. The same key again gets the stored answer (header `Idempotent-Replay: true`) instead of
  running twice, so a POST resent after its answer was lost doesn't log the food twice. Only 2xx answers are kept: a
  refusal (4xx) changed nothing, so Retry after fixing its cause runs it again, and so does the next try after a 5xx; the same key on another route answers 422, one still running 409 (tried later). Keys are each person's own: another person's same key is a different key.
- **Searching offline**: your foods (own, copies, recipes) and combos are kept in IndexedDB, refreshed when the app
  starts, after syncing and when the add sheet opens (at most once a minute). Offline the add sheet searches them on
  the phone with the server's folding (`shared/food-data/normalize.ts` is shared: "musli" finds "Müsli") and order (most
  used first), and says the generic foods and products need a connection. Suggestions are the last ones loaded for
  that meal (else favourites and foods logged in the last 30 days); the search ranks by use only, not per meal. A barcode scan offline finds your foods' barcodes only.
- **Updates after a deploy**: the browser checks `/sw.js` on every start (and the app every hour and whenever it comes
  back to the front). A new build has a new version, so a new worker installs in the background. If the app is open,
  "A new version of the app is ready — Reload" appears; otherwise the waiting version takes over on the next launch
  (the page reloads itself right away). Queued changes survive the reload. Old shell caches are deleted then.
- **HTTP caching** (`server/platform/client.ts`): `/assets/*` (Vite puts the content's hash in each name, so a new build has
  new names) is `Cache-Control: public, max-age=31536000, immutable`. Everything else keeps its name across builds and
  is `no-cache`, so the browser and any proxy ask again each time (a 304 with the ETag when unchanged): `index.html`
  (also as the answer to a page's address), `sw.js`, the manifest, the icons and `third-party-licenses.txt`. The
  service worker fetches the shell with `cache: 'reload'` (past the HTTP cache) anyway, and a deploy can't stick
  behind an old `index.html` or `sw.js`. A missing file (an old `/assets/*.js`) stays a 404 that is never kept for a year.

## Reminders

Optional, off by default (More → Profile & targets → Reminders). Push messages via [ntfy](https://ntfy.sh): subscribe
to the topic (default `training`) in the ntfy app.

- Settings (`reminder_settings`, one row per person): on/off, ntfy server (empty = `NTFY_URL` of the server), topic, "No weigh-in
  by" (default 10:00) and "Nothing logged by" (default 20:00); an empty time switches that reminder off. "Send test
  message" posts one right away.
- **Which ntfy servers**: `NTFY_URL`'s, and those the admin lists in `NTFY_SERVERS` (their addresses, comma-separated;
  compared by origin: scheme, host and port), such as the household's own on the LAN. Another is refused when saved
  (400 "This server may not send to that ntfy server: ask the admin to add it to NTFY_SERVERS."), and a server saved
  while listed and listed no more gets nothing (no reminder, the test message 400 as well). Else anyone signed in
  could make the server POST to any address of its network (a router's page, …) and learn what came back. A failed
  test message says only that ntfy could not be reached (502 "Could not reach ntfy at <server>."), never what the
  server answered or why; the log has that. A typo in `NTFY_URL` or `NTFY_SERVERS` (no http(s) address) stops the start.
- The messages are in the stored language (More → Settings; `auto` → English). A title that isn't plain ASCII
  ("Ernährungstagebuch", a time of day named "Frühstück") is sent RFC 2047 encoded, which ntfy decodes.
- The server process checks once a minute (`server/reminders/reminders.ts`): from that time on, if today (local time, `TZ`) has no
  weigh-in, or no diary entry and isn't marked complete, it posts to `<server>/<topic>` (title, text, tag; `Click` =
  `APP_URL` if set, `Authorization: Bearer NTFY_TOKEN` if set and the server is `NTFY_URL`'s: the same origin; a
  server someone typed in never gets the instance's token). Each reminder goes out at most once a day
  (`reminders_sent`). ntfy not reachable: logged once per reminder and day, tried again the next minute, never a crash.
- API: `GET/PUT /api/reminders` (PUT takes the fields to change), `POST /api/reminders/test`.

## Accounts and sign-in

People sign in with a username and password, a passkey, an OpenID Connect provider, or through a sign-in proxy
(`server/auth/`). Several people can be signed in on one device and switch between them (below, "The switcher").
`AUTH` chooses how the server knows who a request is for (README, "Configuration", has every setting):

- **`accounts`** (the default): the device's signed-in person, or a program's API token's (below, "API tokens"). Every
  `/api/*` route but the public ones below answers `401 { error: "Please sign in." }` without one. The pages and built
  files need no sign-in (the app shows its own sign-in page); the data behind them does.
- **`none`**: nobody signs in; every request is the first person's (the oldest admin, `firstUserId`), as before
  there was a login. The server warns at start. The sign-in routes answer 404, `GET /api/me` the first person.
- **`header`**: a proxy in front names the person in a header (below, "AUTH=header"). No session, no cookie of the app.
  Any other value stops the start.

**Public routes** (no sign-in): `GET /api/health`, `GET /api/auth/config`, `POST /api/auth/login`,
`POST /api/auth/logout`, `GET` + `POST /api/auth/setup`, `POST /api/auth/link`, `GET` + `POST /api/auth/invite`,
`GET` + `POST /api/auth/reset`, `POST /api/auth/oidc/start`, `GET /api/auth/oidc/callback`,
`POST /api/auth/passkeys/start` + `/finish`, `GET /api/auth/device`, `POST /api/auth/switch` (the intents that need a
person check for one themselves: linking, adding a passkey, signing in again). `server/auth/routes.test.ts` walks the
Express app's routes and fails on any other that answers without a sign-in.

**Roles**: `admin` or `member`. Both use the app with their own data, and nobody, an admin neither, ever reads anyone
else's: the owner filter is the same for both (no role in it), and an admin's export holds only the admin's rows
(`server/admin-data.test.ts`). An admin also manages the accounts (More → Users, below), changes the food country and
starts the food import (the instance's, `requireAdmin`). The instance always keeps **an admin who can sign in** (not
disabled, with a way in: a password while password sign-in is on, or a login of the OIDC provider set up now, or a
passkey for the current `PUBLIC_URL` while passkeys are on, or with `AUTH=header` having come through the proxy:
`adminCanSignIn` and `changeAccounts`, `server/auth/setup.ts`; a person's ways in, added and removed: `addWayIn`, `removeWayIn`, `removable`, `server/auth/ways-in.ts`): a change of roles or states that would leave none
is refused (409, nothing changed), also one's own, so the setup link (which comes back at start while no admin can sign
in) can't be reached from the app.

**Passwords** (`server/auth/passwords.ts`): scrypt with N=2^15, r=8, p=1 (32 MB each; ~80 ms on a laptop), a random
16-byte salt, stored as `scrypt$N$r$p$salt$hash` (base64), compared with `timingSafeEqual`. A hash made with a lower
cost than the current one is made again at the next sign-in. A sign-in with a name nobody has, a person without a
password does the same work against a stand-in hash and gets the same answer; so does a disabled or deleted person
with a wrong password. Only with the right password is a disabled or deleted person told so (403 `reason: "disabled"`
or `"deleted"`, "ask your admin"): that tells nothing about whether a name is someone's to anyone without the
password. At most 2 hashes run
at once (the others wait), so a burst of sign-ins can't take a small server's memory. Passwords: 10 to 256 characters
(code points, after Unicode NFC), nothing else required. Usernames (`server/platform/users.ts`): trimmed and
lower-cased, 1 to 64 of `a–z`, `0–9`, `.`, `_`, `-`. The display name is free text (1 to 100 characters).

**Devices and sessions** (`server/auth/sessions.ts`, tables `devices`, `sessions`):

- A browser is a **device**: the cookie `pn_device` holds 32 random bytes (base64url); the table keeps only their
  SHA-256. Cookie: `HttpOnly; SameSite=Lax; Path=/`, `Max-Age` a year, `Secure` per `COOKIE_SECURE` (`auto`: when the
  request came over HTTPS, `req.secure`, which believes `X-Forwarded-Proto` only with `TRUST_PROXY`; `true`; `false`).
- A device holds one **session** per person signed in on it; its active person's session answers (switching who is
  active: "The switcher" below). A session ends
  `SESSION_DAYS` (30) after its last use and a year after signing in at the latest. Last use is written at most once
  a minute per session. An ended session, or one of a disabled person, is deleted when it is next presented; the rest
  are pruned once an hour (with devices without a session unused for `SESSION_DAYS`, links a month after they
  expired, and API tokens at their end).
- **Signing in** always gives the device a new token: a cookie the client chose, or one someone else knows, never
  becomes a signed-in one. A device the old cookie names is kept, with the others signed in on it; the person's
  earlier session on it is replaced. **Signing out** ends the person's session on the device; nobody is active then,
  and the cookie is deleted once no session is left on the device. `POST /api/auth/logout { userId }` names whom: a
  page signs out its own person, never whoever another tab made active since; another person on the device than the
  active one is signed out without a PIN (it takes access away, gives none), and the active one stays. **Changing the password** ends the person's other
  sessions (and their unused sign-in links), not their API tokens.

**API tokens** (`server/auth/api-tokens.ts`, table `api_tokens`; `AUTH=accounts` only): a way into one person's data
for a program (Claude's MCP adapter, `mcp/`, see Code; a script).

- **Made** by its person with a session, `POST /api/me/tokens` (The API, below): a lasting way into the account, so
  re-authenticated as adding a way in is (Re-authentication: their own page, a recent sign-in or their password; wrong
  passwords counted as there); or by whoever runs the server, `api-token` on the command line (below). The name is
  trimmed, 1 to 60 characters (as a passkey's); the scope `read` or `write`, asked each time (no default); the end a
  time with its zone (`2027-06-01T00:00:00Z`, `2027-06-01T02:00+02:00`) on a real calendar day of the years 0100 to
  9899, after now, or none. At most **10** a person (those that haven't ended): the 11th is refused (409
  `too-many`), until one is revoked or ends. The token is in that answer, or that output, only: never again. Nor is
  that answer kept for an `Idempotency-Key` (Offline, "Idempotency": the token routes come before it), so the same
  request again makes another token rather than answering this one again.
- **Listed** (`GET /api/me/tokens`, `api-tokens`): the person's that haven't ended, newest first, with when each was
  made and last used and its end; never a token or its hash. **Revoked** (`DELETE /api/me/tokens/:id`,
  `revoke-token`): deleted, so its next request is refused (401 `token`); only the person's own (another's id is
  answered as none). Revoking asks no re-authentication: it takes access away, as signing a device out does. The log
  hears who made or revoked which (`API token: "bea" made a write token "Claude on the laptop".`; the name as JSON,
  so it stays one line), never the token.

- A token is `pn_` and 32 random bytes (base64url); the table keeps its SHA-256, never the token, which is shown once
  and never logged. Each has a name, a scope (`read` or `write`) and an end (`expires_at`, or none: until revoked),
  kept as an ISO time in UTC with a four-digit year, so its text sorts as the time does (the pruning compares the
  text); making a token with an end that is no time, or not in the years 0 to 9999, throws. A stored end that is no
  time counts as passed (the token is refused).
- **Presented as** `Authorization: Bearer pn_…` (the scheme in any case). Another scheme (a proxy's `Basic`) is no
  token: ignored, as if absent. A request with a Bearer header is the token's person's, or nobody's: a token that is
  no token of ours (malformed, wrong, revoked), at or after its end, of a disabled or deleted person, or two Bearer
  headers is refused, whatever cookie comes with it. It is never the device cookie's: with a token the device and its
  session are not looked up, touched or switched, so a token and someone's cookie are the token's person. Found first
  of all, as a session is (the rate limits count per person). A refused one is answered by `tokenScope`, before every
  `/api` route (the public ones and `/api/health` too), with `401 { error, reason: "token" }`; what runs before it
  answers first: the rate limits (429), the check of a change ("Other sites" below: one that is neither JSON nor says
  `X-Pumpernickel: 1` gets 403 "A change needs Content-Type: application/json …", one from another site 403) and the
  reading of a JSON body (malformed: 400, Express's own answer). With `AUTH=none` or `header` the header is ignored.
- **What a token reaches** (`tokenRoutes`, deny by default): `GET /api/me`, `GET /api/me/token`,
  `GET /api/foods/search`, `GET /api/foods/ref/:id`, `GET` + `POST /api/your-foods`, `GET` + `PUT` + `DELETE
  /api/your-foods/:id`, `GET` + `POST /api/recipes`, `GET` + `PUT /api/recipes/:id`, `GET` + `POST /api/combos`,
  `GET /api/combos/suggestions`, `GET` + `PUT` + `DELETE /api/combos/:id`, `GET` + `PUT /api/meals`, `GET` + `POST
  /api/days/:date/diary`, `POST /api/days/:date/diary/copy` + `/combo`, `GET /api/diary/suggestions`, `PUT` + `DELETE
  /api/diary/:id`, `GET /api/days/:date/status`; and of training (How it counts) `GET /api/days/:date`, `PUT` +
  `DELETE /api/days/:date/exercises/:exerciseId`, `PUT /api/days/:date/exercises/:exerciseId/sets/:setNumber`, `PUT`
  + `DELETE /api/days/:date/exercises/:exerciseId/skip`, `PUT` + `DELETE /api/days/:date/efforts/:exerciseId`, `PUT
  /api/days/:date/note`, `GET` + `POST /api/exercises`, `POST /api/exercises/:id/copy`, `GET
  /api/exercises/:id/sessions`, `GET /api/weeks/:date`, `GET /api/groups`, `GET /api/bands`, `GET /api/records`,
  `GET /api/plans`, `GET` + `POST /api/plan`, `PUT` + `DELETE /api/plan/:id`, `PUT
  /api/plans/:id/days/:weekday/order`, `GET` + `POST /api/holidays`, `PUT` + `DELETE /api/holidays/:id`, `PUT` +
  `DELETE /api/holidays/:id/apart/:exerciseId`; a `GET` also answers `HEAD`. Each is
  matched as Express matches its route: the whole path, in any case, with one trailing slash or none, a parameter one
  segment, the path undecoded (`%2F` is no slash). Every other `/api` route, the public ones and `/api/health` too,
  answers a token `403 { error, reason: "token-scope" }` (checked before the public routes): a new route is closed to
  tokens until it is added there and here. `server/auth/api-tokens.test.ts` walks the Express app's routes.
  - **Why these training routes**: a leaked `write` token can do whatever they do (each route checks what it is sent
    as for the app), so each was weighed by what it can take away. Each request of the day's writes changes one
    exercise on one date: at worst its sets that day (sets done 0, or taken out of the day). A token sends as many
    requests as it likes, though: date by date it can take back every set logged, as it can every diary entry, and a
    `read` token can read every day. Against that the defences are revoking the token and the backups (Database),
    not the routes. The plans' entries and a day's order change a plan's week, never a set logged, and can be
    written back. The server takes entry writes to an ended plan too (the app shows it read-only), so a token can
    change what earlier days were planned with (their planned sets, and the minutes in all that their activity kcal
    go by): nothing logged changes, and the entry can be written back. A holiday's dates and note can change at any
    time, an ended holiday's too (as the app allows), and be changed back. `DELETE /api/holidays/:id` refuses an
    ended one (409), but that is no bound: a token that first moves its dates into the future can then delete it, and
    its days follow the usual plan again and its kept-apart sessions count as usual again. Keeping an exercise apart
    changes which session is "Last time", and with it the next-step hint and the next set filled in; nothing logged
    changes. Making an exercise (`POST /api/exercises`, logged as a count, as the app makes one) or copying one
    (`POST /api/exercises/:id/copy`) only adds a row, which a holiday's week may need (Nordic curls instead of
    weighted deadlifts): a leaked token can add exercises and take names, never change or delete one. The rest only
    read, and with the training they read the body weight: `bodyKg` (the 7-day average of the date) in the day, its
    `previous` and `best`, the sessions and the records. The week (`GET /api/weeks/:date`: its start and end, and per
    muscle group the sets done and still planned) carries nothing more than the days do.
  - **Training routes a token doesn't reach, and why** (they are done in the app): deleting an exercise
    (`DELETE /api/exercises/:id`: its sets, plan entries and milestones go, for good); changing one (`PUT
    /api/exercises/:id`), rare and wide: how every set of it is logged and read (`track`, `measure`, the setting), or,
    archived, out of the plan of today and later ones (so a token can neither fix nor delete an exercise it made
    wrong: the person does, in the app); the muscle groups' writes (`POST /api/groups`, `PUT` + `DELETE
    /api/groups/:id`: deleting one takes it off every exercise and out of the weekly sets); the plans over time (`POST
    /api/plans`, `PUT` + `DELETE /api/plans/:id`: a moved start re-plans the days between, deleting the last plan
    deletes its week; rare); a day's setting (`PUT /api/days/:date/exercises/:exerciseId/setting`: from a date on,
    with its level-ups; rare); milestones (`GET` + `POST /api/milestones`, `PUT` + `DELETE /api/milestones/:id`:
    entered by hand, rarely; the records include them); the band writes (`POST /api/bands`, `PUT /api/bands/:id`:
    rare; a band's range ranks every set with it anew); the history (`GET /api/history/:date`: a read no tool needs
    yet, so closed by default); and `GET /api/export.csv` (every set at once, closed as the export is: a leaked `read`
    token would take the whole log in one request).
- **Read or write**: a `read` token reaches only `GET` and `HEAD`; any other method answers `403 { error, reason:
  "read-only" }`, on the list or off it. A `write` token reaches every route on the list. The instance's routes
  (`requireAdmin`) refuse a token with 403, its person an admin or not.
- Last use (`last_used_at`) is written at most once a minute. `GET /api/me/token` tells a program what its token is.
- **Ending**: what ends every session of a person deletes every token of theirs too, in the same transaction
  (`endEverySession`, `server/auth/people.ts`): disabling them, deleting their account (an admin's delete or their
  own), and using a reset link (with a password or a passkey: a reset is recovery, whoever had the account may have
  made one). Enabling them again or undoing the delete brings none back. Changing the password keeps them. A token at
  or after its end is deleted when it is next presented, as a session is, and by the hourly pruning; one of a
  disabled or deleted person found anyway is refused and deleted the same way.

**The first admin** (`server/auth/setup.ts`): the migrations made an admin `admin` without a password, who holds the
data there was. At start, while no admin who isn't disabled has a password:

- with `ADMIN_USERNAME` and `ADMIN_PASSWORD` set, they become that admin's username and password (the log says so;
  a username someone else has stops the start). Once an admin has a password they are not used (the log says so too):
  a password is never overwritten.
- else the log gets a **setup link**: `Setup: open <PUBLIC_URL or http://<this server>>/setup/admin?token=… to choose
  the admin's username and password (valid 24 hours, once; a restart makes a new link). The data already here becomes
  theirs.` Each start makes a new one, and the ones before stop working. The page there asks
  `GET /api/auth/setup?token=` and sends `POST /api/auth/setup`. Once an admin can sign in, the setup is closed: both
  answer 404 with `reason: "closed"`, and `GET /api/auth/config` says `setupPending: false`.

**Sign-in link from the command line** (`server/cli.ts`): `node server/cli.ts login-link <username>` (in the
container: `docker compose exec pumpernickel node server/cli.ts login-link <username>`) prints
`<PUBLIC_URL or http://<this server>>/login/link?token=…`. It reads the server's own environment (`DATABASE_URL` or
`DB_PATH`, `AUTH`, `PUBLIC_URL`) and may run while the server runs (SQLite waits up to 5 seconds for the other's
lock). The link works once, for 15 minutes; a newer one for the person replaces it; a disabled (or deleted) person gets none. The
page there sends `POST /api/auth/link` (a POST: a preview of the address doesn't use it up). It works with password
login off too. Signed in by it, the person may set a new password without the current one for 15 minutes (not once
the switcher switched into that session: Re-authentication). The
server's log says who used a link, never the token. Exit codes: 0, 1 (no such person, disabled, `AUTH=none`), 2
(usage). The command line's other command, `backup`, is under Database.

**API tokens from the command line** (`server/cli.ts`, the same environment; `AUTH=accounts` only, else refused
without opening the database): `node server/cli.ts api-token <username> <read|write> <name> [--expires <time>]` makes
one for that person (not a disabled or deleted one; the name, the end and the 10 at most as above, no
re-authentication: whoever runs it has the server) and prints the token alone on stdout, to pipe it on, and on stderr
what it is (`A write API token "Claude on the laptop" for "marius", until revoked. It is shown this once: keep it as
safe as a password.`). In the container: `docker compose exec pumpernickel node server/cli.ts api-token marius write
"Claude on the laptop"`. `api-tokens <username>` lists theirs as `/api/me/tokens` does, tab-separated under a header
(`id`, `name`, `scope`, `created`, `last used`, `expires`; `never` for none); `revoke-token <username> <id>` revokes
one of theirs. A name is printed as JSON (`"Claude on the laptop"`), here as in the log, so a tab or line break in it
breaks no column or line. Exit codes: 0, 1 (no such person, a disabled or deleted one for `api-token`, a name (an
empty one too) or end not right, 10 already, no such token of theirs, `AUTH` not `accounts`), 2 (usage: a wrong number
of arguments, an empty username or end, a scope other than `read` or `write`).

**Links** (`server/auth/links.ts` makes and checks them; `server/auth/redeem.ts`, `checkRedemption` and
`redeemLink`, uses one, whatever it is completed with) are rows of `invites`: the SHA-256 of a 32-byte random token, kind, person, expiry,
when used (and for an invite its role, the admin's note, and once used, the person it made). The token is only ever in
the link: the server's log and the admin's lists never show it. A link is marked used in the same transaction as what
it does, only where it wasn't yet, so of two requests with one link only one gets through; what is typed is checked
before it is spent (a typo or a taken username leaves it working), and what can change meanwhile (the setup open, the
person not disabled, the username free) is checked again as it is spent. The kinds and how long they work:

| Kind | Made by | Works | Does |
|---|---|---|---|
| `setup` | the server at start, while no admin can sign in | 24 hours | claims the first admin |
| `login` | `node server/cli.ts login-link <username>` | 15 minutes | signs the person in (a new password without the old one for 15 minutes) |
| `invite` | an admin, More → Users | 7 days | makes one new person with the invite's role, signs them in |
| `reset` | an admin, for a person, More → Users | 24 hours | sets the person's new password, ends every session of theirs, revokes their API tokens, signs them in |

A reset link works a day rather than a week: whoever holds it can take the account over, so it should not lie around;
a day is enough to send it through a chat and use it. A new `login` or `reset` link for a person replaces their unused
one; several invites may be open at once. Disabling or deleting a person, and a password change, end their unused
`login` and `reset` links. An admin's invites and reset links work only while that admin is an admin who can sign
in: disabled, deleted or made a member, their open links answer "not valid". Links are pruned a month after they expired (used or not, kept until then so a page can say
"used" or "expired" rather than "not valid").

**People** (`server/auth/people.ts`, admins only): every route is under `/api/admin`, behind one check for the whole
prefix (`app.use`, so another case or a trailing slash meets it too): a member gets 403 "Only an admin can manage the
people here.", `AUTH=none` 404. The list shows each person's username, display name, role, when they joined and last
signed in, and whether they are disabled or deleted (until when): nothing of their data, not even how much there is.

- **Disable**: they can't sign in, every session of theirs ends and every API token of theirs is deleted, at once (on
  every device: the device has nobody active from its next request on), and the background work (reminders,
  completing past days) skips them. Their data stays. **Enable** undoes it, but for the tokens: they stay gone.
- **Delete** (an admin's, or the person's own in More → Account with their password): disabled now, with
  `delete_after` = 30 days later; signed out everywhere, their API tokens deleted (undoing the delete brings none back).
  Until then an admin can **undo the delete** (the account is
  as it was before: enabled, or still disabled when it was disabled before the delete). Then the purge (`server/auth/purge.ts`, at start and once a day) removes the account and
  every row of theirs in every table (ON DELETE CASCADE from `users`), their sessions, links and API tokens; invites they made stay,
  without their maker. The log says how many accounts went, never whose (the delete itself was logged with the username
  when it was made). During the 30 days the person can't sign in, so not export either: whoever wants their data first
  asks an admin to undo the delete, signs in, downloads it (More → Account or Data) and deletes again. Deleting one's
  own account asks to download first.
- An admin can't disable or delete **their own** account in the list (More → Account deletes it, with the password),
  and nobody can disable, delete or demote **the last admin who can sign in**. Changes of accounts run one at a time
  in the server (one process), so two admins demoting each other at once can't both get through.
- The log hears every admin action with both usernames (`People: "ann" disabled "bea".`), never a link.

**`PASSWORD_LOGIN=false`** switches the password off: `POST /api/auth/login`, `POST /api/auth/password`, the password
forms of `POST /api/auth/setup`, `/invite` and `/reset` answer 403, and an admin can make reset links only with passkeys
on (completed with a new passkey). A password
someone has then is no way in: it doesn't count for `adminCanSignIn` (so the setup link comes back at start while no
admin has a provider's login: it can be completed with the provider), nor for the last way in (below), and deleting
one's account doesn't ask for it. It is allowed only with OIDC or passkeys (the command line's link is for
emergencies, not a way to sign in): without either the server refuses to start, and `ADMIN_PASSWORD` with it too.
Invites stay (accepted with the provider or a passkey). `signInMethods` (`server/auth/settings.ts`) lists the ways in:
`password`, `oidc`, `passkey`.

**OIDC** (`server/auth/oidc.ts`, with `AUTH=accounts`): `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (all three
or none; `OIDC_NAME` the button's name, default the issuer's host) and `PUBLIC_URL` (required: the redirect URI is
`<PUBLIC_URL>/api/auth/oidc/callback`). The issuer must be `https://` (`http://` only for `localhost`, `127.x.x.x` or
`[::1]`), without a query, fragment or user. The library is `openid-client` 6.9.1 (exactly; MIT, with `oauth4webapi`
and `jose`).

- **The flow**: the authorization code flow with PKCE (S256), a `state` and a `nonce`, scopes `openid profile email`.
  `POST /api/auth/oidc/start` (JSON from the app's page, so the CSRF rules apply) makes the verifier, state and nonce
  and keeps them, with what the flow is for (`intent`: `signin`, `invite` with the invite's token, `setup` with the
  setup link's, `link` and `reauth` with the signed-in person's id) and where to go back to (an app path only), in the
  cookie `pn_oidc`: `HttpOnly; SameSite=Lax; Path=/api/auth/oidc`, 10 minutes, `Secure` as `pn_device`. The cookie is
  JSON signed with HMAC-SHA256 under a key of the instance (`instance_settings.oidc_state_key`, 32 random bytes made
  once; compared in constant time; `server/auth/sealed.ts`, with the flow's purpose inside what is signed, so a
  passkey's flow cookie can't stand for it): not encrypted, it holds nothing that is of use without the provider's
  code. `link` and `reauth` need a signed-in person, and the page's person (`X-Pumpernickel-Person`) must be the
  device's active one (401 `reason: "person"`); `link` also a recent sign-in (Re-authentication, below). The answer is
  the provider's address, which the page opens.
- **The callback** (`GET /api/auth/oidc/callback`, `Cache-Control: no-store`) deletes the cookie whatever happens;
  a missing, changed or ended cookie, or a state used before (kept in memory until the flow would have ended), is
  refused. `openid-client` checks the state, sends the code with the verifier (client authentication
  `client_secret_basic`, or `client_secret_post` where the provider lists only that) and checks the ID token: the
  signature by a key of the provider's JWKS (also when it came over TLS), issuer, audience, expiry (30 s of clock skew)
  and the nonce. The person is the provider's `sub` at the issuer; the e-mail address (from the ID token, else
  userinfo) is kept for display only, never matched. The answer is a redirect: `/` (or the path the sign-in began on)
  signed in, `/more/account?oidc=linked` for a link, or a page with `?oidc=<what went wrong>`: `failed`, `cancelled`
  (the provider answered an error), `unavailable`, `not-invited`, `disabled`, `deleted`, `taken` (the login is
  someone else's), `already` (a login of this provider is linked already), `signed-out` (linking, and the person
  isn't signed in on the device any more), `reauth` (linking, and the app was switched to the person since it began), `setup-closed`, `invite-unknown|used|expired`, `link-unknown|used|expired`,
  `reauth-other` (signing in again with a login that isn't the person's), `stale` (signing in again, and the provider
  didn't ask anew).
  The log says what was refused (never a token or code; for the library's refusals only the error's kind, its name and
  code, never its message: `errorKind`).
- **Invited only**: a login signs in the account it is linked to (method `oidc`, a session like a password's; a
  disabled or deleted account is refused with its reason). Else, in a flow begun on an invite's page, it makes the
  invited person (the invite used in the same transaction; the username from `preferred_username` or the e-mail's
  local part, made free with a number where taken; the name from `name`), or on the setup link's page claims the first
  admin likewise (the setup is closed then). Else it is refused and nothing is made.
- **Identities** (table `identities`: `provider` the issuer (`header` for the proxy's names), `subject`, `user_id`,
  `email`, `created_at`; unique per provider and subject; deleted with the person): a person links their login in More
  → Account (`intent: link`; the callback checks the same person is still signed in on the device) and may unlink one
  unless it is their **last way in** (no password, or password sign-in off, and no other login at the current
  issuer): 409 `reason: "lastWayIn"`. Unlinking an admin's last login while it is the last admin who can sign in is
  refused too (409 `reason: "lastAdmin"`, as every change of accounts while no admin can sign in). Unlinking
  a login ends the person's sessions signed in with it (`sessions.identity_id`), but the one unlinking it: a lost
  phone's session doesn't outlive its login. Not in the data export (they are not data of the app).
- **Signing in again** (`intent: reauth`, the "Sign in again" of Re-authentication below): the provider is asked to
  ask the person anew (`prompt=login`, `max_age=0`), and the ID token's `auth_time` must be no older than the flow's
  start (60 s of clock skew); without one, or older (a provider that kept its session despite both), it is refused
  (`stale`, logged). The login must be the one of the person who started it (`reauth-other`). Then the person is signed
  in afresh (a new session, method `oidc`) and the page they were on opens.
- **Discovery** runs at start and is kept. While the provider can't be reached the server starts anyway: the log says
  so, `GET /api/auth/config` says `oidc.available: false` (the button is off, `start` answers 503), and discovery is
  tried again when asked, after 30 seconds, then twice as long each time, up to 15 minutes. Logins linked at another
  issuer (after `OIDC_ISSUER` changed) are kept but don't sign in.

**Re-authentication** (`server/auth/ways-in.ts`, `mayBeginAdding` and at a flow's finish `mayFinishAdding`; the
routes answer with `refuseAdding`, `server/auth/guards.ts`): what makes a lasting way into an account, or lets someone
in, needs the person's own page (`X-Pumpernickel-Person`, 401 `reason: "person"`), and a session that signed in less
than 15 minutes ago and that the switcher hasn't switched into since
(`sessions.switched_in_at`: whoever tapped the name, or knew the PIN, need not be the person), or the person's password
where it is a way in: adding a passkey, linking a provider's login, setting a first password (none before: a passkey or a
provider's login only), making an API token, and an admin's reset link (for anyone, oneself too) and invite. Otherwise 403 `{ error,
reason: "reauth" }` (no password asked of them: sign in again) or 403 "The current password is wrong."; a passkey
or a login being added is refused at its finish too (403 `reauth`, `?oidc=reauth`) when the switcher switched into the
session after the flow began: the one who answers the authenticator or the provider then need not
be the one who began it. The app then
asks the password, or offers "Sign in again" with a passkey or the provider (`client/accounts/signin/SignInAgain.tsx`), after
which it works. Someone using a session left open (a shared device) so can't add their own way in, nor make a link that
would. Wrong passwords there count per address and per signed-in person (`reauthLimits`, Rate limits), never per a
username in the body; on an admin's reset link and invite only a wrong password counts, per person only
(`linkLimits`). The command line's links and API tokens don't ask (whoever runs it has the server). Not asked: removing a
passkey or a login (not the last way in), revoking an API token, a PIN, the name, deleting one's own account without a password (it asks the
password where there is one; someone without one can delete from any session of theirs, also an old one: the account
is only marked deleted, and an admin can undo it for 30 days).

**Passkeys** (`server/auth/passkeys.ts`, WebAuthn with `@simplewebauthn/server` 13.3.3, the page
`@simplewebauthn/browser` 13.2.2; both MIT):

- **When on**: with `AUTH=accounts`, `PASSKEYS` not `false`, and a `PUBLIC_URL` WebAuthn works at: `https://` with a
  domain name, or `http://localhost` (or `*.localhost`); never an IP address. Its hostname is the **RP ID** (the domain
  passkeys are made for), its origin the only page address an answer may come from; never the request's `Host` or
  `X-Forwarded-*`. `PASSKEYS` unset with another `PUBLIC_URL`: off, the start logs why; `PASSKEYS=true` then stops the
  start, as it does with `AUTH=header` or `none`. `GET /api/auth/config` says `passkeys: { origin }`, and `methods`
  has `"passkey"`; the app offers passkeys only when the page is at that origin (elsewhere a note: "Passkeys work at
  …") and the browser has WebAuthn.
- **A flow**: `POST /api/auth/passkeys/start { intent, … }` answers the options for the browser and keeps the
  challenge, with the intent (and the person, session, token or names it is for), in the cookie `pn_passkey`
  (`HttpOnly; SameSite=Strict; Path=/api/auth/passkeys`, 5 minutes, `Secure` as `pn_device`), sealed as `pn_oidc` is
  but under a key of its own (`instance_settings.passkey_flow_key`) and the purpose `passkey`. `POST
  /api/auth/passkeys/finish { response, name? }` deletes the cookie whatever comes of it; a flow that is missing,
  changed, ended, of another purpose, or used before (used challenges are kept in memory until they end) is 400
  `reason: "flow"`, logged, nothing changed. The answer is checked against the challenge, the origin, the RP ID, the
  type, the algorithm (ES256, EdDSA, RS256) and **user verification** (required: a passkey stands for a password, so
  holding the device is not enough). Attestation is `none` (no device model checked or kept); synced passkeys are
  fine. Resident keys are asked for (`residentKey: required`, so signing in needs no username), but the server can't
  check that the authenticator made one (it asks no `credProps`); one that didn't works only where the browser knows
  it.
- **Intents**: `signin` (discoverable: no username; the passkey is found by its credential id among those for this RP
  ID; its user handle (the UTF-8 of the person's id), when sent, must be its person's; the signature; then the counter: above the
  stored one unless both are 0, as synced passkeys send, else refused and logged as "a cloned passkey, maybe"; the
  counter is written only where it is still the one read, so one answer can't sign in twice; a disabled or deleted
  person is told so only after all that; method `passkey`). `add` (the device's active person, who must be the page's
  too, named in its header (401 `person` otherwise), with a recent sign-in or the password; at the finish the same person and session still active
  (401 `signed-out`); at most 20 per person at this RP ID, 409 `too-many`; a credential id someone has, 409 `taken`).
  `invite`, `setup`, `reset`: as their password forms, every field checked at the start before the link is used, the
  link used at the finish in the transaction that stores the passkey; a reset ends every other session of the person
  and keeps their other passkeys **and a password they had** (it stays valid: they change it in More → Account, or
  an admin switches password sign-in off). If a finish is refused after the browser made the passkey (an invite used
  meanwhile, a name taken meanwhile, a lost connection), the authenticator keeps a passkey the server never stored; it
  signs in nobody (unknown), and the person removes it in the device's settings.
- **The person's passkeys**: `GET`, `PUT` (rename, 1 to 60 characters), `DELETE /api/auth/passkeys/:id`: their own at
  this RP ID only (another's id: 404, as one that doesn't exist); never the last way in (409 `lastWayIn`), never the
  last admin's (409 `lastAdmin`). Removing a passkey ends the person's sessions signed in with it
  (`sessions.passkey_id`: signing in, or an invite, the setup or a reset link completed with it), but the one removing
  it: a lost phone's session doesn't outlive its passkey. A new passkey's name is cut to 60 characters, "Passkey" when empty. Only passkeys
  for the current RP ID count: as ways in, for the admin check, for signing in. **A changed `PUBLIC_URL` host** makes
  every passkey made before count for nothing (kept, but listed nowhere and no way in).
- The log says what was refused in words of its own (the flow, another origin or RP ID, no user verification, the
  counter, a wrong signature), never what the browser sent; and who added a passkey or used one on an invite, setup or
  reset link.

**The switcher** (`server/auth/switch.ts`, `client/accounts/Switcher.tsx`; `AUTH=accounts` only, else the routes answer as the
other sign-in routes there): several people signed in on one device (a browser), one of them active. The server keeps
who is active (`devices.active_user_id`) and answers every request for that one only: a page or queued change that
names someone else in `X-Pumpernickel-Person` gets 401 `person`. Switching is a request, so the PIN is checked by the
server, never by the page.

- `GET /api/auth/device` (from the device cookie alone, also while nobody is active; without it an empty list): the
  people with a live session on this device (not ended, not disabled), oldest sign-in first: `{ id, username,
  displayName, hasPin, active }`. Names only.
- `POST /api/auth/switch { userId, pin? }`: makes that person active (their session on this device must be live and
  they enabled, else whatever is left of it goes: 404 `signed-out`; already active: 200 `Me`), no new device token.
  `{ userId: null }` is **Lock**: nobody active (204); the chooser shows, and each PIN is asked again.
- **The PIN** (`PUT /api/me/pin { pin }`, 4 to 6 digits, `DELETE /api/me/pin`; the active person's, no password
  asked): stored as a password is (scrypt) in `users.switch_pin_hash`; `Me.hasPin`. It is the **person's, not the
  device's**: it is asked on every device they are signed in on. Someone using a person's session without a PIN can
  set one for them: the owner then can't switch to themselves on any of their devices without it, until they sign in
  again (a full sign-in asks no PIN) and change or remove it in More → Account. That is the worst it allows. Without a PIN sent: 403 `reason: "pin"`, not
  counted. A try is **counted before it is checked** (`sessions.pin_failures`, compare-and-set): tries sent at once
  never get more than five checked (a sixth is answered "wait", unchecked); a wrong one 403 `{ reason: "pin",
  triesLeft }`; the fifth wrong one ends that session (`pin-locked`, logged with the username, never the PIN; the
  cookie deleted if nobody is left). The count is per session, so per device: five wrong ones on one device end only
  the session on that device, the person's sessions elsewhere stay. A right one, or a new sign-in, sets the count
  back to 0. Switching counts in no
  sign-in limit (a household's shared address), only the general one. A PIN is never a way in: not accepted where a
  password is, not counted as a way in (`removable`, `removeWayIn`) or by `adminCanSignIn`.
- **What it protects**: someone else at this browser can't switch to a person with a PIN, and so can't see their data
  in the app or change it on the server through this device. It doesn't encrypt what the device keeps for them
  offline (IndexedDB, Cache, localStorage: readable with the browser's developer tools), and is no way in from
  anywhere else. Without a PIN, anyone at the device switches to them with one tap, admins included; so does whoever
  has the device's cookie (`pn_device`, stolen from the browser): it reaches every person signed in there without a
  PIN, not only the active one (an admin gains
  nothing there a member doesn't). A 4-digit PIN guessed in 5 tries: 0.05 %; whoever has the database can try all of
  them against the hash in hours, so a PIN should not be one used elsewhere. Who needs more uses their own browser
  profile or device.
- **The app**: the header's button (the active person's initials) opens "Who's using this?": the other people on the
  device (a lock for those with a PIN, how many of their changes wait on this device: their IndexedDB queue, opened
  without creating it), tap to switch (the PIN asked in a dialog with the tries left; after the fifth: signed out
  there, sign in again), **Add person** (the sign-in page with Cancel back; any way of signing in there adds the
  person next to the others; with a PIN the active person is locked first, so the way back is the chooser and their
  PIN), **Lock** (shown with a PIN), sign out oneself (as More → Sign out) or another (their
  waiting changes counted first; then `logout { userId }` and their data on the device deleted). Switching needs a
  connection. While nobody is active and people are signed in on the device, every address shows the chooser
  ("Who's using this?", and "Sign in someone else"). Someone signed out by wrong PINs keeps their data on the device
  while changes of theirs wait (sent when they sign in here again), else it is deleted.
- **On a switch** the page forgets everything of the person before: `showDataOf` (`client/offline/person-data.ts`)
  unloads the queue (what is still being sent finishes first), the saved answers, loaded data, the sync status, the
  settings shown, and opens the new person's database; the app remounts at `/` (no address of the person before
  stays). An answer or change of the person before still on its way is kept for nobody (`client/common/api.ts`,
  `client/offline/queue.ts`: they check who is shown when they land). Other tabs hear of every sign-in, sign-out,
  switch and lock on the BroadcastChannel `pumpernickel-account` (`{ type: "changed" }`, nothing else) and ask
  `GET /api/me` again.

**AUTH=header** (`server/auth/header.ts`): `AUTH_HEADER` (the header's name; not one the app or browsers use, such as
`Cookie`, `Host`, `Origin` or `X-Forwarded-For`), `AUTH_TRUSTED_PROXIES` (addresses and ranges, IPv4 and IPv6),
`AUTH_ADMINS` (at least one name). `ADMIN_*` and `OIDC_*` don't go with it (the start stops); `PASSWORD_LOGIN` has
no effect. The `AUTH_*` settings with another mode stop the start too (a typo).

- The header counts only when the request's **TCP peer** (the connection, never `X-Forwarded-For` or `TRUST_PROXY`) is
  one of `AUTH_TRUSTED_PROXIES` (`::ffff:`-mapped IPv4 as IPv4). From anywhere else it is ignored: nobody is signed in
  (401), and the log says once per address (at most 200 addresses) that a header came from there, never its value.
  `/api/health` doesn't look.
- A name is trimmed and lower-cased; 1 to 254 visible ASCII characters without a comma (a comma: the proxy appended to
  a client's header), else 401. Who it is, in this order: the account it signed in to before (an identity with
  provider `header`); an account of before (`AUTH=accounts`) with that username and no proxy name yet; a name in
  `AUTH_ADMINS` while the first admin was never claimed (no password, no identity): that person takes it over, with the
  data (the username becomes theirs, the name stays); else a new account (username from the name, made free with a
  number where taken; with its own start, as an invited person). Requests of one new name at once make one account.
  The names are believed as they come: whoever the proxy lets in under a name is that person here, and a name that is
  an account's username (from `AUTH=accounts`) or in `AUTH_ADMINS` gets that account, its data, or the admin role.
  The proxy's identity provider must therefore not let people register a name or change their own (no open
  sign-up): the README says so with the setup.
- **Roles follow `AUTH_ADMINS`** at every request: in it, admin; else member. The last admin who came through the
  proxy is not made a member until another admin has come (the log says so; tried again a minute later), so there is
  always one. More → Users: disabling, enabling, deleting and undoing work; role changes, invites and reset links
  answer 409.
- **No session**: every request is whoever the header names, so signing out at the proxy (or a different person)
  takes effect with the next request. The routes of passwords, links and sessions answer 404 `reason: "proxy"`
  (`login`, `logout`, `link`, `invite`, `reset`, `password`, `sessions`, `/api/me/tokens`; `setup` answers 404
  `reason: "closed"`), and the command line's
  `login-link` and API token commands refuse. Deleting one's own account works (asked once more, no password). A disabled or deleted account
  is refused with 403 `{ error, reason: "disabled" | "deleted" }` on every route that needs a person. Last sign-in is
  written at most once a minute. The CSRF rules apply as always (the proxy's cookie goes along with other sites'
  requests).

**Other sites** (`server/auth/csrf.ts`): before a body is read, with and without sign-in, every request but `GET`,
`HEAD` and `OPTIONS` needs `Content-Type: application/json` or the header `X-Pumpernickel: 1` (403 `{ error }`
otherwise, in English): a form on another site can send neither, and a script on another site can't without CORS,
which the server never allows. The app's one change that isn't JSON, the ONT upload (`application/zip`), sends the
header. A sent `Origin` must be this server's (else 403): the same scheme, host and port as the request (the
forwarded ones where `TRUST_PROXY` believes the proxy), or `https` where the server itself sees `http` (a proxy that
does HTTPS without `TRUST_PROXY`), or `PUBLIC_URL`'s. `Origin: null` is refused. A request without `Origin` is judged
by its content type alone. The first refusal from each `Origin` is logged, with what to set if it is the app itself
behind a proxy that changes the host name. `SameSite=Lax` keeps the cookie off other sites' requests as well.

**Security headers** (`server/platform/headers.ts`, first in `createApp`): every answer (the API's, the built app's
files, refusals, downloads) has `X-Content-Type-Options: nosniff` (a file is what its `Content-Type` says: the service
worker JavaScript, the manifest a manifest), `Referrer-Policy: same-origin` (a link's address with its token goes to
no other site) and `Content-Security-Policy: frame-ancestors 'none'` (no other page shows the app in a frame); no
`X-Powered-By`. Not a whole Content-Security-Policy. (Express's own 404 page of a path nothing answers keeps its
stricter `default-src 'none'`.) Tests: `server/platform/headers.test.ts`.

**Rate limits** (see Rate limits): failed sign-ins count per address and per username, failed passkey sign-ins per
address; a signed-in person's wrong passwords (Re-authentication) per address and per person.

**Offline changes**: the offline queue's changes are replayed with the device's cookie. When the session ended in
between, they get 401 like any request: idempotency keys are per person and looked up after the sign-in check, so a
change is never replayed as someone else's.

### The API

Shapes as JSON; errors are `{ error }` in the request's language unless noted. `Me` is
`{ id, username, displayName, role: "admin" | "member", first, auth: "accounts" | "header" | "none", methods,
hasPassword, hasPin }` (`methods`: the ways to sign in this server offers, `"password"`, `"oidc"` and `"passkey"`;
empty with `AUTH=none` or `header`; `first`: whether this is the oldest account, whose is what a device kept from
before there were accounts; `hasPassword`: a password that is a way in now, so asked where one is; `hasPin`: a PIN for
switching; both false outside `AUTH=accounts`).

| Route | Request | Answers |
|---|---|---|
| `GET /api/auth/config` | | 200 `{ auth: "accounts" \| "header" \| "none", methods, setupPending, oidc?, passkeys? }` (`setupPending`: no admin can sign in yet; open the setup link from the log; `methods` has `"oidc"` only while the provider can be reached; `oidc: { name, available }` with OIDC set up; `passkeys: { origin }` while they are on) |
| `POST /api/auth/login` | `{ username, password }` | 200 `Me` + cookie; 400 (not two strings, English); 401 "Wrong username or password." (also for a name nobody has, no password, or a disabled person's wrong password); 403 `{ error, reason: "disabled" \| "deleted" }` the right password of a disabled or deleted account; 403 password login off; 404 `AUTH=none`; 429 too many failed sign-ins |
| `POST /api/auth/logout` | `{ userId? }` | 204 (also when nobody was signed in): the active person signed out, or the one `userId` names (another person on the device: they alone, the active one stays; no PIN); the cookie is deleted when no session is left on the device; 404 `AUTH=none` |
| `GET /api/auth/setup?token=` | | 200 `{ username, displayName }` (the admin it claims); 404 `{ error, reason: "closed" \| "unknown" \| "used" \| "expired" }` |
| `POST /api/auth/setup` | `{ token, username, displayName, password }` | 200 `Me` + cookie (method `setup`); 400 a field that isn't right, or a username someone else has (checked first: the link isn't spent); 404 as above |
| `POST /api/auth/link` | `{ token }` | 200 `Me` + cookie (method `link`); 404 `{ error, reason: "unknown" \| "used" \| "expired" }` (also a person disabled since); 404 `AUTH=none` |
| `GET /api/auth/invite?token=` | | 200 `{ role }`; 404 `{ error, reason: "unknown" \| "used" \| "expired" }`; 404 `AUTH=none` |
| `POST /api/auth/invite` | `{ token, username, displayName, password }` | 200 `Me` + cookie (method `invite`): the new person, with the invite's role and their own first plan; 400 a field that isn't right, or "This username is taken already." (checked first: the invite isn't spent; only after the invite was found valid, so only its holder learns whether a name is taken); 403 password login off; 404 as above |
| `GET /api/auth/reset?token=` | | 200 `{ username, displayName }`; 404 as above (also a person disabled since) |
| `POST /api/auth/reset` | `{ token, password }` | 200 `Me` + cookie (method `reset`); every other session of theirs ended, every API token revoked; 400 the password; 403 password login off; 404 as above |
| `GET /api/me` | | 200 `Me`; 401 not signed in |
| `GET /api/me/token` | | 200 `{ id, name, scope: "read" \| "write", createdAt, expiresAt }` (the API token asking; `expiresAt` null: until revoked); 404 a request without one (a session's) |
| `PUT /api/me` | `{ displayName }` | 200 `Me`; 400 not 1 to 100 characters |
| `POST /api/me/delete` | `{ password }` | 200 `{ deleteAfter }`: deleted (30 days), every session ended, this one too (the cookie deleted when nobody is left on the device); 403 wrong password (not asked of someone without one that is a way in: `Me.hasPassword`); 409 the last admin who can sign in; 429 (per address and per person); 404 `AUTH=none` |
| `POST /api/auth/password` | `{ current, next }` | 200 `{ signedOut }` (the number of other sessions ended); 403 wrong current; 401 `reason: "person"` a first password (none before) from a page not the person's; 403 `reason: "reauth"` a first password more than 15 minutes after signing in; 400 `next` too short or long; 429 (per address and per person); `current` is not needed when there is no password yet, or within 15 minutes of signing in by a link |
| `POST /api/auth/oidc/start` | `{ intent: "signin" \| "invite" \| "setup" \| "link" \| "reauth", token?, returnTo?, password? }` | 200 `{ url }` (the provider's page) + the `pn_oidc` cookie; 400 intent; 401 `link` or `reauth` without a signed-in person, or for a page of someone else (`reason: "person"`); 403 `link` without a recent sign-in (`reason: "reauth"`) or with a wrong password; 404 an invite or setup link that doesn't work (`reason` as above, `closed`), or no OIDC (`reason: "off"`); 429 `link` (per address and per person); 503 the provider can't be reached (`reason: "unavailable"`) |
| `POST /api/auth/passkeys/start` | `{ intent: "signin" \| "add" \| "invite" \| "setup" \| "reset", token?, username?, displayName?, password? }` | 200 `{ options }` (for `navigator.credentials`) + the `pn_passkey` cookie; 400 intent, a field, a username taken; 401 `add` without a signed-in person, or for a page of someone else (`reason: "person"`); 403 `add` without a recent sign-in (`reason: "reauth"`) or with a wrong password; 404 a link that doesn't work (`reason`), the setup closed, passkeys off (`reason: "off"`); 409 `too-many` (20); 429 `add` (per address and per person) |
| `POST /api/auth/passkeys/finish` | `{ response, name? }` | 200 `Me` + cookie (`signin`, `invite`, `setup`, `reset`; method `passkey`), 201 `{ id, name, createdAt, lastUsedAt, backedUp, removable }` (`add`); 400 `reason: "flow"` (missing, changed, ended or used), `failed` (a new passkey refused), a username taken meanwhile; 401 `unknown` (no such passkey here), `failed` (refused), `signed-out` (`add`: not the same person and session any more), `person`; 403 `disabled` / `deleted` (only after the passkey checked out); 404 a link that doesn't work any more; 409 `taken`, `too-many`; 429 failed ones per address |
| `GET /api/auth/passkeys` | | 200 `[{ id, name, createdAt, lastUsedAt, backedUp, removable }]`, the person's at the current RP ID (`backedUp`: synced; `removable`: not the last way in) |
| `PUT /api/auth/passkeys/:id` | `{ name }` | 200 the row; 400 not 1 to 60 characters; 404 none of the person's |
| `DELETE /api/auth/passkeys/:id` | | 204; 404 none of the person's; 409 `lastWayIn`, `lastAdmin` |
| `GET /api/auth/device` | | 200 `{ people: [{ id, username, displayName, hasPin, active }] }`, signed in on this device, oldest sign-in first (no cookie: `[]`) |
| `POST /api/auth/switch` | `{ userId: string \| null, pin? }` | 200 `Me` (now active); 204 `null`: nobody active (lock); 400 `userId`; 401 no device; 403 `{ reason: "pin", triesLeft }` (none sent, wrong, or tries still being checked), `{ reason: "pin-locked" }` (the fifth wrong: signed out on this device); 404 `signed-out` (not signed in on this device, ended, disabled) |
| `PUT /api/me/pin` | `{ pin }` | 204; 400 not 4 to 6 digits |
| `DELETE /api/me/pin` | | 204 |
| `GET /api/auth/oidc/callback` | `?code&state` or `?error` from the provider | 302 to the app (above); 404 no OIDC |
| `GET /api/auth/identities` | | 200 `[{ id, provider, email, createdAt, removable }]` (`provider`: `OIDC_NAME`; `removable`: not the last way in) |
| `DELETE /api/auth/identities/:id` | | 204; 404 none of the person's; 409 `lastWayIn`, `lastAdmin` |
| `GET /api/auth/sessions` | | 200 `[{ id, current, userAgent, method: "password" \| "link" \| "setup" \| "invite" \| "reset" \| "oidc", signedInAt, lastUsedAt, endsAt }]`, the person's sessions on every device, last used first |
| `DELETE /api/auth/sessions/:id` | | 204 (the asking device's own: as signing out); 404 none of the person's |
| `GET /api/me/tokens` | | 200 `[{ id, name, scope: "read" \| "write", createdAt, lastUsedAt, expiresAt }]`, the person's API tokens that haven't ended, newest first (`lastUsedAt` null: never used; `expiresAt` null: until revoked); never a token; 404 `AUTH=none`, `header` (`reason: "proxy"`) |
| `POST /api/me/tokens` | `{ name, scope: "read" \| "write", expiresAt?, password? }` | 201 `{ id, name, scope, token, createdAt, expiresAt }` (`token` in this answer only; `expiresAt` in UTC); 400 the name (not 1 to 60 characters), scope (English), `expiresAt` not a time with its zone (English) or not after now; 401 `reason: "person"` from a page not the person's; 403 `reason: "reauth"` / wrong password (Re-authentication); 409 `reason: "too-many"` (10 already); 429 (wrong passwords, per address and per person); 404 `AUTH=none`, `header` |
| `DELETE /api/me/tokens/:id` | | 204, revoked; 404 none of the person's (another's alike); 404 `AUTH=none`, `header` |

The admin's routes (`Person` = `{ id, username, displayName, role, createdAt, lastSignInAt, disabledAt, deleteAfter,
you }`, `you`: the admin asking; times ISO; a member gets 403, `AUTH=none` 404):

| Route | Request | Answers |
|---|---|---|
| `GET /api/admin/users` | | 200 `[Person]`, oldest first |
| `PUT /api/admin/users/:id/role` | `{ role: "admin" \| "member" }` | 200 `Person`; 400 role (English); 404 no such person; 409 the last admin who can sign in, or `AUTH=header` (`AUTH_ADMINS` decides) |
| `POST /api/admin/users/:id/disable` | | 200 `Person` (a second time keeps the first moment); 404; 409 oneself, or the last admin |
| `POST /api/admin/users/:id/enable` | | 200 `Person`; 404; 409 deleted (undo the delete instead) |
| `POST /api/admin/users/:id/delete` | | 200 `Person` with `deleteAfter` 30 days on (a second time keeps it); 404; 409 oneself, or the last admin |
| `POST /api/admin/users/:id/restore` | | 200 `Person`, enabled; 404; 409 not deleted |
| `POST /api/admin/users/:id/reset-link` | `{ password? }` | 200 `{ link, expiresAt }` (`link`: `PUBLIC_URL/reset?token=…`, or `/reset?token=…` without it: the page adds its own address); 401 `reason: "person"` from a page not the admin's; 403 neither password sign-in nor passkeys on; 403 `reason: "reauth"` / wrong password (Re-authentication); 404; 409 disabled, or `AUTH=header`; 429 (wrong passwords, per person) |
| `GET /api/admin/invites` | | 200 `[{ id, role, note, createdAt, expiresAt, createdBy }]`, the open ones (not used, withdrawn or expired), newest first; `id` is the token's SHA-256 (never the link), `createdBy` a username |
| `POST /api/admin/invites` | `{ role, note?, password? }` | 201 `{ link, invite }` (the link only in this answer); 400 role, or a note over 100 characters; 401 `reason: "person"` from a page not the admin's; 403 no way to accept it (password sign-in off, no OIDC, no passkeys); 403 `reason: "reauth"` / wrong password (Re-authentication); 409 `AUTH=header`; 429 (wrong passwords, per person) |
| `DELETE /api/admin/invites/:id` | | 204; 404 no such open invite |

Every route behind the sign-in answers 401 `{ error: "Please sign in." }` without one, 401 `{ error, reason: "token" }`
with a refused API token; a change from another site 403 (above). A request may say whose data it is for with
`X-Pumpernickel-Person: <user id>` (the app sends it with every request of a signed-in person's page and offline
queue): when someone else is the device's active person by now (signed in in another tab, or switched), it is answered 401 `{ error, reason: "person" }` instead, so a page or a queued
change of one person never reads or writes another's data. Without the header, the active person's answer as before.
The public routes that act for the signed-in person check it too (`server/platform/request-em.ts`): adding a passkey (start and
finish) and linking a provider's login need it, and refuse a request without it the same way (`notTheirPage`: the app
always sends it, so only an old version of a page or a script doesn't), as setting a first password and an admin's
reset link and invite do (behind the sign-in, so a header naming someone else is refused already); signing in again with the provider refuses
one that names someone else (`namesSomeoneElse`). Who sends no header
(sign-ins, `GET /api/me`, the switcher's routes) acts on what it names itself: `switch` and `logout` take a `userId`.

- Tests: `server/auth/` — `passwords.test.ts`, `cookies.test.ts`, `settings.test.ts`, `entities.test.ts` (on every
  database), `routes.test.ts` (sign-in and out, the cookie's flags, expiry, last use, two people on a device, the
  password, sessions, the 401 for every route), `setup.test.ts` (the start, the setup routes), `link.test.ts` (the
  command line), `csrf.test.ts`,
  `limits.test.ts` (failed sign-ins with the real numbers; an API token's requests per person, its refused ones not in
  the stricter groups), `sessions.test.ts`
  (pruning, also API tokens, on every database), `api-tokens.test.ts` (a token's person and nobody else's, refused
  tokens with and without a cookie, the token over the cookie, other schemes, disabled and deleted people, read and
  write, the instance's routes (`requireAdmin` at the module), a token's end as stored and read (at the module), `GET /api/me/token`, last use, `AUTH=none` and `header`; a walk of the Express app's
  routes against the allowlist, other letters, a trailing slash, encodings and traversal; making one (shown once, never
  listed, never kept for an `Idempotency-Key`, its name, scope and end checked, re-authentication, 10 at most),
  listing and revoking (only one's own)),
  `api-tokens-cli.test.ts` (the command line's `api-token`, `api-tokens`, `revoke-token` on the file the server has
  open, their refusals and usage),
  `links.test.ts` (making and checking links: lifetimes, a reset link replacing the one before, the maker an admin),
  `redeem.test.ts` (at the module: using a link of each kind once, unknown, used, expired, two at once; the setup
  closed, before and as it is used; the invited person, their role and start; a reset ending every session and
  revoking every API token, with a password or a passkey; each way in stored, a username or a way in taken), `ways-in.test.ts` (at the module: re-authentication
  before adding a way in and at a flow's finish, adding a passkey or a login, removing one, never the last, what counts
  as one; a non-UUID id and two removals at once on every database; the routes keep one case per answer),
  `people.test.ts` (every `/api/admin` route refused to a
  member, the list, invites, reset links, roles and the last admin, disabling and deleting (sessions ended and API tokens
  deleted at once), one change at a time),
  `invite.test.ts` (an invite and a reset link used with a password, the fields first, the answers to a link that
  doesn't work; signing in disabled or deleted), `account.test.ts` (the name,
  deleting one's own account), `oidc.test.ts` (against a small provider of the tests, `fake-oidc.ts`: the flow's
  parameters and cookie, invited only, invites and the setup link with the provider, state, nonce, issuer, audience,
  expiry, a foreign key, replays, linking and the last way in, `PASSWORD_LOGIN=false`, a provider down),
  `header.test.ts` (untrusted peers and forged `X-Forwarded-For`, new names, e-mail-shaped names, taking over the first
  admin, `AUTH_ADMINS` and the last admin, disabled and deleted, the routes that are off, CSRF), `purge.test.ts` (on every database: only after the 30 days, every row of theirs and
  nobody else's), `passkeys.test.ts` (with a software authenticator of the tests, `fake-authenticator.ts`: the options
  and cookie, every flow and intent, refused answers and what the log says of them, the counter, a page of someone
  else, synced passkeys, disabled and deleted, invites, setup and reset links, the list, another RP ID, passkeys off,
  the rate limit), `switch.test.ts` (who is on the device, switching, lock, the PIN: format, counted before checked,
  six wrong at once, the fifth ending the session, never logged, never a way in; signing out another; the routes off
  with `AUTH=header` and `none`), `limits.test.ts` (also: a username in the body of a
  signed-in person's route counts nothing of its own). `server/admin-data.test.ts`: an admin's answers and export hold only their own rows;
  `server/setup/people.test.ts`: the first run's steps per person and per instance, starter content per person. The other
  tests run with `AUTH=none` (`appWithoutLogin`, `server/testing/test-databases.ts`) or a signed-in person
  (`signedInCookie`); `server/isolation.test.ts` signs A and B in through `POST /api/auth/login` (and once, on SQLite,
as two names of a proxy with `AUTH=header`).

### The app

**Pages outside the app** (`client/app/Root.tsx`, `client/accounts/signin/`): while nobody is signed in on the device, every address
shows the sign-in page; once signed in, the page of that address opens. It is shown in the device's last language and
theme, offers what `GET /api/auth/config` lists (a password form; "Sign in with <OIDC_NAME>" below it, off with a
note while the provider can't be reached, and alone with `PASSWORD_LOGIN=false`; "Sign in with a passkey" likewise,
where passkeys work (`passkeysHere`: on, the browser has WebAuthn, and the page is at `PUBLIC_URL`'s origin; else a
note where they work); a cancelled passkey is a calm "Cancelled.", not an error; the message of a `?oidc=` the
callback sent, taken out of the address once shown), and says
when there is no connection (instead of a failed sign-in; it tries again when the browser is back online), when the
server isn't set up yet (`setupPending`: a note on the setup link, the form stays for others), when password sign-in is
off (no form), and the server's refusals (wrong password, too many tries, a disabled or deleted account). No "forgot
password": a hint to ask the admin for a reset link. `/setup/admin?token=…`, `/login/link?token=…`, `/invite?token=…`
and `/reset?token=…` are the links' pages, whoever is signed in. The invite page asks `GET /api/auth/invite` (it says
whether the invite is an admin's), then a username, a name to show and a new password twice, and signs the new person
in: the app then opens their own first run. The reset page shows whose account it is (`GET /api/auth/reset`), asks a new
password twice and signs them in. Both say why a link doesn't work and that each works once (7 days, 24 hours). the setup page fills in the admin (`GET /api/auth/setup`), asks a name to
show and a new password twice (compared on the device, the rest checked by the server, a refused field leaves the link
working) and signs them in; the link page sends the token once when it opens (`POST /api/auth/link`), then offers to
set a password with no current one ("Not now" opens the app). A link that doesn't work says why and how to get a new
one. The invite and setup pages have "Sign up with …" and "Set up with …" when OIDC is set up (without the password
form with `PASSWORD_LOGIN=false`). With `AUTH=header` there is no form: "Not signed in", the proxy didn't say who
(signed out there, or the app opened past it), with Try again; a disabled or deleted account shows the server's reason.
`accounts/account.ts` holds who is signed in: at start the person of the last start at once (so the app opens offline),
then `GET /api/me`.

**More** (with `AUTH=accounts` or `header`): the person on top ("Signed in as", display name, username, Admin), opening
**More → Account** (`client/accounts/AccountPage.tsx`), every person's: the name to show (`PUT /api/me`, shown at once on More),
a new password (current, new, new again; the current may stay empty, the server decides; then how many other devices
were signed out), the signed-in devices (`GET /api/auth/sessions`: browser and system from the User-Agent,
`client/common/user-agent.ts`; last used; this device marked; another one signed out with `DELETE /api/auth/sessions/:id`),
**Linked sign-ins** with OIDC (`GET /api/auth/identities`: the e-mail address or "<name> login", when linked; Link my
<name> login, which goes to the provider and back to `?oidc=linked` or what went wrong; Unlink, not on the last way
in), the downloads of one's data (as on More → Data), and **Delete my account** (the password where it is a way in,
asked once more; then as signing out: the person's data on the device deleted, the sign-in page). Without password
sign-in there is no password card; with `AUTH=header` neither password, linked sign-ins nor devices, and instead of
**Sign out** (at the bottom of More) a line: the proxy signs you out. **Passkeys** (where they work): the list (name,
added, last used, "synced"), Rename, Remove (asked first; off with a note on the last way in), and Add (named after
the browser; the device's own "already has a passkey for you" said as such); adding and linking ask "Your password"
of someone who has one, and offer **Sign in again** (a passkey or the provider: `SignInAgain.tsx`) to someone who
hasn't, when the server answers `reauth`. Setting a first password does the same. **PIN for switching**: set or
change (twice, 4 to 6 digits), remove; it says what it protects and what not (The switcher). The invite, setup and
reset pages have "Sign up with a passkey", "Set up with a passkey" and "Use a passkey instead" (the names checked
first; alone with password sign-in off); the sign-in link's page "Add a passkey".

**More → Users** (`client/accounts/UsersPage.tsx`, an admin's; at its address a member sees More): **Invite someone** (member or
admin, for whom; the link shown once with Copy, then gone), **Open invites** (role, for whom, until when, by whom;
Withdraw), and **People** (name, username, You, Admin, Disabled or Deleted with the day its data goes; joined, last
signed in). Per person, by state: Make admin / Make member, Reset link (shown once under them), Disable, Delete; a
disabled one Enable; a deleted one Undo delete; one's own row only the role. Disabling, deleting and a role change are
asked first. The server's refusal (the last admin) shows under the person. More than 15 minutes after signing in,
making an invite or a reset link asks "Your password" (someone with one) or offers "Sign in again", then makes it. With `AUTH=header` there is no inviting,
no role change and no reset link (the proxy and `AUTH_ADMINS` decide those). More → Data shows a member the food country
and the food data, but only an admin changes the country or starts the import.

**On the device**, each person's data is kept apart, under their user id (`client/common/person.ts`,
`client/offline/person-data.ts`):

| What | Before sign-in | Now | The device's own |
|---|---|---|---|
| Who the app is for | (one person) | localStorage `person` (their `Me`; none while nobody is signed in) | yes |
| Units | localStorage `units` | `person:<id>:units` | |
| Language | `language` | `person:<id>:language` | `language`: the last chosen on the device, for the sign-in page |
| Theme | `theme` | `person:<id>:theme` | `theme`: as the language |
| The Monday check-in closed | `check-in-dismissed` | `person:<id>:check-in-dismissed` | |
| The server's version last seen | `appVersion` | `appVersion` | yes (not a person's) |
| The offline queue, temporary ids, saved foods and suggestions | IndexedDB `training-offline` | IndexedDB `pumpernickel-offline-<id>` | |
| Saved API answers | Cache `api` | Cache `api-<id>` | |

- Every request of a person's page and offline queue says whose data it is for, `X-Pumpernickel-Person: <id>` (also
  the ONT upload and the barcode lookup, which use `fetch` directly). The server answers 401 when someone else is the
  device's active person (above), and the service worker keeps the answer in that person's cache and answers only from
  it; a request without the header (nobody signed in, `GET /api/me`, signing in) goes to the network only, and
  `/api/me` and `/api/auth/*` are never kept.
- **A 401** of any request made for the person: the app asks `GET /api/me` again (without the header). Nobody signed
  in: the sign-in page, saying they were signed out, the username filled in. Their saved API answers (cache
  `api-<id>`) and saved foods (the offline database's `data`) are deleted from the device, so whoever uses a shared
  device next doesn't find them after a session ended elsewhere (signed out everywhere, a new password, the account
  disabled); their queue (and its temporary ids) and their own settings stay, and the queue waits (a write refused
  with 401 is kept, not shown as refused). It is sent when they sign in again,
  and only then: someone else signing in gets their own database, settings and cache, and never sees or sends the
  first one's. Someone else signed in on the device meanwhile (another tab): the page shows that person's data. A
  change the server refuses as another site's (a proxy changing the address, CSRF above) shows a message about the
  proxy settings, not the sign-in page.
- **Signing out** (More → Sign out): the queue is sent first if it can be; then the app asks, and with changes still
  not sent says how many and that they are lost ("Sign out anyway"). `POST /api/auth/logout` (needs a connection:
  offline it says so and deletes nothing), then the person's data on the device is deleted: their IndexedDB database
  (queue included), cache `api-<id>` and `person:<id>:*` keys. Nobody is signed in then; the device's `language`,
  `theme` and `appVersion` stay.
- **From before sign-in**: at the first start of this version the unprefixed settings are put aside
  (`legacy-settings`; `units` and `check-in-dismissed` removed, `language` and `theme` stay as the device's; the
  marker `storage` = `per-person`). The **oldest account** (`Me.first`: the one the migration to accounts gave every
  row, kept by id in `device_data_owner`; removed, nobody inherits it) gets them when it signs in on the device, the database `training-offline` (copied into theirs, then deleted:
  waiting changes included) and the cache `api` (likewise): the app had one person, that account now. A waiting change
  the app of before kept as refused is waiting again, and is sent: that app is still the one running when the server
  has been updated, sends its queue, gets 401 "Please sign in." and knows that only as a refusal. Anyone else
  signing in first, another admin too, gets none of it (it waits for that account). The
  first start after the update needs a connection (nobody is known on the device yet). `AUTH=none` works the same,
  for the first person.
- Tests: `client/accounts/account.test.tsx` (signing in, a session ending mid-way, someone else signing in, another tab, offline,
  AUTH=none, German), `client/accounts/signin/passkeys.test.tsx` (every page's passkey with the software authenticator in
  place of the browser's: signing in, up, set up, reset, adding and its password or "Sign in again", the list,
  another origin, no WebAuthn, German), `client/accounts/Switcher.test.tsx` (the switcher and chooser: switching with and
  without a PIN, wrong PINs and the lockout, lock, Add person and Cancel, signing out another, other tabs, no
  connection, nothing of one person shown or sent as the other's, also of answers and changes still on their way, a
  stale page of the person before), `client/accounts/UsersPage.test.tsx` (More → Users, also the password asked for a link), `client/accounts/signin/pages.test.tsx` (the setup, sign-in, invite and reset links; signing in disabled),
  `client/accounts/signin/oidc.test.tsx` (the provider's buttons on the sign-in, invite and setup pages, its answers, linking
  in More → Account, `PASSWORD_LOGIN=false`, German; with the tests' provider), `client/accounts/signin/header.test.tsx`
  (`AUTH=header` behind a stand-in proxy: More, Account, Users, not signed in, refused), `client/accounts/AccountPage.test.tsx`
  (More → Account: the name, the password, devices, downloads, deleting one's account; signing out with and without
  waiting changes), `client/offline/person-data.test.ts` (the move from
  before sign-in, people apart, a 401 in the queue, deleting a person's), `client/sw.test.ts` (a cache per person),
  against the real API in `AUTH=accounts` (`startAccountsTestApi`, `client/testing/test-api.ts`).

## Rate limits

The server limits how many requests one client may make (`server/platform/rate-limit.ts`, with
[express-rate-limit](https://github.com/express-rate-limit/express-rate-limit)). It is on by default. It slows down
abuse and keeps one client from starving the others. Failed sign-ins have stricter groups of their own.

| Group | Routes | Per client |
|---|---|---|
| `general` | every request (API, pages, built files) except `/api/health` | 1,000 a minute |
| `ontImport` | `POST /api/import/ont` (dry run and import) | 10 in 15 minutes |
| `foodImport` | `POST /api/foods/import` (More → Data → rebuild; not the `GET` the page polls) | 5 an hour |
| `export` | `GET /api/export*` (JSON, training CSV, diary CSV) | 20 in 15 minutes |
| `live` | calls to other servers: `GET /api/foods/barcode/:code`, `/api/foods/search-other`, `/api/foods/ref/:id` (Open Food Facts), `POST /api/reminders/test` (ntfy); one count for all four | 30 a minute |
| `signIn` | failed tries of a password or a passkey: `POST /api/auth/login`, `POST /api/auth/passkeys/finish`, and the routes that ask a signed-in person's password (`POST /api/auth/password`, `POST /api/me/delete`, adding a passkey, linking a provider's login) only with a wrong password (a 403 `reauth`, a 400, a 401 `person` or a passkey being added that fails is no guess and counts nothing); per address | 10 in 15 minutes |
| `signInName` | the same, per username tried (a name nobody has alike), from any address: `POST /api/auth/login`; not from a device the person of that name has signed in on (Known devices) | 10 in 15 minutes |
| `signInPerson` | the same for the routes of a signed-in person, per person (a username in the body counts for nothing there); on an admin's reset link and invite only a wrong password counts, and only here (not per address) | 10 in 15 minutes |

- **Why these numbers** (measured in the client tests, counting the requests against the real API): opening the app
  makes 8 API requests, plus about 60 for the built files on a first visit (the service worker caches the shell);
  switching pages 4–8; typing a food name slowly 2 per key (the search and the combos); the offline queue sends its
  changes back to back, one request each (200 in under a second on a laptop), then the pages reload (about 10). The
  general limit is about 10 times a busy minute (~100: opening the app, a few pages, a food search) and lets a queue
  of several hundred changes go out at once. An ONT import is 2 uploads (dry run, import) of up to 64 MB each; an
  export or a rebuild is a click. The Open Food Facts calls also keep OFF's own limits for the whole server
  (`server/food-data/live.ts`: 60 products, 8 searches a minute). The other tests run with these limits (`createApp`'s
  default); they also pass with half of each.
- Each group counts on its own; a request to a stricter route counts in `general` too. Counts are kept in memory
  (a restart resets them); a window starts with a client's first request in it.
- **API tokens**: a token's request that is refused (API tokens: a refused token's 401, a read token's change or a
  route a token doesn't reach, 403) counts in `general` only, not in `ontImport`, `foodImport`, `export` or `live`, so
  a program's requests that do nothing never use up its person's count there and lock their own browser out (the
  stricter groups' `skip`, `tokenRefuses` in `server/auth/api-tokens.ts`, which `tokenScope` decides by too). A
  token's request to a route it does reach counts as its person's (`GET /api/foods/ref/:id` in `live`).
- **Headers**: every counted answer has `RateLimit` and `RateLimit-Policy` (IETF draft 8, each group by name, e.g.
  `RateLimit: "general"; r=998; t=59, "export"; r=19; t=899`); no `X-RateLimit-*`. Over the limit: HTTP 429 with
  `Retry-After` (seconds); for `/api/*` the body is `{ error }` in the request's language like other errors ("Too many
  requests. Try again in a minute." / "Zu viele Anfragen. …", `shared/i18n/`), for pages plain text.
- **`/api/health`** is not limited: the container's healthcheck asks it from 127.0.0.1, which can be everyone's
  address (a proxy in the container's network), and its answer costs no more than a 429.
- **The app with a 429**: a queued change is never refused for it. It stays queued and the queue waits for
  `Retry-After` (at most 5 minutes; else the `RateLimit` reset, else a minute), then goes on in order
  (`client/offline/queue.ts`); a change sent straight away is queued the same way. A read shows the saved data if
  there is any (the service worker's copy or this session's answer, "Offline — showing saved data"), else the
  server's message. Other writes (foods, plan, …), the barcode lookup and the ONT upload show the server's message.
- **Failed sign-ins**: `signIn`, `signInName` and `signInPerson` count only answers of 400 and above (express-rate-limit's
  `skipSuccessfulRequests`), so a right password never uses one up. Over either, the sign-in is refused (429, "Too many
  failed sign-ins. Try again in 15 minutes.") even with the right password, until the window ends. The answers to a
  name nobody has and to someone's are the same, counts included. 10 in 15 minutes leaves 960 guesses a day per address
  and per name. A household behind one address shares the `signIn` count: one person typing wrong 10 times locks the
  others out for up to 15 minutes.
- **Known devices** (`server/auth/known-devices.ts`, table `known_devices`): a device the person of the username has
  signed in on before is neither counted nor refused by `signInName` (the address's `signIn` still holds), so wrong
  passwords for someone's name from elsewhere never lock them out of their own phone. The right password alone never
  passes a limit (that would tell a guess that is right). Known is a device whose cookie `pn_known` (`HttpOnly;
  SameSite=Strict; Path=/api/auth/login`, a year, `Secure` as `pn_device`) holds a token the server made at a sign-in
  there that worked (any way of signing in), for that person: the table keeps its SHA-256 per person (`token_hash`,
  `user_id` ON DELETE CASCADE, `created_at`, `last_sign_in_at`; unique per token and person). Every sign-in gives the
  device a new token (the rows of the one before move to it): a token the client chose, or one another device knows,
  is never kept, and a token nobody signed in with is nobody's. A row goes a year after the person last signed in
  there (pruned with the sessions). Signing out leaves it.
- **Who a client is**: the signed-in person (`person:<id>`), by a session or an API token alike, wherever the requests
  come from; else (not signed in, a refused token, `AUTH=none`) its IP address (IPv6: its /56 network) as Express sees
  it. Behind a reverse proxy that is the proxy's address, so **all clients share one count**: fine for one person, but
  set `TRUST_PROXY` when others can reach the app. It is passed to Express's `trust proxy` and says which `X-Forwarded-For` entries to believe: `1` (the
  number of proxies in front, usually 1), or the proxies' addresses, subnets and Express's keywords (`loopback`,
  `linklocal`, `uniquelocal`), comma-separated; `false` or unset: none (the default). Set it only when every request
  comes through the proxy: one that reaches the app directly could name its own address. `true` believes all of them,
  so a client can make up its own address: the server warns at start, prefer a number or the addresses. A value
  Express can't read stops the start with a message. express-rate-limit's own checks of `trust proxy`,
  `X-Forwarded-For` and `Forwarded` are switched off on purpose (they would log the shared count behind a proxy,
  which is intended without `TRUST_PROXY`).
- **`RATE_LIMIT`**: unset or `on` → the limits above; `off` → none, failed sign-ins included (the server says so at
  start); a number above 0 →
  every limit times it (`2` for twice as many, e.g. a household behind one address). A typo stops the start.
- Tests: `server/platform/rate-limit.test.ts` (headers, 429 and its language, pages, `/api/health`, the stricter groups with
  the real numbers, clients behind a proxy, `RATE_LIMIT`, `TRUST_PROXY`); `server/auth/limits.test.ts` (failed
  sign-ins, per person after signing in, an API token's refused requests); `client/offline/queue.test.ts` (a 429 keeps
  changes queued and they go out after `Retry-After`; reads); `client/offline/http.test.ts`; `client/sw.test.ts`.
  `createApp(orm, foods, { rateLimit: { rules, scale } })` takes other numbers for a test.

## Database

Everything you enter is in one database, `training.db`: a SQLite file by default, or PostgreSQL with `DATABASE_URL`
(README.md, "Database"). `foods.db` is separate, always SQLite, and not described here (Food data).

- **ORM**: the server reads and writes `training.db` only through MikroORM 7. Each table is an entity, defined with
  its feature (`Weight` in `body/entities.ts`, …); `server/entities.ts` lists them all. On SQLite the ORM opens the file
  itself, on one connection, with foreign keys switched on (`server/platform/orm-sqlite.ts`, on `node:sqlite`); on PostgreSQL
  it uses `pg`.
- **Write-ahead log (SQLite)**: once a file is opened and its tables are up to date (a file that is refused is left
  as it was), it is switched to `journal_mode = WAL`, with `synchronous = NORMAL` (`writeAhead`,
  `server/platform/orm-sqlite.ts`): the server and the command line share the file, and a reader isn't held up by a write nor
  a write by readers. While the server runs, recent commits are in `training.db-wal` next to the file, so copying
  `training.db` alone then is not a backup (the backup command is: Backup). Closing the database (the server's stop, `shutdown.ts`) writes the log
  into the file and removes it: after a clean stop `training.db` alone is complete. A database in memory (the tests)
  has no log.
- **Backup**: `node server/cli.ts backup <file>` (in the container:
  `docker compose exec pumpernickel node server/cli.ts backup /data/backup-2026-12-18.db`) writes a copy of the
  SQLite file to file, also while the server runs (`server/platform/backup.ts`). It reads the server's environment
  (`DATABASE_URL` or `DB_PATH`) and copies with SQLite's online backup API (`node:sqlite`'s `backup()`) in one step:
  one read transaction, so the copy is the database as of one commit, with what is only in the write-ahead log yet,
  while the server goes on writing (in several steps, a write between two would start the copy over). The file must
  not exist (it is made exclusively, never overwritten: `<file> is there already: a backup never overwrites a file.
  Choose a new name.`); a copy that fails is removed. Without a database there: `There is no database at <path>.`
  With PostgreSQL it copies nothing: `DATABASE_URL is PostgreSQL: back it up with pg_dump (README.md, "Data and
  backups").` Prints `Backed up <database> to <file>.`; exit codes 0, 1 (refused), 2 (usage).
- **Dry run of the migrations**: `node server/cli.ts migrate-dry-run <file>` runs the migrations of the version it
  ships with on a copy of a SQLite file, never on the file itself (`server/platform/dry-run.ts`), e.g. a new image's
  on a backup before the server is restarted on it: `docker run --rm --network none -v <data>:/data <new image> node
  server/cli.ts migrate-dry-run /data/backup.db`. The copy is made with the backup's API (so the file may be the
  server's, while it runs) in a folder of its own in the system's temporary folder (`TMPDIR`), and is removed at the
  end, also when something fails. It is brought up to date as the server's start does it (`openDatabase`: the
  migrations, an old file adopted first, then what every start makes, such as each person's first plan), its rows
  counted and checked with SQLite's `pragma integrity_check` and `pragma foreign_key_check`, before the migrations and
  after: a problem the file had before them already is no problem of the migrations, and fails nothing. It prints what
  was applied (`- applied migration <name>`, or `- no migration to apply: the file is up to date`), each table whose
  rows changed (`- plans: 2 → 3`; `- kept_apart: a new table, 0 rows`; `- weights: 5 → 4 (fewer)`; a table gone with
  rows in it is fewer too), the checks after the migrations (`ok`, or each problem, at most 20 of each, with how many
  were there before them: `foreign_key_check: 2 rows whose parent row is not there, 1 of them there before the
  migrations already`; `integrity_check: ok (before the migrations: 1 problem)`; rows without their parent compared by
  table and parent, as a rebuilt table may number its rows anew), and then `No table lost rows, and both checks pass.`
  (exit code 0; when the file had problems, `No table lost rows, and the migrations made no new problem (the file had
  some before them: above).`) or `Failed: …` with what failed (`rows were lost (<tables>)`, `integrity_check found new
  problems`, `foreign_key_check found new rows without their parent`; 1). Migrations that throw: `The dry
  run failed on the copy of <file>: <error>` (1); no file there: `There is no database at <file>.` (1); 2 for the
  usage. Images older than the command don't have it (the usage, exit code 2).
- **Row counts**: `node server/cli.ts row-counts [file]` prints the rows of each table of a SQLite file (by default
  the server's, `DATABASE_URL` or `DB_PATH`), SQLite's own tables left out, as JSON by table name, e.g.
  `{ "plans": 3, "weights": 120 }` (`server/platform/row-counts.ts`). It reads in one transaction, so it may run while
  the server runs and sees the file as of one commit, and it never writes the file: with a `-wal` next to it (the
  server has it open, or stopped without closing it) on a read-only connection, as one that may write would, closing
  last, write the log into the file; else on a connection that may not write (`PRAGMA query_only`), as a read-only one
  would leave `-wal` and `-shm` files next to a file nobody else has open. No file there:
  `There is no database at <file>.`, one that isn't SQLite: `<file> is not a SQLite database.`, PostgreSQL:
  `DATABASE_URL is PostgreSQL: row-counts counts the rows of a SQLite file.` (exit code 1). The deploy compares them
  before and after (Develop, "Deploy").
- **Migrations**: the tables are made and changed only by migrations, one set per database
  (`server/migrations/sqlite`, `server/migrations/postgres`, each starting with a baseline). They run on every start,
  before the server listens. After changing an entity, `npm run migrations -- create <name>` writes the migration for
  both databases; `npm run migrations -- check` (also in CI) fails when the entities and the migrations disagree.
- **Adopting an old file**: a SQLite file from before the migrations (0.1.x) has tables but no migrations table. On its
  first start it is adopted once (`server/platform/legacy-schema.ts`): brought to the last shape the old code made, checked
  against the baseline, rebuilt exactly as the baseline makes its tables, with all rows, and marked as at the
  baseline, in one transaction. A file that doesn't match is refused with what is wrong and left unchanged; a file of
  another app is refused too. Then the later migrations run as on any database.
- **Same answers on both**: the API answers the same on SQLite and PostgreSQL. The rules for that (transactions, ids,
  upserts, flags, dates, ordering, rounding, raw SQL) are at the top of `server/platform/orm.ts`. Two known differences:
  ids are not reused on PostgreSQL (a deleted or failed insert's id stays gone), and `/api/export.json` lists rows of
  tables without an `id` in key order on PostgreSQL (a food's barcodes by food and position), in the order they
  were written on SQLite (`server/export/export.ts`).
- **Requests**: each request has an EntityManager of its own (`requestEm()`, `server/platform/request-em.ts`), the person's it
  is for; data functions take it as a parameter. Ids and dates from a request are checked before they reach a query.
- **Tests**: `server/testing/test-databases.ts` gives each test a fresh database: SQLite in memory by default, PostgreSQL with
  `TEST_DATABASE_URL` (`pglite` or a `postgres://` URL). Tests that compare the databases run on all of them
  (SQLite in memory, a SQLite file, PGlite). Each test file's PGlite starts from a saved copy of a migrated one
  (`server/testing/test-pglite.ts`, in `node_modules/.cache`, made again when the migrations change). A server test
  has 15 s, room for a machine busy with other runs (`vite.config.ts`; a page test 20 s; a server hook 30 s, as a
  file's `beforeAll` may build a foods database), and 4 times that on PGlite,
  about 3 times as slow as SQLite in memory and slower still on a busy machine (`describeDatabases` gives the tests on
  each database its time; with `TEST_DATABASE_URL=pglite` every test of a file that uses the databases has it); a long
  test (`longTest(ms)`) 4 times its time on PGlite too, and 10 times on a PostgreSQL server, where every query is a
  round trip. Each test has an ORM of its own, which refuses every query once the test is over: a test that ran out of
  time goes on, but what it still sends reaches no other test (on PostgreSQL a file's tests share the tables, emptied
  for each test). A transaction it has open then rolls back, unless the test's own code catches the refusal and goes
  on; either way it ends before the next test empties the tables. So cleanup that touches the database goes in an
  `afterEach` or a fixture, or in an `onTestFinished` registered after `open()` (they run last first); one registered
  before `open()`, an `onTestFailed` or an `afterAll` is refused. The tests hash passwords and PINs at scrypt N=2^10
  instead of 2^15, and `vi.waitFor` keeps trying for 5 s, as Testing Library's waits do
  (`server/testing/test-setup.ts`). Test runs on one machine take turns, from any checkout or worktree
  (`scripts/test-lock.ts`, `/tmp/pumpernickel-tests.lock`): a run that finds another going says whose it is and waits
  for it; not in watch mode, nor with `TEST_LOCK=off`.

**Users and ownership.** Everything someone enters is theirs; nobody else's request reads it, changes it or names it.

- **People in the data**: a `users` table (`server/platform/users.ts`; ids are UUIDs, `uuid` on PostgreSQL, text on SQLite),
  and `user_id` on every table of someone's data, child tables included (not on `users`, `instance_settings`, the sign-in tables and the
  migrations' list): NOT NULL, a foreign key to `users` with ON DELETE CASCADE, the first column of the table's keys
  (a date is unique per person, a name of an exercise, group, band or supplement per person, a barcode per person, …).
  Integer ids stay unique across everyone. Deleting a person deletes every row of theirs, in every table, and nothing
  of anyone else's. The migrations make the first person, an admin `admin` without a password, also in a new
  database, and give them every row there was. A request is the signed-in person's (Accounts and sign-in); with
  `AUTH=none`, the first person's (the oldest admin, `firstUserId`). The sign-in tables (`devices`, `sessions`,
  `invites`, `identities`, `passkeys`, `known_devices`, `api_tokens`) are the instance's: no `user_id` of the owner filter (their
  person column is `personId` in the entities, `user_id` in the table), not in the exports, reached only by
  `server/auth/`.
  `devices.active_user_id`: who is active on the device (The switcher). `sessions.pin_failures` (integer, 0): wrong
  PINs in a row for that person on that device. `sessions.switched_in_at` (or null): when the switcher last made
  the person active there (from then on the session is never a recent sign-in). `sessions.passkey_id`,
  `sessions.identity_id` (or null; no foreign key): the passkey or the OpenID Connect login the session was signed in
  with; sessions from before they were kept have neither and are left alone. `users.switch_pin_hash`: the PIN's scrypt hash, or null.
  `passkeys`: `id`, `credential_id` (unique), `user_id` (ON DELETE CASCADE), `rp_id` (the RP ID it was made for),
  `public_key` (COSE, base64url), `counter` (64 bits), `transports` (JSON, or null), `device_type`, `backed_up`,
  `name`, `created_at`, `last_used_at`; index on `user_id`.
  `api_tokens`: a person's tokens for a program to reach their data: `id`, `user_id` (ON DELETE CASCADE), `name`,
  `token_hash` (the token's SHA-256, unique: the token itself is never stored), `scope` (`read` or `write`, a check),
  `created_at`, `last_used_at` (null until used), `expires_at` (null: until revoked; else ISO in UTC,
  `2027-06-01T00:00:00.000Z`); index on `user_id`. Made by `POST /api/me/tokens` and the command line's `api-token`
  (Accounts and sign-in, "API tokens").
- **Whose rows** (`server/platform/owner.ts`): an EntityManager belongs to one person (`asUser`); the filter `owner` adds
  `user_id = <them>` to every query of someone's data (reads, counts, updates, deletes, the query builder), and every
  row written gets their `user_id`; an EntityManager without a person refuses both. Writing a row as another person's,
  an upsert whose conflict target lacks `user_id` and switching the filter off are refused.
- **Ids of other rows**: a row written that names another row of someone's data by id (an exercise's group, a plan
  entry's exercise, a logged exercise, …) is checked against the person's own rows, by every way of writing
  (`insert`, `upsert`, `nativeUpdate`, the query builder, flushing an entity). Another person's id is refused as an id
  no row has (the foreign-key error, 400 in a route), so an answer doesn't tell whether it exists. The database's
  foreign keys are on the id alone and would let it through.
- **Settings** are a person's (`user_settings`: language, theme, units, uses, setup) or the instance's
  (`instance_settings`: the food country, `setup_checked`, `instance_setup_done`, the keys of the flow cookies
  `oidc_state_key` and `passkey_flow_key` (never exported), `device_data_owner`: set once at
  start to the oldest account, whose is what a device kept from before there were accounts, `Me.first`). Background work (reminders,
  completing past days, pruning idempotency keys, start-up) runs for each person, on an EntityManager of theirs; but for
  pruning, nothing for a disabled (or deleted) person. Deleted people are removed with all their rows 30 days after
  the delete (Accounts and sign-in, "People"). A failed food import is sent to every admin who is not disabled, in their language.
- **The instance's routes**: two routes change what is everyone's, and only an admin's request does
  (`requireAdmin`, `server/auth/guards.ts`; anyone else's, and an API token's, is answered 403):
  `PUT /api/foods/country` and `POST /api/foods/import`. Reading them (`GET /api/foods/country`, `GET /api/foods/import`) is anyone's. The admin's
  management of accounts (`/api/admin/*`, Accounts and sign-in) reads and writes only `users` and `invites`.
- **Rules for new code**:
  - The person comes from the EntityManager, never from a request's body or query: `requestEm()` in a route, an
    EntityManager handed in to a data function, `userEm(orm, id)` (or `userEmIn(em, id)` in a transaction) for work
    outside requests, one per person. Never `orm.em` itself for someone's data: it has no person and refuses.
  - A new table of someone's data gets `userId: () => owner()` (`server/platform/owner.ts`) as its first property, first in its
    primary key or unique keys, and is listed in `server/entities.ts`; then the filter, the stamping and the checks of ids
    apply to it, and `npm run migrations -- create` writes the column, the foreign key and the cascade. A table of the
    instance's has no `user_id`, and a route that changes it is behind `requireAdmin`.
  - A unique key or an upsert's conflict target of someone's data includes `user_id`.
  - No SQL by hand on someone's data: the ORM, or the query builder with `await qb.applyFilters()`. The filter is never
    switched off. `server/platform/raw-sql.test.ts` (in `npm test`) reads the server's code and fails on SQL by hand
    (`execute` with SQL, the connection, Kysely, `raw()`, `node:sqlite`), a query builder's SQL taken as text, the
    filter switched off, or a query builder in a file that never calls `applyFilters`, outside a short allow-list,
    each entry with its reason (foods.db, adopting a file from before the ORM, the driver, the tests' databases, …).
    A new entry needs a reason why no other person's rows can be reached.
- **How it is tested**: `server/platform/owner.test.ts` (the filter, the stamping, the refusals, the ids of other rows, every
  way of reading and writing, on SQLite and PGlite); `server/isolation.test.ts` (on every database: two people with
  data in every table, made through the API; every route that reads, as B, answers the same as with B alone and shows
  nothing of A's; every route that takes an id or names a row, given A's ids, answers as for an id no row has and
  changes nothing; B's writes to the same keys, names, dates and idempotency keys as A's work and leave A alone; the
  exports are B's alone; deleting A takes A's rows from every table and nothing of B's. The routes are read from the
  Express app, so a new route fails the test until it is in one of its lists or in the exempt list with a reason);
  `server/jobs.test.ts` (the reminders, completing past days and the food import notice with several people, one of
  them disabled); `server/admin.test.ts` (the instance's routes for a member and an admin).

## Code

One bullet per folder: `shared/`, the server's, the client's, `scripts/`, `mcp/`; then what runs through several of
them (units, language & format, adding a theme, the tests).

- `shared/` — pure code that both the server and the client run, so a rule is written once. It imports only
  `shared/`: no server or client code, no package, no Node builtin (`scripts/architecture.test.ts` checks it).
  `dates.ts` the week math; `text.ts` text in the order the databases compare it (`compareText`, which
  `server/platform/orm-types.ts` passes on to the server); `energy.ts` the energy math as pure functions (BMR, deficit
  and pace, activity kcal, day target, macros, nutrient limits, least-squares slope, adaptive TDEE); `units.ts` and
  `locale.ts` (see Units and Language & format below); `theme.ts` the default theme id and what an id may be; `i18n/`
  the server's words, which shared code says too (see Language & format). And the features' rules the client runs too:
  - `training/rules.ts`: what a set means (done at the lower end of "5–6", which details are kept, what a set may
    hold); `training/bands.ts`: what a band may hold (its colours, its range, how many), what a set's bands may be
    and a combination's range and strength (`rules.ts` imports it, so it imports nothing of `rules.ts`);
    `training/holidays.ts`: the holiday a date lies in (`holidayOn`, compared as the databases compare text);
  - `training/starter/`: the starter content, plain data: `groups.ts` the 12 standard muscle groups, `exercises.ts`
    the exercise library, `templates.ts` the starter plans, `localized.ts` + `de.ts` (see Language & format); the
    server's `training/starter.ts` adds them as ordinary rows;
  - `diary/rules.ts`: scaling an entry's nutrients and how the API rounds them, a changed amount or portion (also the
    portion an entry was logged with), a quick add's name and nutrients, meal and day totals, and how your foods and
    combos are matched and ordered in a search;
  - `food-data/`: `item.ts`, a food item and its nutrients; `normalize.ts`, the folding for search;
  - `activities/from-training.ts`: From training (done sets → minutes → kcal), also run offline by the client.
- `server/` — the Express API; `training.db` through the ORM (see Database). Node runs the `.ts` files directly.
  The composition files put the features together, and only they may import every feature: `main.ts` starts the
  server (the environment's settings, the database, the app, the jobs that run outside requests, the stop on a
  signal); `app.ts` puts the routes together (plus `/api/health`, which answers `{ ok: true, version }` for the Docker
  healthcheck and More → About); `cli.ts` the command line (`login-link`, `api-token`, `api-tokens`, `revoke-token`, `backup`); `db.ts` opens the database
  (`openDatabase`: SQLite or PostgreSQL, migrations, then the start-up fix-ups); `entities.ts` lists every feature's
  tables for the ORM.
  The features build on each other in this order: `settings`, `auth`, `food-data`, `diary`, `supplements`, `body`,
  `training`, `activities`, `energy`, `reminders`, `import-ont`, `setup`, `export`. A feature's code imports only its
  own folder, the features before it, `platform/` and `shared/`, and another feature only through its `index.ts`,
  which only re-exports what the feature hands out: functions and types, and of its tables only the lists the export
  takes. Within a feature, the tables are in `entities.ts`, the reads, writes and server-only logic in a file per
  topic (`<topic>.ts`), the HTTP in `<topic>.routes.ts`. Only the routes files, `platform/` and the composition files
  import `express`, and only `entities.ts` files and `platform/` define tables (`defineEntity`). Two lasting
  exceptions take `express` elsewhere: `auth/`, whose sign-in flows are HTTP through and through, and
  `settings/request-locale.ts`, an Express middleware. A feature's tables are its own: another feature reads and
  writes them only through the functions its `index.ts` exports, never with queries of its own.
  `scripts/architecture.test.ts` checks all of this. Writes that belong together run in one `em.transactional`
  (nested ones are savepoints).
- `server/platform/` — what every feature builds on. It imports none of them but the list of tables
  (`server/entities.ts`, which the ORM needs; `scripts/architecture.test.ts` checks it): `orm.ts` the ORM (options,
  migrations, conventions), `orm-types.ts` column types and helpers shared by the entities (`plainRows`, `rowId`, …),
  `orm-sqlite.ts` its SQLite driver, `users.ts` the people (and what a username may be), `owner.ts` whose rows (see
  Database), `request-em.ts` each request's EntityManager, `idempotency.ts` the Idempotency-Key middleware (see
  Offline), `rate-limit.ts` the rate limits' numbers, their 429, `RATE_LIMIT` and `TRUST_PROXY` (the limiters are
  installed first thing in `app.ts`, see Rate limits), `csv.ts` CSV quoting for both exports, `backup.ts` the copy of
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
  that sends its own way).
- `server/settings/` — key/value settings as JSON (`settings.ts`): a person's in `user_settings`, the units, the
  language and the theme; the instance's in `instance_settings`, the food country, `setup_checked`,
  `instance_setup_done` and `device_data_owner`. The two tables are in `entities.ts`, `GET/PUT /api/settings` in
  `settings.routes.ts`. `request-locale.ts`: each request runs in its locale (see Language & format).
- `server/auth/` — signing in (see Accounts and sign-in): `settings.ts` (how people sign in, from the environment),
  `passwords.ts`, `cookies.ts`, `tokens.ts`, `entities.ts` (devices, sessions, invites, identities, passkeys, API tokens),
  `sessions.ts`, `api-tokens.ts` (API tokens: the Bearer sign-in, the routes a token reaches, `GET /api/me/token`; making, listing and
  revoking them),
  `links.ts` (the one-time links), `redeem.ts` (using one), `setup.ts` (the first admin, and
  `changeAccounts`), `auth.routes.ts`, `guards.ts`
  (`requirePerson`, `requireAdmin`, `refuseAdding`), `csrf.ts`, `people.ts` (the admin's management of people), `purge.ts` (removing
  deleted accounts), `header.ts` (`AUTH=header`), `oidc.ts`, `passkeys.ts` (passkeys), `switch.ts` (the switcher and
  the PIN), `ways-in.ts` (a person's ways in, and re-authentication before one is added), `sealed.ts` (the
  signed flow cookies); for tests only `fake-oidc.ts` and `fake-authenticator.ts`. Its `index.ts` hands out only
  `requireAdmin`. Not split into topics and routes, as its flows are HTTP through and through.
- `server/food-data/` — the food data (see Food data): `import.ts` (the import job), `import-runner.ts` (the import
  run by the server, in a child process `import-child.ts`; its API in `import-runner.routes.ts`),
  `import-schedule.ts` (first start, monthly, `FOOD_IMPORT`), `fake-import.ts` (a fake child for tests),
  `countries.ts` (the food countries), `country.ts` (the food country setting; its API in `country.routes.ts`),
  `bls.ts`/`usda.ts`/`off.ts` (the sources), `zip.ts`/`xlsx.ts` (readers for the BLS and USDA downloads),
  `database.ts` (foods.db layout, search), `store.ts` (opening/reopening foods.db), `live.ts` (the live OFF API),
  `foods.routes.ts` (the `/api/foods` endpoints), `fixtures/` (samples of the sources). Its `index.ts` hands out
  `barcodeKey`, the `YourFoods` hook and the zip reader.
- `server/diary/` — the food diary and your foods. `your-foods.ts`: your foods, portions, barcodes, the "yours" search
  hook, suggestions; `createFood` makes a food with its portions and barcodes, also for recipes, copies and the
  import. `suggest.ts` scores foods per meal, steady amounts and the usual foods. `meals.ts`: meal keys and names.
  `diary.ts`: entries, day complete, `diaryTotals`; `insertEntry`, `deleteEntry`, `setDayComplete`. `recipes.ts` and
  `combos.ts`, with `items.ts` (their foods with amounts) and `recipe-nutrients.ts` (a recipe's per-100 values):
  recipes and combos write the diary and your foods through those modules' write functions, not with SQL of their
  own (recipes keep their columns and nutrients on `foods`). Each topic's routes are in its `.routes.ts`:
  `/api/your-foods`, the diary's (entries, copying, the day's status, suggestions, the diary CSV; `diary.routes.ts`
  registers the meals' and your foods' routes first), `/api/meals`, `/api/recipes` and `/api/combos` (with logging a
  combo). Its rules are `shared/diary/rules.ts`.
- `server/supplements/` — `supplements.ts`: adding, changing and removing supplements (archived instead once taken),
  the times of day and their reminder times, which supplements are due on which dates, the Supplements list with its
  28 days, the adherence of a range for the check-in, the times whose reminder has come (`dueSlotReminders`,
  `markSlotReminderSent`). `schedule.ts`: when a supplement is due by its schedule (pure). `adherence.ts`: the days
  taken among the days due, complete at the dose (pure). `creatine.ts`: the stores and the water they hold
  (`waterLog`). The routes (`/api/supplements`) are in `supplements.routes.ts`. The training
  days (for supplements taken on them) come in as a function, `trainingDates` of `training/log.ts`, from `app.ts`,
  `energy/nutrition-history.ts` and `reminders/reminders.ts`: supplements sit below training and don't import it.
- `server/body/` — `weight.ts`: the weigh-ins (`putWeighIn`, `deleteWeighIn`) and the weight log (the weigh-ins of a
  range, current weight, 7-day averages, trend). `profile.ts`: the profile versions (`saveProfile` stores one).
  `waist.ts`: the waist and neck measurements and the Navy body fat. Their routes are in `body.routes.ts`
  (`/api/profile`, `/api/weights`, `/api/weight/:date`) and `waist.routes.ts` (`/api/waist`).
- `server/training/` — `plan.ts` (muscle groups, exercises, the weekly plan), `log.ts` (the training log: sets done,
  set details, skips, day notes; the Training day, the week, the history, the CSV of the sets, and the minutes done
  sets count as for From training), `records.ts` (personal records), `setting.ts` (an exercise's setting over time
  and its level-ups), `bands.ts` (the bands you own), `starter.ts` (adds the starter content as ordinary rows); their
  rules are `shared/training/rules.ts` and `shared/training/bands.ts`. Each topic's routes are in its `.routes.ts`:
  `plan.routes.ts` (`/api/groups`, `/api/exercises`, `/api/plans`, `/api/holidays`, `/api/plan`), `log.routes.ts` (the Training day
  `/api/days/:date`, the week `/api/weeks/:date`, `/api/history/:date`, an exercise's sessions, `/api/export.csv`),
  `records.routes.ts` (`/api/milestones`, `/api/records`), `setting.routes.ts` (a day's setting) and
  `bands.routes.ts` (`/api/bands`). The plans over time are `plan.ts`'s,
  on the em they are given, and the routes keep the parsing: `addPlan` (after the last plan, as a copy of its
  entries), `changePlan` (a start date between its neighbours, a note) and `deletePlan` (the last plan, never the only
  one), each in one transaction; the holidays (`holidaysOf`, each with the exercises it keeps apart, `addHoliday` as a
  copy of the usual plan of its first day, `changeHoliday`, `deleteHoliday` while it has not ended, `keepApart`), each
  in one transaction; the plan of a date
  (`planIdIn`, a pure function of the calendar, the usual plans and the holidays (`holidayOn`, shared), which
  `calendarOf` reads once for a range of dates; `planIdOn`; `usualPlanIdOn` for the starter template); whether a session
  is kept apart (`keptApart`, pure, of the calendar's holidays), which `log.ts`'s Last time follows; a plan's entries,
  of the plan given or of the plan of a date (`entriesOf`, `addEntry` at the end of its day, `changeEntry`, to the end
  of another weekday, each with whether its plan keeps its exercise apart, `deleteEntry`), a day's order
  (`orderDay`), and an archived
  exercise taken out of the plan of a date, the later ones and the holidays not ended (`takeOutOfPlansFrom`, in the
  exercise's update); `hasPlan`, which the routes ask first where an unknown plan answers before what was sent. What
  a change refuses it answers as an outcome (`Refused`), nothing written, which `plan.routes.ts` turns into a status.
- `server/activities/` — `activities.ts`: Compendium data, search, manual activities (`insertActivity`,
  `deleteActivity`), From training (`shared/activities/from-training.ts`) and minutes overrides; their routes in
  `activities.routes.ts` (`/api/activities/search`, `/api/days/:date/activities`,
  `/api/days/:date/training-minutes/:code`, `/api/training-activities`). `curated.ts`: the Compendium codes shown
  first and offered for exercises. `convert-compendium.ts` rebuilds the JSON (`compendium-2024.json`) from the PDF.
- `server/energy/` — `day-energy.ts`: the day energy, the one place that puts a date's numbers together from the
  profile version, the weight log, the activities and the diary (`energyDays`, `energyDay`), with the math of
  `shared/energy.ts`. `goal.ts`: the goal weight forecast (pure, used by the day energy). `energy.routes.ts`:
  `GET /api/energy/:date`, everything the Today screen shows (a day energy and its week). `adaptive.ts`: the adaptive
  estimate over the last 28 days and accepting it (`saveProfile` in `body/profile.ts` stores a version).
  `nutrition-history.ts`: the history range, diet phases and the weekly check-in. Their routes are in
  `adaptive.routes.ts` (`/api/adaptive-tdee/:date`) and `nutrition-history.routes.ts` (`/api/nutrition-history`,
  `/api/check-in/:date`).
- `server/reminders/` — `reminders.ts`: the settings, the minute check, ntfy; its routes in `reminders.routes.ts`.
- `server/import-ont/` — `ont.ts` (reading ONT's export, JSON and CSV), `import.ts` (dry run, import, activity
  matching, conflicts, `imported_items`; the entries, foods, weigh-ins, activities and day complete go in through the
  diary, your foods, `body/weight.ts` and `activities.ts`, as the app's own routes write them, and what is there
  already is read through them too), `import.routes.ts` (its route), `entities.ts` (the `imported_items` table),
  `fixture-zip.ts` and `fixtures/` (a made-up export in ONT's format).
- `server/setup/` — the first run (see First run): `setup.ts` (`setup_done` and `uses`, the instance's step of the
  setup, and the one-time `setup_done` for a database that was in use before; adding the starter content); its routes
  `GET/PUT /api/setup` and `POST /api/setup/starter` in `setup.routes.ts`.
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
  (the bottom bar), `router.ts` (the open page in the URL, see Screens), `pages.ts` (the lazy pages), `MorePage`,
  `SyncStatus` (the bar under the header), `keyboard.ts` (the phone's on-screen keyboard), `app-settings.ts` (loads
  the units, the language and the theme once per start).
- `client/common/` — what several features use: `api.ts` (puts the `offline/` modules together),
  `page-data.ts` (`usePageData`) loads what a page or card shows from one url (Today's numbers, meals and waist, the
  Training day and week, History, most of More; a form takes only its first answer, not to undo what is typed): again
  after a change sent with its `save` (a refused one becomes the error line) and once offline changes have synced;
  an answer shown is always read after the changes its `save` sent are on the server or queued. A
  queueable change given to `save` as itself (`offline/writes.ts`) shows at once, as the overlay shows it. Only the
  latest answer is shown, so a slower answer for a day already left (quick taps on the arrows) never replaces the day
  shown.
  `dates.ts` (every date and time shown, through Intl in the locale shown), `units.ts` (the unit system app-wide),
  `person.ts` (the active person, each person's localStorage keys), `theme.ts` (see `client/themes/`),
  `user-agent.ts` (a device's name, for More → Account), `use-busy.ts` (one submit at a time), `NotLoaded` (a page or
  card never loaded on this phone, offline), `ArchivedToggle` (Active / Archived on More → Foods), `LineChart`.
- `client/testing/` — the client tests' helpers: `test-api.ts` (the real API with an in-memory database),
  `test-foods.ts`, `test-setup.ts`, `test-requests.ts`, `test-caches.ts` (see Tests).
- `client/today/` — `TodayOverview`, the Today screen (+ `WeightCard`, `ActivitiesCard` and the other features' cards).
- `client/training/` — `TrainingPage` (the Training screen: Up next card, Later today and Done lines, finish the day,
  week totals), its parts in `day/` (`EntryCard.tsx` the exercise card with its fields in `set-inputs.tsx` and its bands
  in `BandPicker.tsx`, `rows.tsx`
  the lines, `AddExtraForm.tsx`, `FinishCard.tsx` with `DayNote.tsx`, `WeekTotals.tsx`). Set changes on the Training
  screen are sent one after another (a queue), so quick taps arrive in order; a failed save shows an error and
  reloads the day. `sets.ts` shows and parses sets (labels, fields, the suggested next set) and holds the weekly zone;
  `progression.ts` the next-step hint and the % of body weight; `timer.ts` + `HangTimer.tsx` the hang timer;
  `EmptyDay.tsx` Training on a day with nothing on it (no plan yet, or a rest day and the next planned one, of the
  day's holiday on one);
  `SettingInputs` (an exercise's setting), `RecordsCard` (records and milestones, in History), `bands.ts` (a band's
  swatch colours, its range and a set's bands as shown), `types.ts` (the API's shapes).
  - `plan/`: `PlanPage` (More → Plan: the plans' card, the week; + `HolidayCards` the holidays' cards,
    `PlanEntryFields`, `VolumeCard`), `plan-dates.ts` (the usual plan of a date and how plans' and holidays' dates are
    written, for Training too), `plan-volume.ts` (Plan's weekly volume).
  - `exercises/`: `ExercisesPage` (exercises, muscle groups and which belongs to which), `ExerciseActivityFields`
    (each exercise's activity, for From training), `BandsCard` (the bands you own).
- `client/diary/` — `DiaryMeals` (meals on Today, entry edit sheet, "Save as combo"), `AddFoodSheet` (the add sheet;
  its `toolbar` holds the Scan button), `FoodSearch`, `UsualCard`, `AmountStep` (amount, portion, meal, preview),
  `ComboStep` (logging a combo), `FoodForm` (own food / correction), `FoodsPage` (tabs) with `RecipesPanel` and
  `CombosPanel`, `ItemRows` (foods with amounts in recipes and combos, and the picker), `MealNamesCard`,
  `diary-types.ts` (the API's shapes).
  - `barcode/`: `BarcodeScanner` (camera view, Scan buttons), `barcode.ts` (detector, twice-in-a-row, what to do with
    a lookup), `zxing-detector.ts` (the lazily loaded fallback).
- `client/food-data/` — `FoodDatabaseCard` (More → Data → Food database), `FoodImport` (the import run by the server).
- `client/body/` — `ProfilePage`, `WeightCard`, `WeightHistory`, `WaistEntry`, `WaistHistory`, `body-types.ts` (the
  API's waist shapes, also read by `offline/writes.ts`).
- `client/energy/` — `NutritionHistory` (+ `NutritionCharts`: kcal per day, adaptive TDEE per week),
  `AdaptiveTdeeCard` (profile page; its `AdaptiveSuggestion` is also in the check-in), `CheckInCard` (`MondayCheckIn`
  on Today); API shapes and texts in `history-types.ts`, the body & energy API's shapes in
  `nutrition-types.ts`.
- `client/activities/` — `ActivitiesCard`.
- `client/supplements/` — `SupplementsPage` (More → Supplements; its cards and forms next to it), `SupplementsCard`
  (the card on Today), `supplement-hints.ts` (the timing hints), `supplement-types.ts`.
- `client/reminders/` — `RemindersCard`.
- `client/history/` — `HistoryPage` (+ `LineChart`).
- `client/data/` — `DataPage`, `OntImportCard` (More → Data).
- `client/settings/` — `SettingsPage` (More → Settings, a card per section: Language & format, Units, Theme),
  `AboutPage` (version, licence, source link, data credits; the source URL comes from `package.json` through Vite's
  `define`, `client/globals.d.ts`; the version from `GET /api/health`, which the service worker never keeps, so
  offline it shows the last version seen, kept in `localStorage` as `appVersion`, or none).
- `client/accounts/` — signing in (see Accounts and sign-in, "The app"): `account.ts` (who is signed in, signing in
  and out, passkeys, switching), `Switcher.tsx` (the header's switcher, the PIN prompt, the chooser),
  `AccountPage.tsx` (More → Account; its cards next to it), `SignOutButton.tsx` (More's and the switcher's),
  `UsersPage.tsx` (More → Users).
  - `signin/`: `SignInPage`, `SetupPage`, `LinkPage`, `InvitePage`, `ResetPage`, `Frame` with their shared pieces,
    `Passkey.tsx` (a passkey's outcome, the note where they work), `webauthn.ts` (the browser's passkeys, a seam the
    tests replace), `SignInAgain.tsx`, `oidc-result.ts`.
- `client/offline/` — offline: `http.ts` (fetch, errors), `queue.ts` (write queue, temporary ids, sync), `writes.ts`
  (the queueable changes: a builder each, `writes.sets(…)`, with its url's pattern, its label and what it shows over
  loaded data until sent; the answers they show in, one table), `optimistic.ts` (an
  entry/activity before the server has it), `local-data.ts` (saved foods, combos, suggestions; offline search with
  the server's `findFoods`/`findCombos`, barcodes), `idb.ts` (IndexedDB, a database per person), `person-data.ts`
  (switching between people, the move from before sign-in, deleting a person's), `status.ts` (online, waiting,
  failed, update), `updates.ts` (service worker, new versions). `client/common/api.ts` puts them together.
- `client/setup/` — first run: `WelcomePage` (the setup at `/welcome`; most steps in `steps/`, one file each),
  `setup-check.ts` (whether App opens it), `StarterPlans` (the starter plan cards, on an empty Plan and in the setup),
  `LibrarySheet` (Add from library), `food-data.ts` (the food data's state in words), `setup-types.ts`.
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
  `dev-instance.ts --seed`), `phone.ts` (the phone-sized Chromium they look through); and `architecture.test.ts`, the
  import structure above.
- `mcp/` — the MCP adapter: a local MCP server for Claude Code (README.md, "Use it with Claude"), run by Node from a
  checkout (`node mcp/server.ts`; type-checked with `mcp/tsconfig.json`, the server's settings; not in the image). It
  reaches one person's data through the API only, as any program with an API token does (see Accounts and sign-in,
  "API tokens"), so each rule stays where the routes check it; it imports only `mcp/`, `shared/` and packages
  (`@modelcontextprotocol/sdk`, `zod`; `scripts/architecture.test.ts` checks it). `server.ts` the start (stdio; what
  stops it goes to stderr, exit 1), `adapter.ts` the configuration and the tools a token gets, `api.ts` the requests
  (JSON, `Authorization: Bearer`, `X-Pumpernickel: 1` on a change; an answer that isn't 2xx throws with its status and
  the server's `{ error }`; a redirect is not followed, as fetch would make a POST a GET without its body and leave the
  token out on another origin: it throws, naming where to and that `PUMPERNICKEL_URL` should be that address; one not
  answered within 30 s throws, saying so), `tools.ts` the tools. From the environment: `PUMPERNICKEL_URL` (needed:
  http or https) and `PUMPERNICKEL_TOKEN` (optional: without it, a server with `AUTH=none`). With a token the start
  asks `GET /api/me/token`: a `read` token gets only the reading tools; 401 (wrong, revoked or expired), 404 (a server
  that takes no tokens) or no answer stops the start with what to do; the token is never shown. Without one it asks
  `GET /api/me`: 401 (a server that wants a token) stops the start, saying to make one with `api-token`; no answer
  stops it too. The tools, each one route of the token's list (`tokenRoutes`): `whoami` (`GET /api/me`),
  `search_foods`, `get_food`, `list_recipes`, `get_recipe`, `get_day` (reading); `create_food`, `update_food` (only
  the fields given; of the nutrients only those given: it reads the food first, as the route takes them whole),
  `archive_food` (`DELETE /api/your-foods/:id`: archived, or deleted if never used), `create_recipe`, `update_recipe`,
  `log_food`, `update_entry`, `delete_entry`. Training: `get_training_day` (`GET /api/days/:date`), `list_exercises`,
  `list_muscle_groups`, `list_bands`, `get_sessions` (an exercise's), `get_records`, `get_week` (`GET
  /api/weeks/:date`), `list_plans`, `get_plan` (by its id, a holiday's too), `list_holidays` (reading);
  `create_exercise` (`POST /api/exercises`, `groupIds` left out: none) and `copy_exercise` (`POST
  /api/exercises/:id/copy`); `log_sets` (the sets done, `PUT /api/days/:date/exercises/:exerciseId`, then each set
  given, `PUT …/sets/:setNumber`, whole: a field left out is none; then the day read back, answering the exercise's
  entry), `skip_exercise`, `unskip_exercise`, `set_effort` (`rpe` null: `DELETE`; without `exerciseId` the day's
  effort of the rest, `0`), `set_day_note`, `remove_extra` (`DELETE /api/days/:date/exercises/:exerciseId`),
  `add_plan_entry`, `update_plan_entry` and `delete_plan_entry` (each names its plan, `planId`, needed: the usual one
  and a holiday's are told apart; the change and the delete read the plan first and refuse an entry not in it, nothing
  sent; the change sends the whole entry with only the fields given changed), `order_plan_day`, `create_holiday`,
  `update_holiday` (only the fields given: it reads the holidays first; an unknown one refused, nothing sent),
  `delete_holiday` and `keep_apart` (`apart` true: `PUT /api/holidays/:id/apart/:exerciseId`, false: `DELETE`). A
  change that answers nothing (204) answers what it did (`{ skipped: true }`, `{ rpe }`, `{ deleted: true }`, …).
  Their input schemas (zod) are those of the routes (names, types, a real date (`isDate`), the meal keys, no unknown
  field), and refuse what a route would take as something other than asked: `foodId` with `refId` (the route takes
  `refId`), `amount` with `portionName` (the diary takes the portion, a recipe the amount), `portionCount` without
  `portionName` (ignored: `update_entry` with only it would change nothing), a set of `log_sets` that isn't one of the
  sets done (`setNumber` 1 to `setsDone`, once each: the route drops a detail of a set not done); the values the
  server checks, and a refusal is a tool error with its message. Only `log_sets`, which sends a request per set,
  checks each set's values first, with the shared rules (`setLimits`, `bandLimits`: reps 0–9,999, kg −500–1,000, up to
  3 bands), so a value the server would refuse leaves nothing half written; one refused anyway (a band that isn't
  yours, the server unreachable) is a tool error saying how many sets are done now, which sets were noted and which
  not, and to correct that set and call it again with all the sets (repeating sets the same values, adding nothing).
  Retrying: every change but an adding one sets what it says (sets done, a set whole, a skip, an entry or holiday
  whole), so the same call again changes no more; the adding ones (`log_food`, `create_food`, `create_recipe`,
  `add_plan_entry`; `create_holiday` again is refused as overlapping, `create_exercise` and `copy_exercise` as a name
  taken) add again, and their descriptions say to look first after an error without an answer. Each description says
  the rules the model needs (per 100 g or ml, a recipe's nutrients from its ingredients and its "Portion", snapshots,
  archiving, dates in the server's time zone; kg always, also when the app shows lb, and as added to the body for
  `bodyweight` exercises; a holiday's plan on its dates and keeping apart; editing the plan of today or later, a
  holiday's while on holiday); annotations: `readOnlyHint` on the readers; `destructiveHint` on `archive_food`,
  `delete_entry` and every training change but `skip_exercise`, `add_plan_entry` and `create_holiday` (and the two
  that make an exercise), as MCP means it (what takes something away or replaces it: `log_sets` drops a set's details
  with a lower sets done and replaces those given; a note, an effort, an entry, a day's order, a holiday's dates
  replaced; a skip, an entry, a holiday, a switch taken away), not on `update_food`, `update_recipe` and
  `update_entry`, though they replace too; `idempotentHint` on every change but the adding ones. Tests:
  `adapter.test.ts` (a fake `fetch`, through the SDK's client in memory: each tool's request, answers and refusals,
  the scopes, the start, a redirect, `log_sets` failing part way; `createApi` with a fake signal for the 30 s),
  `server.test.ts` (`node mcp/server.ts` over stdio against a `testApp` on a free port with a real token: a recipe
  made, read, logged and its ingredient archived; a holiday made with dips kept apart and changed in its week only,
  its dips logged (3 × 15 and 13 at body weight), "Last time" on holiday and back home; the start without
  `PUMPERNICKEL_URL`).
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
  starter content (`shared/training/starter/de.ts` as the model), then run `npm run typecheck`: every missing text
  is an error.
- **Adding a theme**: copy `client/themes/rye-field.theme.ts` to `client/themes/<id>.theme.ts`, set `id` to `<id>`
  and a `name`, change the colours, then run `npm run typecheck` (a missing colour is an error) and `npm test` (the
  contrast checks). It shows in More → Settings without any other change.
- Tests:
  - `shared/**/*.test.ts`: the pure rules (the energy math, sets, diary entries, From training).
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
    exercise), `client/setup/WelcomePage.test.tsx` and `client/setup/empty-states.test.tsx`. Units:
    `server/settings/units.test.ts` (conversions, round trips, the step, the setting and the server's messages) and
    `client/common/units.test.tsx` (Settings, the setup, weigh-in, sets, profile and an amount in oz with imperial).
    Language & format: `server/settings/locale.test.ts` (locale from the browser and `Accept-Language`, numbers
    written and read per locale, messages per request) and `client/i18n/*.test.tsx` (dates and times per locale,
    Settings switching live, the setup's language step, German renders of the pages).

## Develop

```sh
npm install
npm test               # all tests
npm run test:related   # the tests that reach the files named, or the files changed since dev
npm run e2e            # the end-to-end happy paths (Playwright; once: npx playwright install chromium)
npm run typecheck
npm run lint           # ESLint (eslint.config.js)
npm run format:check   # Prettier (prettier.config.js); npm run format rewrites
npm run licenses:check # the licences of the npm packages the app ships
npm run migrations -- check  # the migrations match the entities (SQLite and PostgreSQL)
npm run commits:check  # the messages of the commits not on origin/dev yet (CLAUDE.md, "Commits")
npm run hooks:install  # once per clone: check each commit's message as it is made
npm run dev:server     # API on :3000 (DB in data/training.db)
npm run dev:client     # UI on :5173, proxies /api to :3000
npm run screenshots    # the README's screenshots (docs/screenshots/), from made-up data
npm run red-check      # the new and changed tests fail on the code of before the change
node scripts/dev-instance.ts --seed  # a throwaway instance with made-up data, to look at (below)
```

The server's tests run on SQLite. To run them on PostgreSQL too: `TEST_DATABASE_URL=pglite npx vitest run --project
server` (PostgreSQL in the test process, nothing to install), or a `postgres://` URL of a throwaway database.

`npm run test:related -- <file>…` (`scripts/test-related.ts`) runs the tests that reach the files named: the test
files among them and those that import one of them, directly or through others (`vitest related --run`). With no
files, it does so for the files changed since `dev` (`origin/dev` where there is no `dev`), committed or not, new ones
too (`vitest run --changed dev`). A change to `package.json`, the config or a migration, which the ORM loads by its
path where vitest can't follow it (`forceRerunTriggers` in `vite.config.ts`), runs every test; so does one to a setup
file. It is for the inner loop; before a commit the whole suite runs (CLAUDE.md, "Tests: red before green").

Two TypeScripts are installed. `tsc` (the type check) is TypeScript 7, the native compiler, as `@typescript/native` in
`package.json`. The `typescript` package is TypeScript 6 (`@typescript/typescript6`, which has only a `tsc6`): it is
there for typescript-eslint, which parses with TypeScript's JavaScript API, and 7.0 has none. So ESLint uses only
rules that need no type information (with them a run took over a minute). Prettier's settings are in
`prettier.config.js`; it leaves the Markdown files as they are written. The commit that formatted everything is in
`.git-blame-ignore-revs`: `git config blame.ignoreRevsFile .git-blame-ignore-revs` makes `git blame` skip it.

**Red check** (`scripts/red-check.ts`; `npm run red-check -- [--base <ref> | --base-exact <ref>] [--allow-green <name>]…
[test files…]`): proves that the new and changed tests fail without the change, as CLAUDE.md's first rule asks. The base
is where HEAD left `--base <ref>` (`git merge-base HEAD <ref>`: `--base dev` checks a branch's own changes, also after
`dev` moved on), or the commit `--base-exact <ref>` names, as it is. Without either: `HEAD` while the working tree has
changes not committed to tracked files, or untracked test files or helpers (checking what is about to be committed; any
other untracked file counts for nothing), else `HEAD~1` (the last commit). It takes the test files (`*.test.ts`,
`*.test.tsx`, not `e2e/`) added or changed between the base and the working tree, untracked ones too, or the files given
(in the repository); a renamed one (`git mv`, as `git diff -M` finds it) is compared with its old name. In a temporary
git worktree of the base (`pumpernickel-red-check-*` in the temporary folder, locked with the reason `red-check pid
<pid> start <start>`, its start in clock ticks after boot from `/proc/<pid>/stat`), with the checkout's `node_modules`
linked in, it puts those test files and the test helpers changed or added since the base (what `scripts/is-test-code.ts`
calls test code, and `fixtures/` folders) as they are now, and runs vitest there on them: by the base's
`vite.config.ts`, so its global setup takes the test lock as every run does (a base from before the lock, 48bb222, is
refused), with the reporter of `scripts/red-check-reporter.ts` (vitest's JSON report leaves out how the source marks a
test and the errors of the describes' hooks). The worktree is removed afterwards, also on a failure or when the check is
stopped (Ctrl+C, SIGTERM); one a killed check left (its pid gone, or taken by a process of another start; without a
start in the reason, by one that doesn't name red-check) is removed at the next check's start, after stopping a vitest
still running its tests there (on Linux: a process whose program is that worktree's `vitest.mjs`). Each new or changed
test is then:

- **red**: it failed on the old code, as it should; shown with its failure's message (its lines before the stack,
  joined, and cut at 200 characters) and the line of the test file it failed at. A test skipped there because a hook
  around it threw (a describe's or the file's `beforeAll`) is red too, for the hook's reason.
- **red-import**: it, or its whole file, failed because a module, or a function, class or component of one, isn't there
  in the old code (vitest's `Cannot find module`, `… is not a function` or `… is not a constructor` on an import,
  React's `Element type is invalid`). Allowed (a new module's tests fail so), but listed apart, for a human to check
  that it fails for the reason the change gives. A missing export read as a value fails as red.
- **red-helper**: it failed, and the first frame of the failure in the repository is in a test helper copied in as it is
  now: maybe for the helper's sake, not the change's. Allowed, listed apart, like red-import. (Copying the changed
  helpers, not only the new ones, is what lets a test use a helper's new function.)
- **timeout**: it, or a hook around it, timed out there, which says nothing either way (a machine under load); never
  red. So is a later failure in its file, changed or not: the work of the test that timed out may still run (a PGlite
  test goes on writing) and spoil it. A test that times out on the old code for a real reason (it waits for what isn't
  there) can't pass the check: make it fail faster.
- **green**: it passed on the old code, so it proves nothing about the change. The check fails unless the test is
  allowed by the name it prints (`describe > test`): `--allow-green '<name>'`, for a test that only pins what the old
  code did already (a refactor). A `test.fails` is judged by what vitest reports: passed (its body failed) is green.
- **skipped**: the source skips it (`skip`, `todo`, `skipIf`), or it skips itself (`ctx.skip()`: skipped though the
  source runs it, with no hook or file error); not judged.
- **unexplained**: never finished there, though the source runs it, and no hook or file error says why.

A test is new or changed when a line between its name and its closing parenthesis was added, changed or deleted: vitest
locates each test (`--includeTaskLocation`), and TypeScript's parser reads its call. The tests of a table (`test.each`,
`test.for`, and those in a `describe.each` or `describe.for`) share their location; when a table's rows are an array
literal, written there or in a declaration it names (in the file or a describe), the n-th test there is the n-th row
(inside a table of tables, counted out from the innermost), and only a row that changed makes its test changed; a change
to the test's name or function makes all of them. The rows of any other table (a call, a spread, a template) can't be
told apart: when it changes, all its tests count, and the check says so; nor can rows written on one line, when that
line changes (all of them count, said). A change elsewhere in the file (an import, a helper, a hook) makes no test
changed; the check counts those lines (blank ones and comments aside; not in a file that failed as a whole, whose tests
vitest never located): `3 changed lines touch no test (a helper, a constant, a hook, an import?)`. An unchanged test in
a changed file runs too and is counted (`3 unchanged tests, not judged: 1 red, 2 green`), never judged: whatever it does
on the old code, it was not written for this change. So one that fails there and passes now, made to pass by the change,
neither proves the change nor fails the check.

Exit 1 when a new or changed test passes on the old code but those allowed; else 2 when one could not be judged (a
timeout: run it again; unexplained; or a test file the old config does not take, so vitest ran nothing of it there) or
the check could not run (its arguments, the base, no `node_modules`, a report vitest could not write whole: a full
disk?); 130 when stopped; else 0. The old code runs with today's `node_modules`; a base with other migrations makes the
PGlite tests' saved copy (`server/testing/test-pglite.ts`) again, once.

**Screenshots** (`scripts/screenshots.ts`; `npm run screenshots` builds the app first): the README's six pictures of
the app (`docs/screenshots/*.png`). It starts a throwaway instance as below, on port 3931 with the `dist/` it built,
and seeds it (`scripts/demo-data.ts`): it signs in as the made-up admin and walks the setup (the Full body starter
plan), then adds six weeks of made-up data through the API (weigh-ins, the plan's sets with a step up each week, four
weeks of meals from foods of its own, creatine and vitamin D), the same numbers every run. It photographs Today, the
meals, a training day and History's nutrition, weight and muscle groups in a phone-sized Chromium (Pixel 7, twice the
pixels, en-GB, the service worker blocked). Never with anyone's real data. Run on the same day, it writes the same
files byte for byte.

**A throwaway instance** (`scripts/dev-instance.ts`, `scripts/shot.ts`; for agents, the `run-app` skill in
`.claude/skills/run-app/SKILL.md`): to look at the app as it is. `node scripts/dev-instance.ts [--port N] [--seed]
[--no-build] [--keep]` makes a fresh data folder in the system's temporary folder (`pumpernickel-instance-…`), builds
the app into it (`npm run build -- --outDir <folder>/client`; with `--no-build` it serves the checkout's `dist/`,
which `npm run build` replaces, also while it is served) and runs it with `server/main.ts` on 127.0.0.1 only, on a
free port (or N; one in use is refused). Several run side by side, also from one checkout. Of the shell's environment
the server gets only `PATH` and `HOME` (no `DATABASE_URL`, no `AUTH`: never real data), and
`LISTEN_ADDRESS=127.0.0.1`, `DB_PATH` in the folder, `CLIENT_DIR` (its build), `PORT`,
`PUBLIC_URL=http://localhost:<port>`, `TZ=Europe/Berlin`, `FOOD_IMPORT=off`, `RATE_LIMIT=off`, and the made-up admin
as `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Its output goes to `server.log` in the folder, its errors to stderr too.
`--seed` adds the screenshots' made-up data (above) in a headless Chromium. Once `/api/health` answers (each try 2 s
at most, 120 s in all) it prints `Ready: <url>`, the admin's username and password, a one-time sign-in link
(`login-link`, see Accounts and sign-in), the folder, a `shot.ts` command writing into the system's temporary folder,
and both pids, and runs until stopped (SIGTERM, SIGINT, SIGHUP): the server shuts down and the folder goes, unless
`--keep`. Every other end prints `Failed: <why>` first and exits 1 (2 for usage): a port in use, the build failing,
the server ending or staying silent before it is ready (an answer once it has ended is another server's), being
stopped before it is ready (the build's process group, the server and the folder go with it), or the server ending by
itself later. The server ends with the script however the script ends, also killed with SIGKILL: its stdin is a pipe
from the script, and `scripts/instance-guard.ts`, preloaded into it (`node --import`), stops it with SIGTERM (exit 1
after 10 s) when the system closes that pipe. The folder records the pids of the script, the server and the build's
process group while it builds, each with its start time (`/proc/<pid>/stat`), and `--keep` (`instance.json`); a start
removes the folders of instances whose script, server and build have all ended (a zombie, or a pid now another
process's, started at another time, counts as ended), unless kept, and leaves those without a record it can read. The
pids are this pid namespace's: an instance in a sandbox with its own, sharing the temporary folder, needs a `TMPDIR`
of its own. A build runs on when the script is killed with SIGKILL, to its end. `node scripts/shot.ts <url> <out.png>
[--full-page] [--signed-out]` signs in as the made-up admin (not with `--signed-out`), opens the page in the same
phone-sized Chromium with the service worker allowed (blocked, the app's registration logs a warning), waits until the
network is quiet, writes the screen (or the whole page) and prints the address the page ended up at, then each console
message, uncaught error and failed request, also when the page or the screenshot fails; exit 1 when it can't sign in
or the page doesn't load, 2 for usage. Tests: `scripts/dev-instance.test.ts` (the options, the ports, the start and
stop against fake servers and builds: the environment, the build's folder, the folder removed, kept or swept (records
gone, kept, running, reused pids, old or unreadable), a server that ends first, never answers or ignores SIGTERM, a
port in use; in processes of their own, the server ending with a script killed with SIGKILL, the build outliving one
killed while building, one that throws or exits, and the script's `Ready`, `Failed` and stop) and
`scripts/shot.test.ts` (its options, and what it prints with a fake page).

**End-to-end tests** (`e2e/`, `playwright.config.ts`, Playwright; `npm run e2e`): what a person does with the app, happy
paths only, in Chromium with a phone's screen (Pixel 7), against the built app (`npm run e2e` builds it first) served by
`server/main.ts` as in production. They check how the pieces join: the bundle and its lazy chunks, the service worker,
IndexedDB, the cookies and CSRF rules, the router; every rule and error is tested closer to the code (CLAUDE.md,
"Tests"). `e2e/server.ts` starts the server on a temporary data folder of its own (deleted when the run ends; none of
the shell's settings get in), on port 3917 (`E2E_PORT`), with `PUBLIC_URL=http://localhost:<port>` (passkeys work
there), `FOOD_IMPORT=off` (no food data: own foods and quick add need none), `RATE_LIMIT=5` (every journey is the same
person's) and a `TZ` where the run starts about noon (`Etc/GMT-N` is UTC+N; `E2E_TZ` for another), the browser's
too, so "today" stays one day for the whole run. One instance for the whole run, the journeys one after another
(`workers: 1`): first `first-run.spec.ts` (the setup link from the server's log, the admin's account, the setup with
profile and starter plan), which saves the signed-in browser; then the others with it, in file order, each apart from
the others (on days or in places they leave alone): `accounts` (signing out and in, an invite, the switcher, a passkey
with Chromium's virtual authenticator; on devices of their own), `body`, `diary`, `export`, `offline`
(`context.setOffline`, the queue and the sync), `plan`, `settings` (German and imperial, then back), `supplements` and
`training`. Locators are what a person sees (roles, labels, the English texts); waits are on what the page shows or on
the server's answer, never a fixed time. Not covered: the camera (barcode scanning) and the food import (1.5 GB). CI
runs them too, as the job `e2e` (`.github/workflows/ci.yml`; on a failure the report with each failed test's trace is
kept as the artifact `playwright-report`).

**Licence check** (`scripts/check-licenses.ts`): reads only `package-lock.json` (no `node_modules` needed) and checks
every package not marked `dev`, which is what ships (the server's dependencies and the client's, bundled by Vite; all
of them are in `dependencies`). Each `license` is an SPDX expression: `OR` passes if one choice is allowed, `AND` if
all are, `WITH` an exception counts as the licence it is attached to (an exception only adds permissions), and the
old `+` means that version or later. A missing or unreadable licence fails. The allow-list holds the licences that
can be passed on under AGPL-3.0-or-later (permissive ones, MPL-2.0, LGPL-2.1-or-later, LGPL-3.0-only/-or-later, GPL-3.0-only/-or-later,
AGPL-3.0, OFL-1.1 for fonts; the full list is in the script). It prints `name@version: licence` per failing package
and a count, and exits with 1 if any fails.

**Commit messages** (`scripts/check-commits.ts`; `npm run commits:check [-- <revision>…]`): the rules of CLAUDE.md,
"Commits", on the commits `git log` lists for the revisions given, by default `origin/dev..HEAD` (what is not pushed
yet). The subject has at most 72 characters (characters as composed, not bytes) and no period at its end; a blank line
and a body follow it; a body line has at most 100 characters, but for a line that is one URL (alone, after a list's
`- ` or a reference's `[1]: `), code indented by 4 spaces or a tab, and the lines of a fenced block (three backticks or
`~~~`; a fence that never closes makes no block); no line, in a block or not, credits a tool or a co-author (a
`Co-authored-by`, `Assisted-by` or `Generated-by` trailer, or a footer that is only "Generated with" and a link, as
Claude Code's). Merge commits keep the same rules. A `fixup!`, `squash!` or `amend!` commit fails: it is folded into
its commit before the push (CLAUDE.md, "Commits"). Commits by bots (an author ending in `[bot]`, as dependabot's) are
not checked: their messages are the tool's. It prints each failing commit's short hash and subject with its problems
under it, then a count, and exits with 1 if a commit breaks a rule (2 on a usage or git error).

CI checks the commits each push and pull request brings, in a workflow of its own, Commits
(`.github/workflows/commits.yml`, `npm run commits:check -- --ci`, on a clone with every branch's whole history: a
shallow one is refused). Each commit is checked once, when it first reaches the repository: on a push, the new tip's
commits that are neither in the old tip nor on another branch (a new branch has no old tip; after a force-push the
clone may not have it, and then it is the commits on no other branch); on a pull request, the head's commits that are
neither in the base nor on a branch of the repository, so a fork's. `origin/HEAD` counts as no branch. A commit
already on another branch was checked there, so a release (`master` moving to a commit of `dev`) checks nothing; one
that broke a rule stays as it is, as pushed history is never rewritten, and fails no later run. The commits from before
the check are all on `dev`, so no range reaches them. Two gaps: a commit that is on a second branch by the time a run
fetches (pushed to two branches at once, or to another soon after) is found there and checked by no run; and a push
with `[skip ci]` (or `[ci skip]`, `[no ci]`, `[skip actions]`, `[actions skip]`) in a message starts no workflow, and
the next push's range starts at its tip, so its commits are never checked. It is not a job of CI because CI cancels
its run when the branch is pushed again, and the next run starts from that push's old tip, so the cancelled push's
commits would go unchecked; this workflow cancels nothing. And a message can't be mended once pushed, so it holds back
no image (the Image workflow follows CI).

**The commit-msg hook** (`.githooks/commit-msg`): the same check on the message of the commit being made, as git will
keep it, refusing the commit if it breaks a rule. When an editor wrote the message, git drops what is below the
scissors line and the comment lines; the hook can't ask git which it was, so it goes by what git writes for an editor:
the scissors line, or its hint, which names the comment character in quotes in every language ("Lines starting with
'#' will be ignored"). A message given with `-m` or `-F` keeps its lines that start with `#` (an issue number), as git
does. The comment character is the repository's (`core.commentString`, `core.commentChar`; `#` for `auto`). A
`fixup!` or `squash!` commit goes through, as `git rebase --autosquash` folds it in; an `amend!` commit's new message
is checked. `git rebase --autosquash` runs no commit-msg hook, so the messages it puts together are checked by
`npm run commits:check` only. The hook is off until `npm run hooks:install` (`git config core.hooksPath .githooks`:
for the clone and its worktrees, each of which runs its own `.githooks`; the hooks in `.git/hooks` no longer run),
never on by itself.

**Deploy** (`scripts/deploy.ts`): `node scripts/deploy.ts <commit> [--yes]` deploys the image of a commit on `dev`
(`sha-<commit>`, the first 7 hex digits; Version and releases) to a host that runs the app with Docker Compose and
pins that tag in its `docker-compose.override.yml`. It runs each command on the host over ssh (`BatchMode`: a key
signs in, never a password), prints it before it runs it, and stops at the first that fails. Its settings are
environment variables, so no host is named in the repository: `DEPLOY_SSH` (the ssh destination), `DEPLOY_STACK` (the
folder with the compose files), `DEPLOY_DATA` (the host's folder the service has at `/data`), `DEPLOY_SERVICE`
(`pumpernickel`), `DEPLOY_IMAGE` (`ghcr.io/mtunix/pumpernickel`), `DEPLOY_SUDO` (`1`: docker through `sudo -n`, which
must not ask for a password; `0`: without) and `DEPLOY_HEALTH_TIMEOUT` (seconds, 300). The steps:

1. the pin: exactly one `image:` line of the override names the image, as `image: <image>:sha-<7 hex digits>` (a
   comment after it may stay); none, several, a tag, a digest or quotes are refused, and so is the commit already
   pinned;
2. `docker pull` of the new image (so it is there);
3. a backup by the running server: `server/cli.ts backup /data/training.db.bak-<label>`, where the label is
   `deploy-<commit>-<the start in UTC>` (e.g. `deploy-abc1234-20261223T150405Z`), so a run never overwrites an
   earlier one's backups;
4. `migrate-dry-run` of that backup in a container of the new image, without a network, with `DB_PATH` leading
   nowhere and `DATABASE_URL` empty (so nothing in it opens the live database unless given it) and `/tmp` in memory,
   at most 512 MB (Database); it stops unless the exit code is 0. An image without the command (older than the
   script) is refused: the script deploys only images that have it. Its report says whether migrations will run: only
   `- no migration to apply: the file is up to date` means none, anything else counts as migrations;
5. a question before the override is touched (`Restart <service> on sha-<commit> (it runs sha-<old> now)? [y/N]`),
   unless `--yes`; without a terminal to ask on, `--yes` is needed;
6. the override, unchanged since step 1, kept as `docker-compose.override.yml.bak-<label>`; its pin changed and
   nothing else (written whole next to it, then moved into place) and read back. A comment after the pin is kept as
   it was, which the script says (it may tell of the old pin);
7. `docker compose pull -q <service>`;
8. a second backup by the running server, `/data/training.db.bak-<label>-restart`, just before
   `docker compose up -d <service>`: the database to go back to, and the rows step 11 compares;
9. the service's container healthy (Docker's healthcheck, a look every 5 s, up to the timeout), on the new image;
   one that exited, restarted or is unhealthy stops it at once (`docker compose ps -a`), and so do two containers;
10. `/api/health`, asked inside the container (within 10 s), answers `ok` and a version that ends in `+<commit>`;
11. `row-counts` of the backup at the restart and of the database, both by the new server (the old image may have no
    `row-counts`): no table may have fewer rows now, but those the server prunes at its start (`sessions`,
    `devices`, `invites`, `known_devices`, `api_tokens`, `idempotency_keys`). Fewer rows elsewhere may also be what
    someone deleted meanwhile, or accounts deleted 30 days before that the server removed as it started, with all
    their data; the message says both, and how to tell the second (`docker compose logs <service> | grep 'deleted
    account'`).

A command on the host that runs longer than 10 minutes is stopped (ssh; on the host it may go on), and stops the
deploy. A stop before step 6 leaves the host as it was, but for the backup. From step 6 on, the script prints how to
go back, and never runs it itself: at once, again when it stops, and at the end. Until `up -d` (step 8) that is the
override's backup put back, then `up -d`: the old version still runs on its database. From `up -d` on it says which
case applies. Without migrations the same command goes back, the database staying as it is. With migrations the new
version migrates the database as it starts, and the old one may not work with it: the way back stops the service,
puts the backup at the restart in place of `training.db` (its `-wal` and `-shm` removed), puts the override's backup
back and runs `up -d`, and everything written since the restart is lost; it is printed just before `up -d` too. At the
end of a deploy that migrated, it is headed: only right after the deploy, before anything is written; later, fix
forward instead. `DEPLOY_DATA` may not be `/`.
Each run leaves its three backups (two of the database in `DEPLOY_DATA`, the override's in `DEPLOY_STACK`) until they
are removed (docs/self-hosting.md, "To update"). The override's content is never printed (it may hold secrets). Exit
codes: 0 deployed, 1 stopped, 2 the usage or a setting. It works for SQLite only (the backups and the counts). Its
tests run it against a fake host (`scripts/deploy.test.ts`).

**Version and releases**: `version` in `package.json` is the release version. A release image is built with
`--build-arg APP_VERSION=...` (by CI: e.g. `0.1.0` for the release `v0.1.0`, `0.1.0-edge+<commit>` for `dev`),
which the server reports in `GET /api/health` and More → About shows; any other build or `npm start` reports
`<version>-dev`. Work happens on `dev`; `master` only moves, by fast-forward, to a commit of `dev` that bumps
`version` and passed CI. The Image workflow (`.github/workflows/image.yml`) runs when CI has passed on a push to `dev`
or `master`, on that commit: for `dev` it pushes `edge` and `sha-<commit>`; for `master` it runs the Dockerfile's test
stage on each platform, pushes `X.Y.Z`, `X.Y`, `X` and `latest`, then tags the commit `vX.Y.Z` and creates the
GitHub Release. A `master` whose `vX.Y.Z` is on another commit, or that is older than the newest release, fails and
publishes nothing.
