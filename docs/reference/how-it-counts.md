# How it counts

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
  one line for the date, "Today" and "4 / 6" (under it on a holiday's dates its tag, see Holidays), over a segment per
  exercise. Then one exercise on top ("Up next" in
  the card): the first one still to do (optional ones last, an extra without a set before them), or the one tapped in "Later today". Its card shows the
  target and notes in one line (and "Kept apart from your usual Dips" for a session kept apart), the setting,
  "0 / 1–2 sets · Last time …", a tile per planned set (today's values over
  "was" last time's, on a second line where they don't fit beside each other; sets over the lower end of "5–6" dashed),
  the hint in at most two lines, what to do first (tap for all of it; its "Use 35 kg" goes while the next set says that already),
  the next set
  with − and + (reps by 1, seconds by 5, kg by 1 below 10 kg and 2.5 from there, lb by 1 below 20 lb and 5 from there, `loadStep` in `shared/units.ts`; one amount sits beside the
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
  "5–6", less the sets done that day), one swapped in for a skipped one with what it takes over (see Swaps), by the plan
  of each date, a holiday's on its dates (`GET /api/weeks/:date`,
  from `?from`, else the date).
- The day's "x of y done" leaves out optional exercises until they are done, and skipped ones. A planned exercise
  without done sets can be skipped on purpose for that date (and the skip undone), one with some swapped (see Swaps).
- The week card also shows "+N planned": sets of required, not skipped plan entries from today to Sunday that are
  not done yet (from the lower end of "5–6").
- Reps and kg per set: each exercise says what Today asks for per set (More → Exercises → "Per set, log": just the
  set, reps, seconds, reps + kg, seconds + kg, reps + bands, seconds + bands, reps + kg + bands, seconds + kg + bands, or boulders per colour;
  `exercises.track` = `sets`/`amount`/`weighted`/`bands`/`weighted_bands`/`climbs` plus `measure`; bands per set: see Bands; boulders: see Gyms). Tracked
  exercises list their done sets with fields and a next set filled in from the set before it today, else the same set
  last time (or its last set), else the planned reps if they are one number (`suggestedSet` in `client/training/sets.ts`); +
  "Log set" logs it as it stands. The card shows "Last time, Tue 17 Nov: 3, 3 × 25 kg" (the last earlier date with
  details, `previous` in `GET /api/days/:date`; on holiday, see Holidays). Done sets are corrected under "Details"; untracked exercises can still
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
  "10 s") is held against last time's sets. Every set at the top → "go up to 40.5 kg" (+2.5 kg, +1 kg under 10 kg;
  "Use 40.5 kg" fills the next set), with a setting → its next step (feet to hands 60 → 55 cm; without a step, or where
  it would go below 0, "feet to hands below 3 cm"), with bands → the next bands up ("go up to Red + Blue (18–39 kg)", "Use Red +
  Blue" picks them for the next set; see Bands), or down when they help (see Assisted), or a harder variation without kg
  (with a nudge when 4+ above the plan). For an exercise linked to the library whose family has a harder one, that one is
  named, by your name for it if you have it: "add weight or a harder variation, such as Archer push-up" (see
  Variations). A set below the bottom → stay at that weight (or those bands); in the range → one more rep. Top reached
  at RPE 9+ → repeat once more. No hint for reps text without a leading number ("hold", "~10 min"). In a stall,
  and in and after the lighter week it asked for, its own hint comes first (see Stall).
  - **A step of a skill followed** (see Skills): **ready** → "Ready for the next step: Advanced tuck front lever", **back** → "Maybe a step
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
  - A session **cut short**, the exercise skipped that day after some sets (as a swap halfway does, see Swaps), counts
    only when it was progress; else it is passed over, as if it had not been: neither one without progress nor a lighter
    one that starts the run again or is the lighter week.
  - It goes by the sessions before the date shown, like Last time and Best: a set logged that day changes nothing until
    the next day, so the hint stays while you train, and a past day shows what it showed then. 21 days or more after the
    last session there is none. Sessions kept apart on a holiday are a run of their own, as for Last time. Milestones
    are no sessions. An exercise that logs only its sets, or boulders, has none (`isRanked` in `shared/training/rules.ts`).
  - **The hint** after hard sessions with kg, also with every set at the top of the range: "Lighter week at 35 kg: no
    progress in 4 sessions, and they were hard" ("Use 35 kg" fills the next set): 90 % of last time's heaviest set,
    in whole − steps down from it, at least one (`lighterKg` in `shared/units.ts`: 40 → 35, 41 → 36, 10 → 9 kg, 185 →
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
- **Skills** (`shared/training/skills/`): a skill is a goal one could be happy to stop at, such as the front lever, and
  the steps on the way to it. Each step is an exercise of the library with a **target**, sets of so many reps or seconds
  as that exercise counts them (for one side where it does). A harder goal is a skill of its own that needs this one's,
  never more steps after it. `skills.ts` holds them, each in a **group** (legs, push, pull, core):
  - **Legs**
    - **Pistol squat** (`pistol-squat`): assisted pistol squat 3 × 5 → box pistol 3 × 5 → pistol squat 3 × 5. Needs
      bodyweight squat 1 × 20 and Bulgarian split squat 3 × 8.
    - **Shrimp squat** (`shrimp-squat`): beginner shrimp squat 3 × 8 → intermediate shrimp squat 3 × 8 → shrimp squat
      3 × 8. Needs Bulgarian split squat 3 × 8.
    - **Dragon squat** (`dragon-squat`): assisted dragon squat 3 × 5 → elevated dragon squat 3 × 5 → dragon squat 3 × 3.
      Needs pistol squat 3 × 5 and shrimp squat 3 × 5.
    - **Nordic curl** (`nordic-curl`): sliding leg curl 3 × 8 → single-leg sliding leg curl 3 × 8 → negative Nordic curl
      3 × 5 → Nordic curl 3 × 5. Needs single-leg glute bridge 3 × 8.
    - **Full bridge** (`bridge`): straight bridge 3 × 12 → incline bridge 3 × 12 → full bridge 3 × 8. Needs glute bridge
      3 × 12.
    - **Stand-to-stand bridge** (`stand-to-stand-bridge`): wall-walking bridge 3 × 5 → stand-to-stand bridge 3 × 3.
      Needs full bridge 3 × 8.
  - **Push**
    - **Push-up** (`push-up`): wall push-up 3 × 8 → incline push-up 3 × 8 or knee push-up 3 × 8 → push-up 3 × 8. Needs
      nothing.
    - **One-arm push-up** (`one-arm-push-up`): narrow push-up 3 × 8 → archer push-up 3 × 8 → incline one-arm push-up
      3 × 8 → one-arm push-up 3 × 5. Needs push-up 3 × 8.
    - **Rings-turned-out push-up** (`rto-push-up`): ring push-up 3 × 8 → rings-turned-out push-up 3 × 8. Needs push-up
      3 × 8; before the rings-turned-out push-up: rings-turned-out support hold 3 × 15 s.
    - **Wall handstand** (`wall-handstand`): wall walk 3 × 5 → chest-to-wall handstand 3 × 30 s. Needs nothing.
    - **Handstand push-up** (`handstand-push-up`): pike push-up 3 × 8 → elevated pike push-up 3 × 8 → negative handstand
      push-up 3 × 3, 5 s down each → handstand push-up 3 × 5. Needs push-up 3 × 8; before the negative handstand
      push-up: chest-to-wall handstand 3 × 30 s.
    - **Freestanding handstand** (`freestanding-handstand`): handstand kick-up 1 × 5 → handstand toe pull 3 × 5 →
      freestanding handstand 3 × 10 s. Needs chest-to-wall handstand 3 × 30 s.
    - **Freestanding handstand push-up** (`freestanding-handstand-push-up`): deep handstand push-up 3 × 5 → freestanding
      handstand push-up 3 × 3. Needs handstand push-up 3 × 5 and freestanding handstand 3 × 30 s.
    - **Dip** (`dip`): support hold 3 × 30 s → negative dip 3 × 3, 7 s down each → dip 3 × 8. Needs nothing.
    - **Ring dip** (`ring-dip`): ring support hold 3 × 30 s → rings-turned-out support hold 3 × 15 s → ring dip 3 × 8.
      Needs dip 3 × 8.
    - **Planche** (`planche`, held with straight arms): planche lean 3 × 30 s → frog stand 3 × 20 s → tuck planche
      3 × 15 s → advanced tuck planche 3 × 10 s → straddle planche 3 × 6 s → planche 1 × 5 s. Needs push-up 1 × 20;
      before the tuck planche: pseudo planche push-up 3 × 8.
  - **Pull**
    - **Pull-up** (`pull-up`): dead hang 3 × 30 s → scapular pull-up 3 × 8 → negative pull-up 3 × 3, 7 s down each or
      band-assisted pull-up 3 × 8 → pull-up 3 × 8. Needs nothing.
    - **One-arm pull-up** (`one-arm-pull-up`): archer pull-up 3 × 5 → assisted one-arm pull-up 3 × 3 → negative one-arm
      pull-up 3 × 3, 7 s down each → one-arm pull-up 1 × 1. Needs pull-up 1 × 12.
    - **Bar muscle-up** (`muscle-up`): chest-to-bar pull-up 3 × 5 → negative muscle-up 3 × 3, 5 s down each → bar
      muscle-up 1 × 1. Needs pull-up 1 × 10 and dip 1 × 10; before the negative muscle-up: straight-bar dip 3 × 5.
    - **Ring muscle-up** (`ring-muscle-up`): false-grip pull-up 3 × 5 → ring muscle-up 1 × 1. Needs pull-up 1 × 10 and
      ring dip 3 × 8; before the ring muscle-up: negative muscle-up 3 × 3, 5 s down each.
    - **Front lever** (`front-lever`, held with straight arms): tuck front lever 3 × 15 s → advanced tuck front lever
      3 × 12 s → one-leg front lever 3 × 10 s or straddle front lever 3 × 10 s → front lever 1 × 5 s. Needs pull-up
      1 × 8, inverted row 3 × 8 and hollow hold 3 × 30 s.
    - **Back lever** (`back-lever`, held with straight arms): German hang 3 × 30 s → skin the cat 3 × 3 → tuck back
      lever 3 × 15 s → advanced tuck back lever 3 × 10 s → straddle back lever 3 × 8 s → back lever 1 × 5 s. Needs
      pull-up 1 × 5.
    - **One-arm inverted row** (`one-arm-row`): inverted row 3 × 8 → elevated inverted row 3 × 8 → archer row 3 × 8 →
      one-arm inverted row 3 × 5. Needs nothing.
  - **Core**
    - **L-sit** (`l-sit`): foot-supported L-sit 3 × 20 s → tuck L-sit 3 × 20 s → one-leg L-sit 3 × 10 s → L-sit
      3 × 15 s. Needs support hold 3 × 15 s.
    - **V-sit** (`v-sit`): straddle L-sit 3 × 10 s → V-sit 3 × 5 s. Needs L-sit 3 × 15 s.
    - **Toes-to-bar** (`toes-to-bar`): reverse crunch 3 × 8 → lying leg raise 3 × 8 → hanging knee raise 3 × 8 → hanging
      leg raise 3 × 8 → toes-to-bar 3 × 8. Needs nothing.
    - **Dragon flag** (`dragon-flag`): tuck dragon flag 3 × 8 → one-leg dragon flag 3 × 5 → negative dragon flag 3 × 5,
      5 s down each → dragon flag 3 × 5. Needs lying leg raise 1 × 15.
    - **Standing ab wheel rollout** (`standing-ab-wheel-rollout`): ab wheel rollout 3 × 8 → standing ab wheel rollout
      3 × 5. Needs plank 3 × 30 s and hollow hold 3 × 30 s.
    - **Human flag** (`human-flag`, held with straight arms): vertical flag 3 × 20 s → tuck human flag 3 × 10 s →
      one-leg human flag 3 × 8 s → straddle human flag 3 × 6 s → human flag 1 × 5 s. Needs pull-up 1 × 8 and pike
      push-up 1 × 10.
  - **The tree** (`graph.ts`) is worked out from the needs, never written down a second time: a skill **builds on** each
    skill whose goal it or one of its steps needs (the front lever on the pull-up), and that one **opens** it. An exercise
    that is only a step of another skill makes no such tie. In its group a skill stands under the first one of the same
    group it builds on.
  - A step comes after the one above it, or after any one of those it names (`after`). Its **level** is one more than the
    highest of these: the one-leg and the straddle front lever are both 3, the full one 4 (`graph.ts`).
  - The **needs** are what usually comes first. They block nothing.
  - The skills, their steps and their targets are the same for everyone; there are none of one's own. A step can be
    skipped, a higher number of reps planned asks for more than the target (`upTo`, below), and bands are help within a
    step, no step of their own (but for the band-assisted pull-up).
  - The targets are coaching conventions, not measured values. An id is permanent. An exercise is a step of at most one
    skill, every step leads to its goal, and no order goes against a family's (`skills.test.ts`).
  - **Following**: `PUT` + `DELETE /api/skills/:id/followed` (204, also when asked again). It changes neither the plan nor
    the log. The person's setting `skills` holds the ids; one this version doesn't know is not shown and stays stored.
    Nothing else about a skill is stored: how far one is, is worked out from the sets, the milestones and the plan each
    time (`server/training/skills.ts`), so a set corrected later is right here too.
  - **The answers**: `GET /api/skills`, every skill there is, `[{ id, followed, step, level, levels, done }]` (`step`: the
    library id of the step you are on; `done`: the goal is reached), and `GET /api/skills/:id`, the same with `reachedBy`
    (below), `needs`, `steps` and `line`; followed or not alike, an unknown skill 404. They go by what was logged up to and with today, and
    by the usual plan in force tomorrow (never a holiday's), so a step that starts tomorrow counts as planned already.
    What a holiday keeps apart is left out, sets and days: it is no part of the usual progression (see Holidays).
  - **Reaching a target** (`sessions.ts`), from the sessions the stall goes by (a date's sets with something noted): a
    session reaches it when enough of its sets without help are at least the amount.
    - Enough sets: as many as planned (the lower end of "2–3") or as noted that day, whichever is more, but at least 2
      and never more than the target's. Tuck, 3 × 15 s: 15, 15 reaches it with 2 sets planned and not with 3; 15, 15, 12
      doesn't with 2 planned either; 15, 15, 15, 9 does. For 1 × 5 s one set is enough, for 1 × 1 one rep.
    - With help is a set with a negative kg, or with bands where they help (Assisted, see Bands), also from when the
      exercise still logged bands. It counts as noted, but never reaches the target.
    - Where the library's exercise is itself done with helping bands (the band-assisted pull-up), they are the exercise and
      no help: 8, 8, 8 with a band reaches that step, whichever band it was. The same bands under a pull-up stay help.
    - A session **cut short** (see Stall) is passed over unless it reached the target. A set without its reps or seconds
      counts as not done.
    - **In a row** are two neighbouring sessions that both reach it, fewer than 21 days apart (the stall's break), the
      later one at the same setting or a harder one: pike push-ups 8, 8, 8 at 60 cm and then at 55 cm are, at 55 and
      then 60 cm they are not.
    - **Too hard** is a session whose best set, with help or without, is below a third of the target, rounded down
      to whole reps or seconds: below 5 s for the tuck, 4 s for the advanced tuck, 2 reps for the pike push-ups, 1 for
      the negatives, the handstand push-ups and the front lever. One clean handstand push-up a set is a start; without
      a single rep or second every target was too hard, one of 1 × 1 too.
  - **On the Training day** (`daySkill` in `standing.ts`) a step of a followed skill stands at one of these, from the
    sessions before the date and what is planned on any weekday. The amount asked is `upTo`: the target's, or the top
    of the planned range when that is higher (planned 5–8 s, the tuck asks 15 s; planned 12–20 s, 20 s), or more after a
    failed move (below).
    - **ready** for the next step: the last two sessions reached it in a row, the last fewer than 21 days ago: 15, 15, 15
      then 16, 15, 15. From the advanced tuck there are two to choose from. **once**: only the last one did, or the two
      are not in a row. Neither for the goal.
    - **back**: the last two sessions since the step is in the usual plan (below) were too hard, fewer than 21 days apart
      and the last fewer than 21 days ago: the advanced tuck (3 × 12 s) at 3, 3 then 3, 2. It leads to the step before, of
      several to those done before, or to all of them when none was. Never for the first step.
    - None of these once the **goal is reached**, by the rule for goals and needs below, on a day fewer than 21 days ago
      (a milestone's date counts too): who does scapular pull-ups to warm up for weighted pull-ups 5, 5, 5 is not sent on
      to negatives. Longer ago the steps lead again, as after a long break. Only the goal itself still leads **back**, by
      its last two sessions when both came after the day it was reached: the front lever held 5 s once by luck, then an
      injury, and 0 s on two days. The easier steps beside it stay silent until the 21 days are over.
      Of an exercise a holiday keeps apart, the goal may have been reached at home as well.
    - Else nothing. Also not back while any of the steps right before it is planned (back from the front lever with the
      one leg planned, though only the straddle was done before: there is an easier step in the plan already), and not
      ready or once while any later step is (a tuck kept to warm up for the straddle).
    - **A try** is a day at a step that wasn't in the usual plan in force that day, on any weekday. Only the other days
      say that one moved up, together as long as the plans have the step without a break: **a stay**. So the tuck done in
      full every Monday and Thursday is ready, whatever is tried of the advanced tuck on Saturday and Sunday, and back
      counts no try from before the move. In a holiday's plan only, a step is tried too.
    - Of two next steps each day goes by its own: with the one leg planned, the straddle is only tried. Planned one right
      after the other they are one stay, and a hard day at each makes it a failed move.
    - After a stay at the next step the count starts anew: two sessions with a day of it between them are not in a row, and
      none counts once a later day of it followed.
    - **A failed move** is a stay whose last two days were both too hard, fewer than 21 days apart. After it the target
      alone is not enough: `upTo` is a fifth more than was reached before that stay, rounded up. The tuck at 15, 15, 15,
      the advanced tuck in its place too hard on 12 and 15 October: back at the tuck it asks for 18 s, and after failing
      again from there for 22 s; 3 negatives become 4, 8 pike push-ups 10. So each new try follows real progress, and
      nobody moves up and back without end.
    - Reached is what every set asked for came to, the better of the last two sessions. It goes by the target alone, not
      by the sets planned: 15, 15 counts here also with 3 sets planned.
    - Only the last failed move counts. It is forgotten once a later stay ended better, once a session since it began
      reached the next step's target (a try too), and half a year (182 days) after its last day. It asks for nothing more
      of who moved up before reaching the target, nor at a harder setting than before the move.
    - A plan edited in place counts as if it had always been so, as everywhere: who takes the next step out of the plan it
      was in, instead of moving back, has only tried it. Moving by hand is always possible.
    - `GET /api/days/:date` sends it as `skill: { id, standing, to, upTo, goalReached, next }` (`goalReached`: the
      goal is, as above; `next`: with the goal itself the ids of the skills that build on this one and were never reached
      before the date, else empty) with each entry whose exercise is linked to
      such a step, an extra too (`skillsOn` in `server/training/skills.ts`); every other entry has no `skill`. Each
      exercise goes by its own sessions, also when two are one step.
    - Planned is what the plan in force on the date holds (a holiday's while on one), and also the usual plan then and
      every later one. So a step moved to from tomorrow on, or during a holiday, is not offered again.
    - An exercise a holiday keeps apart goes by the sessions kept apart, any other by the rest, as Last time does.
  - **The states of the steps** (`answers.ts`), the first that applies. Here the target's amount alone counts, and the
    plan says nothing of the number of sets (two at 15 s reach the tuck's, however many are planned):
    - *reached*: two sessions in a row at some time; the goal: as a need is, by the one rule below, once;
    - *training*: in the usual plan in force tomorrow; only when none of the skill's steps is, done in the last 21 days;
    - *passed*: a step after it is reached, in training or was ever done (the straddle passes both tucks, not the one leg);
    - *open*.
    - A day whose best set is below a third of the target (exactly, 1.67 s for the front lever) is only a try: it is no
      training and passes nothing. So 1 s of a front lever for fun leaves a beginner at the tuck. With nothing noted, a
      day with a set done counts.
    - Steps never done hold nobody up: pull-ups 8, 8, 8 without a dead hang ever reach the goal, 5, 4, 4 stand at it (step 4
      of 4), with all before it passed. So does who trains only something harder than the goal, but too little to reach it:
      weighted pull-ups 3, 3, 3 stand at the pull-up, still open. More than a try is enough (a third of the goal's
      amount, or of the harder one's own as a step), without help; one that logs no amounts counts.
    - The same goes for exercises about as hard as the goal, or harder, that no step and no family says so of (`alike` in
      `skills.ts`), as nobody who does them needs the steps before it: chin-ups 3 × 12 stand at the pull-up, still open.
      They never reach the goal nor meet a need. Only what nobody argues about is named:
      - pull-up: chin-up, neutral-grip, chest-to-bar, false-grip, archer and negative one-arm pull-up; dip: straight-bar dip;
      - push-up: narrow, band, pseudo planche, rings-turned-out and handstand push-up;
      - wall handstand: handstand toe pull, freestanding handstand, handstand push-up; freestanding handstand and handstand
        push-up: freestanding handstand push-up;
      - pistol and shrimp squat: dragon squat; bridge: stand-to-stand bridge; L-sit: straddle L-sit and V-sit.
  - **The step you are on** is the last one in training, also when it is reached already: you are on it until you move,
    and after going back you are on the easier one, though the harder one was done last week. Training none, it is the one
    after the furthest reached or passed (of two the one done last, else the first), the goal once that is reached, or
    the first step. After a year's break from the straddle that is the straddle.
  - **A goal is reached and a need is met** by one rule (`reached.ts`), so no page calls an exercise done as a need and open
    as a goal. A target, sets of an amount of an exercise, is reached by any of these, however long ago:
    1. the exercise itself: one session that reaches it, or a milestone of as many reps or seconds without help;
    2. something harder with half of the amount, rounded up, in as many sets of one session (by the rule of enough sets
       above), without help, or a milestone of that half. Harder is one later in its family (see Variations), a later
       step of its skill, and the exercise itself with kg added. A weighted variation is harder only with kg. So 3 × 8
       pull-ups are reached by 4, 4, 4 with kg, noted as weighted pull-ups or as pull-ups, and 3 × 8 dips by weighted
       dips; a single rep with 2.5 kg reaches nothing. A set with either half as much and kg or the whole amount without
       counts: dips 8, then 4, 4 with 20 kg. Where the harder one counts seconds and this one reps, or the other way round,
       half of what it asks for as a step stands in: dips 4, 4, 4 for a support hold of 3 × 15 s;
    3. a skill that is itself reached and asks for at least as much of the exercise first, for itself or for one of its
       steps, and so on up the tree. A muscle-up (pull-up 1 × 10, dip 1 × 10) says that pull-up 3 × 8 and dip 3 × 8 are
       reached, a free handstand that the wall handstand is; a back lever (pull-up 1 × 5) says nothing of pull-up 3 × 8.

    **By what** a goal was reached (`reachedBy`) is null while it is open, and once its own sets without kg reached it, on
    any day. Else it is the latest that did, of one day the first of: the goal's own sets with kg added or a harder
    exercise, `{ date, exercise, amounts, weighted }` (the sets that count, as many as the target asks for; `weighted`: they
    need the kg added), then a skill, `{ date, skill }`. A skill that was itself reached only through another names that
    one: who did ring muscle-ups reads that at the dip, not the ring dip between them.
  - **Not judged** (`tracked: false`): your exercise logs only its sets or boulders, or counts reps where the library
    counts seconds. It stands at nothing and is reached by no session, but is in training and passes steps like others.
    Several of your exercises linked to one step count together by date, archived ones too; the one to go on with is a
    planned one, else one that can be judged, else the first (`goOnWith`).
  - **Moving a step**, up or back: `POST /api/skills/:id/step` (`server/training/skill-step.ts`) with `{ to, from }`, the
    library ids of two steps, puts `to` in the place of `from` in the usual plan; with `{ to, weekdays }` (1 Monday to 7,
    at least one) it puts `to` on these days. 200 `{ exerciseId, planId, startsOn, holidayUntil }`. All in one
    transaction: a refused or failed one leaves nothing behind.
    - **From when**: today; tomorrow once sets of `from` are logged today, or it is skipped today or swapped
      for another, so today still shows what was planned.
    - **Which plan**: past days are never planned anew. The usual plan in force on that first day, when it started before
      it, is split: a copy starts on that day, also before later plans, and is in force until the next one starts. Its
      note is "Front lever: Advanced tuck front lever", the goal's and the step's name (moved to the goal its name
      alone). The copy and every later plan get the step, the old plan never. A plan that starts on that very day is
      changed in place, so two moves on a day make one plan. A plan that doesn't have the old step (or has the new one on
      each day asked for) is not changed, nor split. Moving on from there changes the note a move gave a plan to the new
      step's; a note of your own is never touched.
      - After the tuck's sets on 7 December its move starts on the 8th. The pike push-up, not done that day, moved the
        same evening, starts on the 7th: three plans, since November, the 7th with the new push-up, and the 8th with
        both.
      - The very first plan applies to the days before it as well. When it starts today or later it is changed in
        place, so those days show the new step as planned.
    - **In a week**: each entry of `from`, on any weekday, gets `to` with the reps of a new step (below); its sets, notes,
      place and optional stay, its minutes go. A day has `to` once: where it is already the entry of `from` goes instead,
      as does a second one. A new weekday's entry is at the end of the day, with the target's sets, unless that day has
      `to`.
    - **Your exercise**: the one linked to `to` the skill shows (below), else an archived one, which is restored, else it
      is added from the library; one that has only its name is linked to it, or the app would not know it for the step.
    - **Holidays** keep their own week; `holidayUntil` is the last day of the one it starts in, else null.
    - `planId` is the first plan with the step, `startsOn` the day from which that is in force. Asked again there is
      nothing of `from` left (or each day has `to`): the same answer with the same exercise, nothing changed.
    - **Asked before**: `GET /api/skills/:id/step?to=…&from=…` (`from` may be left out) answers what the move would do
      now and writes nothing: `{ replaces, startsOn, holidayUntil, days, taken }`, worked out by the functions the move
      itself uses (`workOut`, `changeOf`). `replaces`: `from` is planned from `startsOn` on, in the plan in force or a later
      one, so `{ to, from }` is the move to send; else it is `{ to, weekdays }`, and `startsOn` is that one's, today. `days`,
      where it replaces: each day that changes, `{ plan, weekday, sets, reps, isThere }`, by plan (null: the one in force
      from `startsOn`; else the first day of the later one), then weekday; `isThere`: the day has `to` already, with these
      sets and reps, and only the old entry goes. `taken`, else: the weekdays that have `to` in each of these plans, where
      the move would add nothing. 400 and 404 as the move.
    - 400: a `to` or `from` that is no step of the skill, both the same, both or neither of `from` and `weekdays`; 409:
      neither `from` nor `to` is in the usual plan from then on, so there are days to choose.
  - **Reps of a new step** (`plannedReps`): from 60 % of the target, rounded up, to the target: 5–8, 3–5, 2–3, 9–15 s,
    8–12 s, 6–10 s, 18–30 s; for a target of one or two just that, "1".
  - **Best and the line**: a session's share of the target is the mean over the sets it asks for, the best ones without
    help, each at most 1 and a missing one 0. Best is the session with the highest share, the latest of equals. The line
    has a point per day, the step's level plus the share, at most 0.99: 6, 6, 6 s of the advanced tuck's 12 s is 2.5, a
    finished tuck 1.99, below any day of the advanced tuck. Of two steps on a day the higher one counts. Days with help
    only are left out.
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
- **New exercise** (More → Exercises): `POST /api/exercises` with `name` (trimmed, 1–80 characters,
  `exerciseNameProblem` in `shared/training/rules.ts`; blank: 400 "Give the exercise a name.", longer: 400),
  `groupIds` (the muscle groups it trains, a list of ids, empty for none; anything else is 400, as `PUT
  /api/exercises/:id` answers it) and `secondaryGroupIds` (left out: none). It is made in one transaction with its
  groups: one that can't be linked (no group of that id, another person's) is 400, nothing written. It starts
  logged as a count of sets.
  A copy's name and a changed one (`PUT /api/exercises/:id`) keep to the same limit; a longer name stored before there
  was a limit stays, and the exercise's other changes save with it.
- **Copy** (More → Exercises, copy icon): a new exercise under the name given with the same groups (the same
  ones secondary), per-set logging, easier variation, activity and minutes, body weight, own effort, timer and rest,
  equipment and the same library exercise; not its plan entries, sets or milestones (`POST /api/exercises/:id/copy`).
- **Delete or archive** (More → Exercises): an exercise never used has **Delete**, one used **Archive**, as foods and
  supplements do. Used (`used` in `GET /api/exercises`, `usedExercises` in `server/training/exercises.ts`): a set done, a
  day it was skipped, an effort, a milestone, a value of its setting, or a place in a usual plan or holiday that has
  ended. Only planned now, or added to a day without a set, is not: it goes with its plan entries, and one from the
  library can be added again. `DELETE /api/exercises/:id?unused=1` checks that again and answers 409 for one used
  meanwhile; without `unused` it deletes with all that is logged, which the app asks for from the Archive only. An
  archived one leaves the plan and the pickers and keeps its sets. It is restored from the Archive (at the end of the
  page), or with a tap where the library shows it: Add from library, the variations, a search in Add an extra.
- **Library exercise** (`exercises.library_id`, sent as `libraryId`): the exercise of the library (see First run) one of
  yours is, or null for your own. Adding it from the library sets it; name, muscle groups and logging are yours to change
  and stay. Several of yours may be the same one. `PUT /api/exercises/:id` doesn't take it, so an app from before it wipes
  nothing. An id this version doesn't know (stored by a later one) is sent as null and stays stored.
  - **Linking what you have**: `libraryMatch` (`shared/training/starter/match.ts`) says which library exercise a name
    means: the whole name, whatever its case, accents, punctuation, word order and plural (dips, flies, calves), written
    in one word or several ("Bizeps-Curls"), by the library's other names too, in English and German alike ("Dips" is the
    Dip, "Military press" the Overhead press; "Weighted pull-up 1RM" is none). It is only ever suggested, in Add from library ("You have it as Dips": **Link** or **Add anyway**) and on
    Exercises ("8 of yours look like library exercises", a list with a Link each, archived ones left out), and nothing is
    linked without a tap. One already linked is not suggested, nor one like a library exercise another of yours, archived
    or not, is linked to.
  - Linking stores only the id, and what the exercise needs while that isn't said (Equipment, below): name, muscle groups
    and logging stay. Taking the link off, or linking to another one, takes the equipment back while it is still what the
    old one needs (a new one then fills in its own); equipment you changed stays (`neededOnceLinked` in
    `shared/training/starter/exercises.ts`). `PUT /api/exercises/:id/library` with
    `{ libraryId }`, an id of the library or null to take the link off (anything else 400, no such exercise 404); it
    answers the exercise. One linked under a name the library doesn't call it by in any language shows "Library: Overhead
    press" on Exercises, with **Unlink**.
  - **Use the library's**: a linked exercise that trains other groups than the library says, or others as secondary,
    shows them ("Library muscles: Chest, helped by Triceps, Shoulders") with a button that takes them over
    (`libraryMuscles` in `client/training/exercises/muscles.ts`). Your groups are known by the standard names, in any
    language (of two for the same muscle, Chest and Brust, the one it has already, else the first); those with a name of
    your own stay as they are (the line names only the library's), and the library's you don't have are left out. With no
    group for one of its primary muscles nothing is offered. The focus then is on the exercise's first group.
  - **Info** (`client/training/exercises/ExerciseInfo.tsx`): a centred sheet with a figure doing the exercise
    ([figure.md](figure.md)), how it is done, its main and
    other muscles, its equipment and its variations, all as the library has them, and "Counted: per side" where its
    number is for one side. It opens from the i of each exercise in Add from library and of the library's in Add an extra, from **How to do it** of a linked
    exercise on Exercises, and from a linked exercise's name on its Training card (the name, with an i behind it, as a
    button of its own would crowd the card on a small phone). It lies over the page: a set being typed stays. Exercises
    linked to none have no info.
  - **Variations** (`shared/training/library/families.ts`): families of library exercises, each from easy to hard (knee
    push-up, push-up, decline, archer, one-arm push-up; scapular pull-up, negative pull-up, pull-up, weighted pull-up;
    pike push-up, elevated, handstand push-up negative, handstand push-up, deep handstand push-up; 15 in all), an exercise in one at most and
    only where the order is not in dispute: how hard an incline push-up is depends on the height, so it is in none. Nor is one that trains something else (narrow push-ups, for the triceps) or
    has a risk of its own (Copenhagen planks, max hangs). The info shows the next one as **Easier** and **Harder**, with **Add** (one tap, as from the
    library). A tap on its name opens its info in place of this one, with Back; one that isn't yours has **Add to your
    exercises** there too. One you have already is shown instead: linked to it, of its name, or looking like it ("You have
    it as Dips", ", archived" with **Restore**), and the hint on Training calls it so too. The easier variation a set ends with (`exercises.easier`) is another thing: a text of yours,
    copied from the library when added, whose reps are logged; it is never the harder of two in a family.
  - **How-to texts** (`shared/training/library/how-to.en.ts`, `how-to.de.ts`): for each library exercise two or three
    short sentences, the set-up, the movement and the usual mistake, or how to begin safely (Nordic curls, max hangs);
    counted per side, a last one says so. A set of hangboard repeaters is logged as its whole hanging time (6 × 7 s: 42).
    Written for the app, from no site or dataset. Each language is a chunk of its own, loaded when an info is opened
    (`client/training/exercises/how-to.ts`) and cached by the service worker on install. When it can't be loaded (no connection before that, or a chunk gone after an update), the sheet says so,
    to check the connection or reload the app, with **Try again**, and shows the rest.
- **Equipment** (the kinds: `shared/training/starter/equipment.ts`): three lists of the same ids, each stored
  comma-separated, once each in the list's order, and sent as a list or null. Anything else is 400; left out of a change
  it stays as it is, so an app from before it wipes nothing.
  - **What an exercise needs** (`exercises.equipment`, sent as `equipment`): all of it. Null is not said, an empty list
    needs none, and the two differ everywhere. Adding an exercise from the library sets the library's; linking one sets
    it only while it is not said; a copy has the same. One linked before there was any (null) counts as needing what the
    library says (`neededBy`). On Exercises each card has a line "Equipment: Barbell, Bench" ("none", "not said") that
    opens to the kinds to tick, with "None needed" (tapped again: not said). With the last kind
    unticked one of your own is not said again, so a kind ticked by mistake leaves nothing behind; one linked to the
    library needs none then. "3 of yours don't say what equipment they
    need" lists those of your own together, each with its kinds, and keeps the list as it was opened until it is closed.
  - **Equipment you have** (Exercises → Equipment; the person's setting `equipment`, `GET/PUT /api/settings`): your
    usual kit. Null, until you untick something: everything. All ticked is stored as null, so a kind that comes with a
    later version is among it.
  - **What there is on a holiday** (`plans.equipment`, `equipment` of a holiday): null is your usual kit. Usual plans have
    none (`plans_equipment_check`).
- **Swaps** (`swapsFor` in `shared/training/swaps.ts`, a pure function): what can stand in for an exercise where some of
  its equipment is missing.
  - **Who can**: an exercise of yours, or one of the library you don't have (none of yours, archived ones too, is linked
    to it or called like it), that shares a **main** muscle with it, isn't archived, isn't on that day already and needs
    only what is there. Muscles are compared as standard groups, whatever the language of the name, and a group of your own
    as itself. An exercise linked before helping muscles were told apart (none of its groups helps) doesn't count
    those the library says only help; one without groups counts the library's.
  - **The best first**: one of yours that doesn't say what it needs comes last (it may not fit). Then the same family
    (the library's easier and harder variations of one exercise, from easy to hard, see Variations), the nearest first and the
    easier of two; the same movement pattern; more main muscles shared; yours before the library's; the library's common
    ones; for a step of a skill (see Skills) what is not further on; by name. So among equals the steps of its own skill
    beside or before it come first, the nearest level first, then the exercises off that way, and last the steps further on,
    in its skill or in one that builds on it, however far up: for the chest-to-wall handstand the wall walk, and only then
    the kick-up and the free handstand. An unlinked exercise called like a library one (by any of its names: the match that hides the
    library's) ranks as that one, and while it doesn't say what it needs it counts as needing what that one does:
    unlinked "Pike push-ups" are among the first three for a military press. Only here: Exercises still lists it as not
    said.
  - **Nothing risky first**: the library's demanding exercises (`demanding`: max hangs and repeaters, Nordic curls,
    handstand push-ups and their negatives, archer, one-arm and pseudo planche push-ups, those with the rings turned
    out, wall walks, handstands, planches, archer, one-arm, weighted, chest-to-bar and false-grip pull-ups,
    muscle-ups, lock-offs, front and back levers with the German hang before them, archer and one-arm rows, ring
    dips and supports, dips on a straight bar, pistol, shrimp, dragon and sissy squats, back bends, Copenhagen
    planks, straddle L-sits and V-sits, dragon flags, human flags, rollouts from standing) are only offered for one
    that is demanding itself; one of yours always is. Front levers, a skill held with straight arms (see Skills),
    are only offered for another front lever, not for a lock-off: that skill is one to choose. And of a family's
    equals the easiest is the first choice: sliding leg curls before Nordic curl negatives.
  - Example, a holiday with bands, a pull-up bar and a 20 mm edge (a hangboard): for a military press (barbell) Pike
    push-up, Band overhead press, Elevated pike push-up; for single-leg Romanian deadlifts (dumbbells) Band Romanian
    deadlift, Band leg curl, Nordic curl negatives, which come second when they are yours.
  - **For a day**: the arrows beside Skip on a card of Training (planned, not done yet) open a sheet
    (`client/training/SwapSheet.tsx`) with what the exercise needs, to tick what is there and untick what is missing, and what to do instead: six
    at first, then more. There is what you usually have, on a holiday what there is there; what is missing by
    that is unticked already, what stays ticked counts as there. One tap swaps, in one change (`PUT
    /api/days/:date/exercises/:exerciseId/instead/:insteadId`, `server/training/swaps.ts`): the planned one is skipped and
    the other put on the day in its place, on top; refused, nothing is swapped. Offline it is shown at once and sent
    later, as any change.
  - **What it takes over** (`askedInstead` in `shared/training/instead.ts`): the sets the planned one had still to do (of
    4 after 1: 3; of 5–6 after 2: 3–4), its reps when both count the same (10–12 reps are no 10–12 s; the sheet says so
    beside each that doesn't), and whether it was optional. Not its notes, written for the other exercise, nor its
    minutes in all: it counts its own per set. So its card shows "0 / 4 sets" and the next-step hint for the planned
    reps, from its own last time, and it is done as a planned one is; the week's "+N planned", the planned kcal and the check-in
    count it in the place of the planned one. A bouldering session is no number of sets: swapped for sets, or sets for
    it, the other takes over nothing (the sheet says so beside it) and counts as any extra does. Of an exercise planned
    twice that day it takes over the first entry, and both are skipped. The badge says "swapped in". Every answer about
    a day goes by this one rule (`asksOf` in `server/training/asks.ts`).
  - **Undo swap** on the skipped line takes it back with one tap, on any device (the skip knows what is done instead:
    `skipped_exercises.instead_id`), and the planned one is on top. Once the other has a set or a boulder, or was removed,
    the line says Undo skip: the planned one is to do again, and the other, if it is there, an extra like any. An
    exercise stands in for one a day, the last it was swapped for; one the plan has that day itself keeps its own
    sets. The × on it takes it off, and the planned one stays skipped; it asks
    first when the extra has sets logged ("Remove Pike push-up?", "Its 2 logged sets go with it."), or a session its
    boulders; a bouldering session without any goes at once. Undo swap (`DELETE` of the same path), and × on an extra
    shown without sets, never take what was logged on another device meanwhile: the server refuses them then (`DELETE
    /api/days/:date/extras/:exerciseId`). Nor does the swap itself, sent late or for one already on the day.
    The sheet closed, the focus is back on
    the arrows; after a swap it is on the new one's Log button (on a holiday on the next Swap), and what takes its own
    button away (Undo skip, Undo swap, ×, Undo set, Skip) hands it to the exercise's line or Log button. One of the library is added to
    yours first, which needs a connection; without one the sheet stays open and says so, and nothing is swapped.
  - Sets logged before the swap stay and count; the skipped line shows them ("2 sets"). The sheet says so. The rest timer
    goes on. The activity kcal count those sets too (From training in [Body & energy](body-and-energy.md)), a session cut
    short like that is none without progress (see Stall), and the day counts as planned in the weekly check-in (unless
    only optional ones were skipped, and the one swapped in isn't done).
  - **For a holiday** (`client/training/plan/HolidayEquipment.tsx`, on the holiday's card while it has not ended):
    "Equipment there: Pull-up bar, Bands" opens to the kinds to tick, from what you usually have until one is changed;
    "As usual" goes back to that. Under it the entries of its week that need something else ("Monday · Military press",
    "Missing: Barbell", "Instead: Pike push-up"), each with **Swap**: the same sheet, and the exercise picked takes the
    entry's place (`PUT /api/plan/:id`) with its sets, reps and notes. Its reps are cleared when one of the two counts
    reps and the other seconds (10–12 reps are no 10–12 s); the sheet says so beside each such exercise. Its minutes in
    all are always cleared: they were the old exercise's (165 min of bouldering are none of dead hangs), the new one counts
    its own per set; the sheet says so for an entry that has any. Each is confirmed by itself; there is no
    "swap all". The usual plan stays, and so does what the holiday keeps apart (by exercise: the new one isn't, until
    it is switched on). Exercises that don't say what they need are named below. A refused change says why and goes back.
- **Bands** (More → Exercises → Bands; `bands` table, `server/training/bands.ts`,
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
    offline before one was archived is not lost). The bands a set holds already may stay, also when you have fewer of
    them by now: a correction of its reps sends them again. Today asks an exercise with kg for no bands and one with bands for no
    kg, unless it logs both (see Kg and bands); what a set already holds stays (the API takes both in one set). The day,
    "last time", the record (`best`), the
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
  - **Assisted** (`exercises.assisted`, sent as `assisted`; More → Exercises → "Bands help: less is harder", shown for
    an exercise that logs bands): the bands help, as in assisted pull-ups, so less of them is harder and a set
    without any is the hardest. Off for every exercise until set (its bands resist); left out of `PUT /api/exercises/:id`
    it stays, anything but true or false is 400, and a copy has it. It counts only while `track` is `bands`
    (`bandOrderOf` in `shared/training/bands.ts`), and turning it changes no set: its records and chart are read anew.
    - Help is one number in kg (`helpOf`): the bands' (the middle of their range, then the upper end) and the amount of a
      negative kg, how help was noted before the bands: -20 kg is 20 kg of help, between Blue and Red + Blue. Only a set
      with no band and no negative kg was done without help. A positive kg (added weight) changes nothing in the order.
      Records, Today's "New best", the next step and History go by it alike.
    - A set says which bands helped, or that none did: "No band" is a chip of its own, and sets show it ("8 × Red, 5 ×
      no band"). A set logged by mistake without one would be the best there is, and last time's sets may be from before
      the bands helped, so "No band" is filled in only after a set done without help today, and the last band tapped off
      again is no "No band" either. While neither today's nor
      last time's set says which bands (or its band was archived since) no chip is pressed and Log and Timer wait for
      one: without a band it asks once a session (`suggestedBands` in `client/training/sets.ts`, `valuesOf` in
      `set-fields.ts`). Stored it is a set without bands, as anywhere: the API can't tell "no band" from "bands not
      noted", and the CSV's column is empty.
    - Next step (`nextLessHelp`): from last time's set with the least help, every set at the top → the strongest rung
      of the ladder that helps less ("less help, go down to Red (7–16 kg)"; a tie is no step, of equally strong ones the
      one of fewest bands), below the weakest "do it without a band"; done without help last time → a harder setting
      when the exercise has one, else "try a harder variation".
    - Records: the least help wins, no help beats every combination, then more reps ("Red → no band since 20 Nov",
      "−20 kg → Red"). A band the list doesn't know counts as the most help, so it never passes for none. A milestone
      counts as done without a band.
    - History charts each session's least help, upside down ("Least help from bands per session (kg, less is higher
      up)"): 0, a session with a set without a band, is at the top.
  - **Kg and bands** (`track` `weighted_bands`, "reps + kg + bands" and with seconds; a deadlift with a band over the
    bar): each set asks for both and shows both ("5, 5 × 60 kg + Red"; tiles "5 × 60" and the swatches; the hang timer
    "with 60 kg + Red"). The kg are what progresses: every set at the top → "go up to 62.5 kg with the same bands", a
    set below the bottom → "stay at 60 kg with the same bands"; the bands are filled in as last time and change only
    when you change them, no others are suggested. No kg last time → as without kg. "kg added to body weight" is
    offered as with kg alone, "Bands help" is not (`assisted` stays stored and counts for nothing here).
    - Records go by kg, then the stronger bands (strength, then upper ends), then reps ("+2.5 kg since 20 Nov", at the
      same kg "Red → Red + Blue"). So do those of an exercise with kg alone, reps alone or sets alone (`bandOrderOf`:
      "kg first" for all but `bands`), whose sets may hold kg and bands from before it changed.
    - History charts the heaviest set (or % of body weight), the best set's bands by name in the tooltip; the sessions
      show the reps and kg of the sets with the same bands together, then those bands as a chip. The CSV fills both
      columns.
- **Gyms** (More → Exercises → Gyms; `gyms` and `gym_colours` tables, `server/training/gyms.ts`,
  `client/training/exercises/GymsCard.tsx`): the gyms you boulder in, each with the colours it marks its boulders
  with, easiest first. A colour is the grade, and it means what that gym means by it: no other scale is stored or
  shown, and "harder" is a later place in the list of one gym, never compared between two. A gym has a name (trimmed,
  1–40 characters, unique among yours) and 1–20 colours; a colour has a name (1–40 characters, unique among the gym's
  colours in use: an archived one's is free again, and where both can show it reads "Blue (archived)") and
  how it looks (`swatch`: white, yellow, orange, red, pink, purple, blue, turquoise, green, brown, grey or black; two
  may look the same, "Blue" and "Dark blue"), shown as a band's swatch is. The form holds the whole gym: choosing how
  a colour looks names one still unnamed after it, a button moves one towards easier, rows left empty are none, and
  Save stays off until it is a gym (`isGym` in `shared/training/climbs.ts`, which the server checks too) and while it
  is being sent; two colours in use with one name, also by restoring one, are named as the reason. Nothing is
  made up: a gym starts without colours. Gyms and colours are never deleted but archived (and restored), so the
  boulders climbed keep their colour; an archived colour keeps its place in the order. `GET /api/gyms` (archived ones
  too, in the order they were added), `POST /api/gyms` (`archived` left out: no) and `PUT /api/gyms/:id` (the whole
  gym, `archived` of it and of each colour included) send and answer
  `{ id, name, archived, colours: [{ id, name, swatch, archived }] }`, the colours in their order; a new one is sent
  without `id`. A gym that is none is 400, a name another of your gyms has 400 "This name is already taken.", a gym
  that isn't yours or no gym's id 404, and a list that lacks one of the gym's colours, or has an id that is not one of
  them, 409 (it was changed elsewhere since): nothing written in each case. After a 409 the open form takes the gym in
  as it is now: new colours come in at their place, what the person changed stays, the rest follows, and Save works
  again. Gym writes need a connection (not queued offline).
  - **Boulders of a session**: an exercise whose "Per set, log" is "boulders per colour" (`track` `climbs`) asks Today
    for what was climbed, not for reps: a row per colour of the gym, with a counter each for Flash (topped at the
    first try), Sent (topped after more than one) and Tried (not topped), counting boulders, 0–99
    (`client/training/day/ClimbCounters.tsx`). A tap adds one, with "Take boulders off" pressed it takes one off. The session
    stays what it was, one set of its planned minutes (without: its activity's per set) with its own effort: the
    weekly sets, "x of y done" and the kcal don't change with the boulders. The first tap logs the session, "Log
    session" logs it without boulders; after that a small "Log another session" is for a second one that day. "Undo
    session" takes its boulders too, so with any noted it (and the × of an extra) asks first; taking the last boulder off leaves it logged
    (`withClimbs`, `climbsWithin` in `shared/training/climbs.ts`, used by the server and the offline writes). With one
    gym the card never asks which; with several a picker starts with the one climbed in that day, else the last
    session's, else the first. A done session reads "up to Blue, 9 topped" ("3 tried" without a top; its line wraps, so the hardest colour is never cut); with boulders
    of several gyms, a part for each: "Hall: up to Green, 5 topped · Cellar: 1 tried".
    Archived gyms and colours show only on a day with boulders of them. Without a gym the
    card offers to set one up: the Gyms tab with its form open and the focus in its name. Changing `track` changes nothing logged: sessions from before keep their sets and reps,
    and boulders noted stay (and show) when the exercise logs something else again.
    A tap sends the colour's row as the page knows it plus one. So Training loads its day and week again when it comes
    back to the front (nothing typed or waiting to be sent, and only from the server: the saved answer may be older than
    what is shown), and what Claude or another device noted meanwhile is counted on. The limit: a page that stayed in
    front all along doesn't know of it, and its next tap on the same colour replaces that row.
    `PUT /api/days/:date/exercises/:exerciseId/climbs/:colourId` sends a colour's whole row (`flashes`, `sends`,
    `tries`; sent twice it is the same, all 0 removes it), whatever the exercise's `track` and also for an archived
    colour (a row noted offline before a change is not lost); values that are none are 400, an exercise or a colour
    that isn't yours 404, nothing written. Stored in `climbs` (`server/training/climbs.ts`), a row per session and
    colour, removed with the session as set details are. `GET /api/days/:date` carries it as `climbs` of the entry
    (missing without any), and as `climbedBefore` what was climbed before that date (missing: nothing): the gym of the
    last session (`gymId`) and per gym the hardest colour topped (`hardest`: `gymId`, `colourId`). A flash is a top
    too, a try isn't. A harder colour than that, of the same gym, is a "New best" with the trophy (`newHardest`); the
    first session in a gym has nothing to beat yet.
  - **Boulders over time**: History shows, once anything was climbed, a pyramid (`client/training/ClimbHistory.tsx`,
    `pyramid`): per colour of one gym the boulders topped in the last 4 or 12 weeks (28 or 84 days, today included),
    the hardest on top, with how many of them were flashed; it starts with the gym of the last session, and asks for
    one only when there are boulders in several. A colour in use has its row at 0 too, an archived one only with
    boulders. The sessions of an exercise say what was climbed, as Training does, and its chart shows the boulders
    topped per session (those with boulders noted). Records & milestones list per gym the hardest flash and the hardest top ("Sent"; a
    flash counts), each with the date it was first done (`climbRecords`), by the order the colours have now. All are
    counted from `GET /api/climbs` (every row: `date`, `exerciseId`, `colourId`, `flashes`, `sends`, `tries`, oldest
    first); `GET /api/exercises/:id/sessions` carries `climbs` like the day.
- **Weekly volume** (top of More → Plan, `client/training/plan/plan-volume.ts`): the plan's sets per muscle group (required entries
  at the lower end of "5–6", optional ones apart) against 8–12, those of secondary groups counted as its switch says
  (see What a set counts for a secondary group). Groups below get up to 3 of your exercises that train them (those with
  the group as a primary one first, then those that push no group above 12, then ones not planned yet; one that only
  helps says "counts half" when it does), each addable to a day with the sets it takes to reach 8 (the missing ones by
  what one of its sets counts for the group, rounded up, at most 4: at 6.5 / 8 it is 2 sets, or 3 of one that counts
  half) and the reps it is planned with elsewhere. The number is above them ("Add 2 sets of one of these:"), or with each when
  they differ. Groups above list where their sets come from.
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
  another kind is 400, nothing written; so is an archived exercise ("This exercise is archived. Restore it first."),
  but for an entry that has it already. `PUT /api/plan/:id` of no entry of yours (another person's, a deleted one,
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
  `{ startsOn, endsOn, note, equipment }` (`note` left out: none; trimmed; `equipment`, what there is: left out your
  usual kit, or as it was) and answer `{ id, startsOn, endsOn, note, apart, equipment }`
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
    timer's start; and a stall is looked for among the sessions of the same kind (see Stall).
    A session kept apart goes on from the last one kept apart, of this holiday or an earlier one; every
    other session skips them. Dips at 20 kg on 20 Dec, on holiday at 0 kg on 23 Dec: Last time on 30 Dec (holiday) is
    23 Dec, on 23 Dec none, back home on 6 Jan 20 Dec, also once the holiday's dips entries are deleted, changed or
    archived away; pistols done as at home on 23 Dec are Last time on 6 Jan. Everything else counts them as any
    session: weekly sets, activity kcal, training days, History and records (but for whether a lift got weaker, in the
    weekly check-in's training). `GET /api/days/:date` sends `holiday`
    (`{ id, startsOn, endsOn, note, apart, equipment }` of the holiday the date lies in, or null) and with each entry `apart` (true
    for a session kept apart).
  - **On the Plan page** (More → Plan, `client/training/plan/PlanPage.tsx`, the holidays' cards `HolidayCards.tsx`): a
    **Holidays** card under the plans lists them, the latest first, as "23 Dec 2026 – 3 Jan 2027 · Lanzarote", the one
    on today marked Now. "New holiday" asks for the first and last day (from today, to 13 days later; the end follows
    the start until the end is changed itself, and stays while the start is cleared) and an optional note: "Starts as a
    copy of your plan of 23 Dec 2026". A tap shows a holiday: its week in the editor of a plan (entries, order, the
    weekly volume; an empty week has no starter plans, those are for an empty usual plan of today), under a card
    "Holiday 23 Dec 2026 – 3 Jan 2027" with its dates and note (each change sent as the whole holiday; a date typed is
    sent once it is left or with Enter, one picked at once; a refused one says why and goes back), the exercises it keeps apart ("Kept apart", by name, archived ones and ones no longer in
    its week too, each the label of its switch; "Keep apart" adds one of its week's not apart yet) and Delete while it
    has not ended ("Its days follow your usual plan again, and its kept-apart sessions count as usual again."). The
    plans card folds meanwhile to the plan of today, with "Show plan". The page opens on the holiday on today while one
    is on, else on the plan of today. Each entry of a holiday has the switch **Done differently here** (described by
    "Its sets aren't 'Last time' for your usual plan; the hint follows earlier holiday sessions."), which keeps its
    exercise apart (`PUT`) or no longer (`DELETE`); those entries are tagged "kept apart". A switch's change (here or
    in the list) shows at once on every entry of it and in the list, and goes back when refused or offline, saying
    why: to the last switch the server took. The switches of one exercise are sent one after another, so the last tap
    counts. While the page is open, one the server took stays as switched until the holidays are read from it again; the
    phone's saved copy (a slow connection) may be from before. A usual plan's entries have no switch, and an entry's own writes never send `apart`. An ended holiday keeps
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
  keep those days as they were. An ended plan or holiday that goes on again (the plan after it deleted or started later,
  the holiday's end moved) loses the exercises archived since, for good (moving the date back doesn't bring them back),
  and a holiday noted late that is still on starts without them. An archived exercise can be restored; only archived exercises can be deleted for good. More → Exercises lists
  both A–Z (case-insensitive), like the extras picker.
- More → Data: `/api/export.json` (your data, every table of it: training and nutrition, waist, supplements and their days, reminder
  settings and sent reminders, your settings as `app_settings`, `imported_items`; without `user_id`; not the `idempotency_keys`
  cache, the users or the instance's settings), `/api/export.csv` (one row per done set; its last column "bands"
  names the set's bands, "Red + Blue", empty for none) and `/api/export-diary.csv` (one row per diary entry).
- History: sets per muscle group for the last 8 weeks, training days, and per exercise the sessions with a chart
  (the boulders topped where any are noted; for an exercise with bands the strongest bands, or the least help, with their range, see Bands; else heaviest set if any kg was noted,
  else most reps, else sets).
- **Records & milestones** (History, `server/training/records.ts`, `client/training/RecordsCard.tsx`): an exercise's personal
  record is its best set from logged sets and milestones together — the harder setting first (exercises with one), then
  the stronger bands (their strength, then their upper ends; the weaker ones where they help; see Bands), then heavier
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
