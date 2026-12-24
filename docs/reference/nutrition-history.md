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
- API: `GET /api/nutrition-history?from&to` (days, weeks, phases; at most a year; 12 weeks take ~40 ms on a laptop),
  `GET /api/check-in/:date` (the week before the week of :date), `GET /api/adaptive-tdee/:date`,
  `POST /api/adaptive-tdee/:date/accept`, `POST /api/adaptive-tdee/:date/formula`.
