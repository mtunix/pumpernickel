# Skills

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
    What a holiday keeps apart is left out, sets and days: it is no part of the usual progression (see Holidays in [Plans and holidays](plans.md)).
  - **Reaching a target** (`sessions.ts`), from the sessions the stall goes by (a date's sets with something noted): a
    session reaches it when enough of its sets without help are at least the amount.
    - Enough sets: as many as planned (the lower end of "2–3") or as noted that day, whichever is more, but at least 2
      and never more than the target's. Tuck, 3 × 15 s: 15, 15 reaches it with 2 sets planned and not with 3; 15, 15, 12
      doesn't with 2 planned either; 15, 15, 15, 9 does. For 1 × 5 s one set is enough, for 1 × 1 one rep.
    - With help is a set with a negative kg, or with bands where they help (Assisted, see Bands in [Exercises and equipment](exercises.md)), also from when the
      exercise still logged bands. It counts as noted, but never reaches the target.
    - Where the library's exercise is itself done with helping bands (the band-assisted pull-up), they are the exercise and
      no help: 8, 8, 8 with a band reaches that step, whichever band it was. The same bands under a pull-up stay help.
    - A session **cut short** (see Stall in [How it counts](how-it-counts.md)) is passed over unless it reached the target. A set without its reps or seconds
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
       above), without help, or a milestone of that half. Harder is one later in its family (see Variations in [Exercises and equipment](exercises.md)), a later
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
