# Nutrition history & weekly check-in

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
  - **Training** (`trainingReview` in `server/training/review.ts`, `client/training/WeekReview.tsx`), sent as `training`:
    `{ days: { done, planned }, groups, bests, stalled, weaker }`, or null, and no row, without sets or a plan that week:
    - "4 of 5 days": `done` the days with sets, `planned` those with a planned exercise by the plan in force on each day
      (a holiday's, a new plan's), counted as Training counts "x of y done": a skipped one is left out, an optional one
      counts once it is done. A day on which sets were done counts as planned too when all it had planned was skipped,
      if any of that was required: optional ones never make a day planned by being skipped. One swapped in counts in the place of the planned one: its day is planned, done or not, and with an optional one once it is done. A session moved to a free day counts as a day done, so more can be done than planned ("5
      days, 4 planned"); without any planned "3 days". A week before the first plan started has no plan here until it has sets.
    - "Below 8 sets: Calves 0, Hamstrings 4 and 2 more": the 3 muscle groups furthest behind, below the weekly zone
      (`weeklyZone`), from `groups`, the week's sets as `/api/weeks/:date` counts them from its Monday on (`setsPlanned`:
      left undone). Not in a week without sets.
    - "New bests: Dips 10 × 22.5 kg" (`bests`): the exercises whose personal record went up that week, with the record (the
      first 3, "… and 2 more"), milestones too; the first set ever of an exercise is none, as on Training.
    - "No progress: Military press, 4 sessions" (`stalled`): the exercises done that week that were in a stall at its end
      (see Stall in [How it counts](how-it-counts.md)), the 3 longest, "… and 2 more"; done both as usual and kept apart,
      the longer of the two. Only those Training has a next step for (`hintRange` in `shared/training/rules.ts`): planned
      on a day of that week with a range of reps, not "hold" or "~10 min"; one swapped in only with the reps it took over
      (none when the sets of the planned one were done). While the goal was to lose weight and no lift
      got weaker (`weaker`), it reads "Held while losing weight: …", holding being the aim then.
    - Weaker: an exercise's best set of the week is below that of the four weeks before, as records rank them, but not when
      it is 5 % lighter or more, as a lighter week on purpose is (with kg added to body weight, 5 % of both), nor when it was only done in sessions
      cut short, skipped after some sets as a swap does; sessions
      kept apart on a holiday are held against each other only, and sets from before the exercise logged what it does now
      are left out, as for a stall.
    - An exercise that logs only its sets, or boulders, has no new best and no stall, and gets no weaker (`isRanked`, same file).
- API: `GET /api/nutrition-history?from&to` (days, weeks, phases; at most a year; 12 weeks take ~40 ms on a laptop),
  `GET /api/check-in/:date` (the week before the week of :date), `GET /api/adaptive-tdee/:date`,
  `POST /api/adaptive-tdee/:date/accept`, `POST /api/adaptive-tdee/:date/formula`.
