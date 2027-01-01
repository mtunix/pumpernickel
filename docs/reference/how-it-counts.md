# How it counts

In files of their own: [Skills](skills.md), [Exercises and equipment](exercises.md) (the library, swaps, bands, gyms) and
[Plans and holidays](plans.md).

- An exercise can belong to several muscle groups. Every done set counts for each of its groups
  (5 sets of push-ups = 5 for Chest and 5 for Triceps), or as half for those that only help, if you choose so:
- **Primary and secondary groups** (`exercise_groups.secondary`): a group is one the exercise is done for (primary) or
  one that only helps (triceps in a dip). `GET /api/exercises` sends all of them as `groupIds` and the secondary ones as
  `secondaryGroupIds`, some of `groupIds`; every link from before is primary. An exercise with groups has at least one
  primary one:
  - `POST /api/exercises` refuses `secondaryGroupIds` that are none of `groupIds`, or all of them (400, nothing
    written); without it all are primary.
  - `PUT /api/exercises/:id` leaves out those that are none of `groupIds`, and takes all of them as all primary: an app
    still open from before sends the old list back with the groups it changed. Without it (an even older app) the groups
    that stay keep what they are, and new ones are primary.
  - With the primary ones gone (deleted under Exercises, or taken off by an app from before), the rest are primary.
  - More → Exercises: a tap on a group goes from off to a main one (filled), to one that helps (outlined) and off again
    (`tapGroup` in `client/training/exercises/muscles.ts`). The only main one of several stays, and the card says why; a
    group on its own goes off at once.
- **What a set counts for a secondary group**: `full` (1, the default: as for a primary one, so nothing changes until
  you choose) or `half` (0.5), the switch "Count a helping muscle's sets as half" on Plan's Weekly volume card. It is
  the person's setting `secondary_sets` (`GET/PUT /api/settings`, `{ secondarySets: 'full' | 'half' }`; anything else is
  400), in the JSON export with the others. One rule, `shareOf(exercise, groupId, counting)` in `shared/training/week.ts`
  (0, 0.5 or 1), counts for the week (done and "+N planned", also for sets waiting offline: its `sources` carry
  `secondaryGroupIds` and `counting`, and a week saved without them counts fully), for History's weeks and for Weekly
  volume; weeks gone by are counted the way chosen now.
  - Worked example: 4 sets each of narrow push-ups (triceps primary), dips, pike push-ups and military press (triceps
    secondary) are 16 sets for the triceps at full, 4 + 2 + 2 + 2 = **10** at half.
  - Half is a common convention, not a measured value (no study was found to cite), and the 8–12 zone is the same
    either way. Halves show as "6.5 / 8" ("6,5" in German); 7.5 is below the zone and 12.5 above it, and History's
    legend then reads "< 8", "8–12", "> 12".
  - It changes only sets per muscle group: not the activity kcal, "x of y done", training days, a day's sets or records.
- Sessions such as bouldering or light hangs are planned as `1` set, so one session counts as 1.
- The Training screen starts with
  one line for the date, "Today" and "4 / 6" (under it on a holiday's dates its tag, see Holidays in [Plans and holidays](plans.md)), over a segment per
  exercise. Then one exercise on top ("Up next" in
  the card): the first one still to do (optional ones last, an extra without a set before them), or the one tapped in "Later today". Its card shows the
  target and notes in one line (and "Kept apart from your usual Dips" for a session kept apart), the setting,
  "0 / 1–2 sets · Last time …", a tile per planned set (today's values over
  "was" last time's, on a second line where they don't fit beside each other; sets over the lower end of "5–6" dashed),
  the hint in at most two lines, what to do first (tap for all of it),
  the next set
  with − and + (reps by 1, seconds by 5, kg and lb by 1; the kg the hint says are offered under their field, "Use 35 kg" or "No kg", while it says something else; one amount sits beside the
  button, which says what it is, "Log set 3 · 12 reps", and goes on a line of its own where that doesn't fit; without a set to go by it is empty and labelled Reps or Seconds;
  more get a labelled row) and one "Log set 3 · 12 × 20 kg" button; swap (arrows) and Skip at the top, Undo set
  and Details (the done sets' fields, adding a setting) under it. An exercise logged there stays on top once done ("Just done"), with
  "Next: …" to go on. The others are 44 px lines in one card: "Later today" (tap to bring up; exercises without reps
  to note log a set with +), "Done · 4" (sets on the right; tap to open it in place, Fold closes it; skipped ones with
  Undo skip or, swapped, Undo swap) and "Add an extra" (a sheet: search, one tap adds it; see Add an extra). Then effort (rows without a header, a one-line note) and "This week" (one row per
  group with its bar, the 3 furthest behind; "All 12" shows all with scale and legend).
- **Add an extra** lists your exercises that are not on the day. Its search goes by your name and, for one linked to the
  library, by the library's other names. Below them a search shows **Not in your exercises**: those you archived, then the
  library's you don't have, the common ones first; 5 at first, all with "Show 12 more". A tap adds (or restores) it to
  your exercises and puts it on the day; that needs a connection, and refused the sheet stays open and says why.
- A week runs Monday to Sunday. The weekly aim per muscle group is 8–12 sets (the "goldilocks" zone,
  `weeklyZone` in `client/training/sets.ts`): the week card shows "6 / 8" and marks 8–12 as in the zone, 13+ as above it.
  It lists the three groups furthest behind ("1 of 12 groups at 8+ sets"); "All 12 muscle groups" shows the rest.
  Its bars run 0–14 with a scale on top: done sets solid, planned ones striped, the 8–12 zone shaded and a line at 8.
  Planned are the sets still to do of each day's required, not skipped entries from today to Sunday (the lower end of
  "5–6", less the sets done that day), one swapped in for a skipped one with what it takes over (see Swaps in [Exercises and equipment](exercises.md)), by the plan
  of each date, a holiday's on its dates (`GET /api/weeks/:date`,
  from `?from`, else the date).
- The day's "x of y done" leaves out optional exercises until they are done, and skipped ones. A planned exercise
  without done sets can be skipped on purpose for that date (and the skip undone), one with some swapped (see Swaps in [Exercises and equipment](exercises.md)).
- The week card also shows "+N planned": sets of required, not skipped plan entries from today to Sunday that are
  not done yet (from the lower end of "5–6").
- Reps and kg per set: each exercise says what Today asks for per set (More → Exercises → "Per set, log": just the
  set, reps, seconds, reps + kg, seconds + kg, reps + bands, seconds + bands, reps + kg + bands, seconds + kg + bands, or boulders per colour;
  `exercises.track` = `sets`/`amount`/`weighted`/`bands`/`weighted_bands`/`climbs` plus `measure`; bands per set: see Bands in [Exercises and equipment](exercises.md); boulders: see Gyms in [Exercises and equipment](exercises.md)). Tracked
  exercises list their done sets with fields and a next set filled in from the set before it today, else the same set
  last time (or its last set), else the planned reps if they are one number (`suggestedSet` in `client/training/sets.ts`); +
  "Log set" logs it as it stands. The card shows "Last time, Tue 17 Nov: 3, 3 × 25 kg" (the last earlier date with
  details, `previous` in `GET /api/days/:date`; on holiday, see Holidays in [Plans and holidays](plans.md)). Done sets are corrected under "Details"; untracked exercises can still
  note them there.
  Fields are text with a numeric keyboard and take a decimal comma; they save while typing (0.8 s after the last key,
  at once when a field is left, the day changes, or the page closes or goes to the background). A field that holds no number ("12x",
  "22,") is marked, and nothing of the set is sent until each of its fields holds a number or is empty: Log and Timer
  wait for it. Only a band picked for a done set doesn't wait: it is sent at once, with the numbers the set has, and
  the field stays marked. What the exercise has no field for (any more) stays as the
  done set had it (`client/training/set-fields.ts`, one rule for the next set, the hang timer and Details).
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
  the History's training days show the day's highest effort in their square, an exercise's sessions list theirs. An
  exercise's own effort goes with it when it is taken out of the day (× on an extra); with its sets only taken back it
  stays noted, but doesn't count in the History until one is done again.
- **Next step** (`client/training/progression.ts`, double progression): for tracked exercises the planned reps' range ("4–8",
  "10 s") is held against last time's sets. Every set at the top → "go up to 40.5 kg" (+2.5 kg, +1 kg under 10 kg,
  in lb +5, +1 under 20 lb: `loadStep` in `shared/units.ts`; "Use 40.5 kg" under the kg field fills the next set), with a setting → its next step (feet to hands 60 → 55 cm; without a step, or where
  it would go below 0, "feet to hands below 3 cm"), with bands → the next bands up ("go up to Red + Blue (18–39 kg)", "Use Red +
  Blue" picks them for the next set; see Bands in [Exercises and equipment](exercises.md)), or down when they help (see Assisted in [Exercises and equipment](exercises.md)), or a harder variation without kg
  (with a nudge when 4+ above the plan). For an exercise linked to the library whose family has a harder one, that one is
  named, by your name for it if you have it: "add weight or a harder variation, such as Archer push-up" (see
  Variations). A set below the bottom → stay at that weight (or those bands); in the range → one more rep. Top reached
  at RPE 9+ → repeat once more. No hint for reps text without a leading number ("hold", "~10 min"). In a stall,
  and in and after the lighter week it asked for, its own hint comes first (see Stall).
  - **A step of a skill followed** (see [Skills](skills.md)): **ready** → "Ready for the next step: Advanced tuck front lever", **back** → "Maybe a step
    back: …", each with a button that opens the step sheet (see Screens, "Skills"), on today only, as the plan changes from today
    on. They come after a harder setting and the lighter week, before a stall and everything else, and without a planned range
    too (an extra). With every set at the top, kg, bands and the setting go up as always. In a step that is done with bands
    (band-assisted pull-ups) weaker bands come before **ready** too, and in place of "do it without a band" stands the next step. Where a harder variation would be named,
    a step says the first of these that applies instead:
    - the goal, reached last time by the rule of the page (enough sets of as much as the target asks for, by the sets
      planned: push-ups 20, 20 of 2 × 10–20) or by anything in the last 21 days (`goalReached`) → "Goal reached: Front lever.
      Keep it up.", or in place of the last the skills that build on it and are not reached yet (`next`), two at most: "Goal
      reached: Wall handstand. Next: Handstand push-up.";
    - **once** → "do that once more, then the next step is yours";
    - below what is asked (`upTo`) → "now go up to 15 s, the target of this step"; when more than the target is asked, "now go
      up to 18 s before the next step";
    - with a setting that has no next step of its own (feet height without one), the way to a harder one in words, as always;
    - the target reached, but 21 days ago or longer → "see if you can still do it" (before the setting's way);
    - else (the next step is planned already, or too few sets) → "This step's target is 3 × 15 s: stay with it".

    An easier step of a skill whose goal was reached in the last 21 days says none of this: it has the hint of any
    exercise, as scapular pull-ups that warm up for weighted ones do.
- **Stall** (`shared/training/stall.ts`, `stallOf`): 4 sessions in a row without progress. `GET /api/days/:date` sends
  it with each entry as `stall`, `{ sessions, since, hard, holding }` or null: how many in a row, the date of the last
  progress (or of the session the run started with), whether they were hard, RPE 9+ in at least half of them (a session
  without an effort counts as not hard), and whether it is holding: the goal on that date is to lose weight (Profile &
  targets), and nothing was lost in the last session: its best set is as good as any of the run at its load and setting,
  and none at a heavier load or harder setting had as many reps (after one try of 62.5 kg × 2, 60 kg × 7 is held).
  - A session (a date's sets with something noted) is **progress** when its best set beats the best of the run as records
    rank them (setting, kg or bands, reps); the run counts from it then. Below that load or setting, or at it, it is
    progress too when it does more there than any session of the run before: a better best set, or more reps in total at
    the load, 8, 8, 6 then 8, 8, 8, or 10, 6, 5 then 9, 8, 7. So one try at a heavier load makes no stall: 60 kg × 8, 8,
    62.5 kg × 2, then 60 kg × 5, 5, × 6, 6 and × 7, 7 goes up. Not when a session of the run at a heavier load
    or harder setting (the other no less) had at least that best set and that total: after 62.5 kg × 8, 8, 8 the climb from 60 kg × 5, 5, 5
    to 8, 8, 8 is none. Of held sets the seconds add up, of sets that count reps
    in the time those reps first. The first session, then 4 that are no better, are a stall; the third of those is none
    yet.
  - The run **starts again**, with that session as its best: when it is 5 % lighter or more than the best of the run (a
    lighter week on purpose: 40 → 38 kg; weaker bands at the same kg; for bands that help, more help), when its setting
    is harder than the session before's, and when it comes 21 days or more after it; after sets that hold what the
    exercise no longer logs (kg on one that logs reps or bands now, bands, easier reps, reps in the time, help on one
    whose bands resist now). An easier setting is no fresh start, only no progress. Bands count by whether they resist
    or help now, as for records: turning that round reads the sessions anew. Heavy and light days in turn never stall,
    each light one starts the run again: accepted.
  - With "kg added to body weight" the 5 % are of both, the kg and the body weight (`bodyKg`): at 80 kg
    +20 → +19 kg is 1 % less, +15 kg is 5 %. Both sessions count with the body weight of the later one, so only kg taken
    off make a lighter week, no lighter body: +20 at 80 kg → +19 at 74 kg is 1 % less. A session from before the first
    weigh-in takes the body weight of the one it is compared with; when neither has one the added kg count alone, so
    +20 → +19 kg starts again then.
  - A session **cut short**, the exercise skipped that day after some sets (as a swap halfway does, see Swaps in [Exercises and equipment](exercises.md)), counts
    only when it was progress; else it is passed over, as if it had not been: neither one without progress nor a lighter
    one that starts the run again or is the lighter week.
  - It goes by the sessions before the date shown, like Last time and Best: a set logged that day changes nothing until
    the next day, so the hint stays while you train, and a past day shows what it showed then. 21 days or more after the
    last session there is none. Sessions kept apart on a holiday are a run of their own, as for Last time. Milestones
    are no sessions. An exercise that logs only its sets, or boulders, has none (`isRanked` in `shared/training/rules.ts`).
  - **The hint** after hard sessions with kg, also with every set at the top of the range: "Lighter week at 35 kg: no
    progress in 4 sessions, and they were hard" ("Use 35 kg" fills the next set): 90 % of last time's heaviest set,
    in whole steps (`loadStep`) down from it, at least one (`lighterKg` in `shared/units.ts`: 40 → 35, 41 → 36, 10 → 9 kg, 185 →
    165 lb). With "kg added to body weight" 90 % of both, by the body weight of the day: at 80 kg +20 → +10 kg and −20
    (help) → −25 kg; with nothing added left "Lighter week without added weight: …" ("No kg" empties the field);
    without a known body weight "with clearly less added weight", no number. When one step down takes off more than a
    quarter (3 kg), when all that is added is less than the 5 % (+2.5 at 80 kg), or for help without a known body weight,
    a variation.
  - Otherwise, in a stall: every set at the top → the usual next step, "go up to …", also after RPE 9+ (no "repeat once
    more"); else, when it is holding and wasn't hard, "Stay at 60 kg: held for 4 sessions, the aim while you lose weight"
    (the load of last time, or "Stay there" without one; as the weekly check-in says "Held while losing weight"); else
    "Try a variation, such as Archer push-up: no progress in 4 sessions", the harder one Next step names, if
    there is one; without a name when a set was below the range, where a harder one is no help. A setting made harder since last time comes before all of
    these: it starts anew.
  - **The lighter week** goes on for 7 days from its first session: "Lighter week: stay at 35 kg" ("Use 35 kg"; "stay
    without added weight", "No kg"), at the heaviest kg of the last one, with no "one more rep". From the 7th day on "Last
    time was the lighter week: back to 40 kg" ("Use 40 kg"), the heaviest kg of the session that stalled, until 14 days
    after the first; then the usual hints. Only after a stall that asked for one (`hard`), and while every session since
    was 5 % lighter or more than the one that stalled, with less kg: one that isn't ends it. One without any kg is passed
    over, they were forgotten, unless they are added to body weight. `lighterWeek` in the day's entry: `{ kg, over }`, the
    kg to use (null: without any) and whether the 7 days are over, or null.
  - **Other reps planned since**: a load that stalled at 5 reps says nothing about sets of 12–15. So the day sends no
    `stall` when the plan in force on the last session's date had other reps for the exercise than the day shown, and no
    `lighterWeek` when that of the session that stalled had (`othersPlannedIn` in `server/training/stall.ts`; holidays'
    plans count, "5–8" and "5-8, slowly" are the same range). What was lifted doesn't matter: planned 5 and stalled at 4
    is no change. The reps are those of the session's weekday; a session on a weekday the exercise isn't planned on goes by the reps that plan has on its other days;
    an exercise that plan doesn't have, or one the day shown doesn't plan (an extra), has none to compare and keeps both.
    A plan edited in place counts as if it had always been so.
- **% of body weight**: exercises with "kg added to body weight" (weighted ones; pull-ups, hangs, lock-offs, dips are
  marked when the column is added, `exercises.bodyweight`) show sets as (body + kg) / body, with the 7-day average
  weight of the set's date (`bodyKg` in the day, last time, the record, sessions and records): on Today's "Last time"
  and "Best" lines and the next-step hint, in Records, and as a "% body weight" switch of the History chart.
- **Hang timer** (Timer on cards of holds, of exercises with a saved timer, or with "10 s on / 20 s off" in the plan;
  `client/training/HangTimer.tsx`, `client/training/timer.ts`): get ready 5 s, hang (counting down, or up until "Done" when the hang is
  empty), off between the hangs of a set, rest between sets; beeps for the last 3 s before a hang and at its start and
  end, vibrates, keeps the screen on (Wake Lock). "Let go" ends a hang early. Each finished set is logged (with the
  seconds held when a set is one hang of an exercise that counts seconds, else the reps typed, and what the next set's other fields hold: its kg or bands, "with Red + Blue"
  under the clock); it stops after the planned sets. Its settings start from
  the plan's reps ("10 s, 3 min rest", or "Pause" as the German starter plan has it; "~10 min, 10 s on / 20 s off" → 20 hangs) and are saved with the exercise
  (`exercises.timer`, JSON) once changed under Settings.
- **Rest timer** (`client/training/rest.ts`, `rest-state.ts`, `day/RestBar.tsx`): logging a set on Training starts a rest
  bar above the bottom bar: "Rest 1:42" ("Rest 42 s" in the last minute) over the name of the exercise it is of, `+30 s` and × (Skip rest). The next set can
  be logged meanwhile, which starts the rest again; the page scrolls the tapped button out from under the bar if it is
  there, and its end can be scrolled above the bar. At the end the bar says "Rest over" for 10 s and goes.
  - **Length**, the first there is: the exercise's own (`exercises.rest_seconds`, whole seconds from 5 to 1,800 or NULL,
    sent as `restSeconds`; left out of a `PUT /api/exercises/:id` it stays, anything else is 400; More → Exercises →
    "Rest after a set"), "3 min rest" in the plan's reps (read as the hang timer does, cut to 5 s–30 min), 2:00. A rest
    made longer with `+30 s` offers "Keep 3:00", which makes it the exercise's own (needs a connection; under 375 px a
    pin and the time). Keep, the hang timer's settings and a setting added on Training send only that and what a `PUT`
    always needs (name, groups, measure, archived), so an older list on the phone takes back nothing beyond those four;
    a change on More → Exercises does the same (what to log per set goes as one: `track`, `measure`, `countsReps`;
    so do the muscle groups and which of them help).
  - **It does not start** on another date than today (or, in a workout past midnight, the day the app stays on), for a set the hang timer logged (it has its own rest; starting the
    hang timer ends the rest), after a session (one with boulders, `track` `climbs`, however many sets
    are planned: each is a whole session; an exercise planned as `1` set, for one swapped in the one it is done instead of; an extra with nothing to note per set, `track`
    `sets`), or once nothing is left to do that day: no exercise still to do, optional
    ones included, and no more of this one, up to the upper end of "5–6". Any other extra has no planned sets, so one
    more may always follow.
  - **It ends** early with a set that starts no rest, with the first boulder of a session (which logs it), with Undo set of its exercise (another's leaves it), removing the
    extra, a set the server refuses, and skipping an exercise when nothing is left to do then. After Skip rest the focus
    is on its exercise's Log button.
  - **The setting** (More → Settings → Rest timer): Off, Silent (default; vibrates at the end where the phone can) or
    With sound (also beeps in the last 3 seconds and at the end, as the hang timer does before a hang). The `rest_timer`
    key of the person's settings (`GET/PUT /api/settings`, `{ restTimer: 'off' | 'silent' | 'sound' }`), kept on the
    device like the units.
  - It goes by the wall clock and is kept on the device as the person's own (`person:<id>:rest`), so after a reload, a
    locked phone or a switch to someone else and back it shows the time really left, and it runs without a connection.
    With the clock moved back past its start it starts over from there; it never shows more than its length. The screen
    stays on while the bar shows (Wake Lock). Two tabs share the rest: `+30 s` and Skip in one count in the other, and
    a tab whose own rest ended leaves the newer one.
  - **Known limit**: with the screen off or another app in front, a browser may delay the signal or drop it, and it comes
    only while Training is open. A signal that would come 10 s late or more is left out.
- Exercises are archived instead of deleted: an archived exercise leaves the plan of today and later ones, and the
  holidays not ended yet (earlier plans and ended holidays keep it), and the pickers, its logged sets
  stay (and count). The plan of today holds its earlier days too: they lose the entry as well (its planned sets, and
  its minutes in all, so their done sets count with the exercise's minutes per set again); start a new plan first to
  keep those days as they were. An ended plan or holiday that goes on again (the plan after it deleted or started later,
  the holiday's end moved) loses the exercises archived since, for good (moving the date back doesn't bring them back),
  and a holiday noted late that is still on starts without them. An archived exercise can be restored; only archived exercises can be deleted for good. More → Exercises lists
  both A–Z (case-insensitive), like the extras picker.
- More → Data: `/api/export.json` (your data, every table of it: training and nutrition, waist, supplements and their days, reminder
  settings and sent reminders, your settings as `app_settings`, `imported_items`; without `user_id`; not the `idempotency_keys`
  cache, the users or the instance's settings), `/api/export.csv` (one row per done set; its last column "bands"
  names the set's bands, "Red + Blue", empty for none) and `/api/export-diary.csv` (one row per diary entry).
- History: sets per muscle group for the last 8 weeks, training days, and per exercise the sessions with a chart
  (the boulders topped where any are noted; for an exercise with bands the strongest bands, or the least help, with their range, see Bands in [Exercises and equipment](exercises.md); else heaviest set if any kg was noted,
  else most reps, else sets).
- **Records & milestones** (History, `server/training/records.ts`, `client/training/RecordsCard.tsx`): an exercise's personal
  record is its best set from logged sets and milestones together — the harder setting first (exercises with one), then
  the stronger bands (their strength, then their upper ends; the weaker ones where they help; see Bands in [Exercises and equipment](exercises.md)), then heavier
  (for exercises with kg heavier comes before the bands), then more reps (or seconds); no
  kg counts as bodyweight (0 kg), so bodyweight exercises go by reps (`beats`/`bestOf`/`newRecord` in
  `shared/training/rules.ts`, given the person's bands). Milestones have no bands: for an exercise with bands they
  count as none. `GET /api/records` lists per exercise the steps its record went up by (each day's best
  that beat everything before; the card shows the last and "+9 kg since 28 May"). Milestones are entered by hand
  (`/api/milestones` CRUD): a date and an exercise with reps/seconds and kg (e.g. a max from before the app), or just a
  note ("First 7A boulder"); they go with their exercise when it is deleted. Today: tracked cards show "Best, 28 May:
  1 × 36 kg" (`best` in `GET /api/days/:date` = the record before that date; hidden when it was set last time) and the
  day's set that beats it gets a trophy and a "New best" badge. Milestone writes need a connection (not queued offline).
- An exercise shows as done (✓) once the lower end of its planned sets is reached ("5–6" → 5).
  Planned sets written downwards ("4–2") are no range: the first number counts, for the dots and the rest timer too.
  Sets done are a whole number 0–9,999 (400 for anything else, nothing written).
- Extras: on the Training screen any exercise can be added to just that date ("Add extra"). It is stored only as that
  day's log entry, never in the plan, and its sets count like any other. `PUT /api/days/:date/extras/:exerciseId` adds it
  without a set (queued offline, 204 again too); on the day already, it stays as it is, with the sets logged on another
  device meanwhile. The picker lists the exercises A–Z.
- The plan repeats every week. Changing it does not change what was logged: sets logged on a day
  still show on that day after the exercise was moved or removed from the plan.
