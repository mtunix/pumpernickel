# First run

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
- A library of 185 exercises, written for the app (from no dataset): at least 8 with each muscle group as a main one,
  and for each movement pattern one that needs nothing, one for a pull-up bar and bands, one for dumbbells (and a bench)
  and one for a gym, where there can be one (`starter.test.ts` lists what is missing). Each has a permanent id
  (`back-squat`; never renamed, never used again: an exercise added from it keeps the id, `exercises.library_id`), other
  names it goes by, the muscle groups it is done for (`primary`) and those that help (`secondary`; adding it links both,
  each as what it is, see How it counts), all the equipment it needs (`equipment.ts`; none: an empty list), its movement
  pattern (squat, hinge, horizontal pull, …), what Today asks per set (the band exercises their bands; assisted pull-ups
  with bands that help; bouldering its boulders per colour of the gym), easier variations (push-up → knee push-ups,
  pull-up → negative pull-ups), % of body weight (dips, max hangs), whether its number is for one side (`perSide`: 10 pistols are 10 with each leg; the library says
  "per side") and the activity a set counts as: weights `02054` (3–4 min a set) and bands (2.5 min), bodyweight `02022`
  (2.5 min), holds and light work `02024` (2 min), bouldering `15537` (one set = a 90 min session, own effort). 46 of
  them are the common ones (`common`), which the setup offers to add at once, and 13 are marked `demanding` (see Swaps
  in How it counts).
- Five starter plans: **Full body** (Mon, Wed, Fri, gym), **Upper / lower** (Mon, Tue, Thu, Fri, gym),
  **Bodyweight at home** (Mon, Wed, Fri, a pull-up bar), **Climber** (bouldering Mon and Fri, fingers and push on Wed,
  legs, push and core on Sat) and **Build my own** (only the groups). Mostly 2–3 sets in a range of reps.

`POST /api/setup/starter` adds them in one transaction: `{ template, library }` the 12 groups, the template's exercises
(and the library's 46 common ones with `library: true`) and the template's days into the plan that applies today, but
only while that plan has no entries (else 409, and nothing is added); `{ exercises: [ids] }` those library exercises and
the groups they train (their names in the language of the request too, as an app still open on a version before the ids
sends them; anything else is 400); `{ groups: true }` the 12 groups. What you have already is left exactly as it is (its
groups and settings too) and the plan uses it, an archived one stays out of the plan, and asking twice changes nothing
the second time. A group is yours by its name. A library exercise is by its id first, so one you renamed, or added in
another language, is not added again; else by its name, which links nothing. A name that another library exercise of
yours has by now (Dumbbell bench press, renamed "Bench press") doesn't count: the Bench press is then added under the
first of its other names that is free, so a plan never has one exercise twice a day. With several of one id (a copy
keeps it) it is one not archived, of these the one with the library's name, else the oldest.

**The setup** (`/welcome`, `client/setup/WelcomePage.tsx`): `App` asks `GET /api/setup` once per start and, while it
says `needed`, opens `/welcome` in place of the page (full screen, no bottom bar). Only a fresh answer of the server
counts: offline, with the service worker's saved copy (`X-Served-From: cache`) or on any error the app opens as usual,
so there is no loop back to the setup without a connection (`client/setup/setup-check.ts`). One question per screen,
progress dots at the top, every step can be skipped and "Skip setup" ends it (and opens Today):

1. **Welcome**: the language & format first (English (UK), English (US), Deutsch; preselected from the browser, a tap
   switches at once and saves it, see Screens), what the app does, "Get started", and "I have OpenNutriTracker data"
   (the ONT import card of More → Data); without a server also "I have a backup" (see Without a server). Starter content
   of the later steps is added in that language.
2. **What is it for?** Training and Nutrition, both ticked; kept as `uses`. It decides the steps that follow and which
   button the last one puts first. Below them the units (Metric / Imperial, see Units), saved as the setting; the
   steps after it ask in them.
3. **About you** (nutrition): sex, birth date, height, today's weight, the activity level of a day without training as
   four plain choices (mostly sitting 1.4, on your feet 1.6, physical job 1.8, very physical 2.0) and the goal (lose,
   keep, gain) with the pace as presets (lose 0.25 / 0.5 / 0.75 %, gain 0.1 / 0.25 % of body weight a week; steady
   picked). Saved through `PUT /api/profile` (from today) and `PUT /api/weights/:date` (the first weigh-in), then it
   shows the day's kcal target from `/api/energy/:date`. A profile there already fills the step in, and only what is
   answered here changes: its macros, goal weight, a pace in kcal or an accepted base stay, the height as it is stored.
4. **Your training** (training): the starter plans with a preview of the picked one's week, and "Also add 46
   common exercises" (off by default). A plan that has entries already is refused with the reason.
5. **Food data** (nutrition; the instance's step: only with `instanceSteps`): the state from `/api/foods/status` in plain words and, while it runs, the food import
   the server started at its first start (its progress, as in More → Data; see Food data), else "Build now".
6. **All set**: marks the setup done on arrival; "Log your first set" (→ Training) and/or "Log your first meal" (→ Today).

Empty screens lead the way, with or without the setup: Training without any plan entries shows **No plan yet** with
"Pick a starter plan" (→ Plan) and "Build your own" (→ Exercises while there are none, else Plan); a day without
entries in a plan that has some is a **Rest day** with the next planned day ("Next: Wednesday, Romanian deadlift,
Overhead press +3"; on a holiday of the holiday's week, see Holidays). An empty plan of today shows **Start from a
template** (the five starter plans, the picked one
with its week) instead of seven empty days, and "Add exercises first" while there are none. Exercises has **Add from
library** (a centred sheet like "Add an extra": search (by the other names too, "military" finds the overhead press),
group filter, one tap adds and the sheet stays open; one that looks like one of yours says "You have it as Dips", with
**Link** and **Add anyway**, see How it counts; one you have already, added from here under whatever name or of the same
name in any case, shows as added; the i of each opens how it is done, see How it counts, Info) and, without groups,
"Add the 12 standard groups"; its long explanation is folded behind "How exercises work". The "Add an extra" picker offers the library while there are no exercises at all. Without
`foods.db` the food search says where food data comes from and that your own foods, barcodes (looked up online) and
quick add work meanwhile. A new profile has no sex and goal picked; Save waits for both (an existing profile keeps its
values).
