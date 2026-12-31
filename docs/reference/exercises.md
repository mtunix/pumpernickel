# Exercises and equipment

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
    ones; for a step of a skill (see [Skills](skills.md)) what is not further on; by name. So among equals the steps of its own skill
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
    that is demanding itself; one of yours always is. Front levers, a skill held with straight arms (see [Skills](skills.md)),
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
    short like that is none without progress (see Stall in [How it counts](how-it-counts.md)), and the day counts as planned in the weekly check-in (unless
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
    like no kg. Records rank sets by it (see Records & milestones in [How it counts](how-it-counts.md)), from the bands as they are now, archived ones too:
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
