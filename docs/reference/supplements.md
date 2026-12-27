# Supplements & creatine

- **Supplements** (`supplements`: name, usual dose, unit — g, mg, µg, IU, ml, capsule, tablet, drop, scoop —, `water_kg`,
  archived; `supplement_intake`: one row per supplement and date with the amount). Today has a card right below the numbers: one tap logs the
  usual dose for the shown date (again takes it back), the pencil another amount ("Not taken" clears it); ticks go through
  the offline queue. More → Supplements: add (presets Creatine 5 g, Vitamin D3, Omega-3, Magnesium, Zinc, Calcium), edit, the last
  8 weeks as dots, **Log a period** (every day from–to with an amount, or clear those days: for what was taken before the
  app knew; a loading phase is a period of its own), archive (a supplement ever taken is archived instead of deleted; its
  days stay and still count for the water) and delete for good from Archived. Protein powder belongs in the diary (kcal).
- **Doses in steps** (`supplements.step`, "Per tap"; NULL = the whole dose): one tap on Today adds a step (e.g. 1 of 2
  capsules) up to the dose, the minus takes one back, the pencil sets any amount. A day is **complete** at the dose
  (or above), **partial** below it (one rule, `shared/supplements.ts`, for Today, the dots, the 28 days, the check-in
  and the reminders; an amount within 1e-9 of the dose is the dose): a ring fills on Today ("1 of 2 capsules · tap for
  the next", header "2 of 3 complete · 1 partial"), half dots in the 8-week grid, "full on 24, partly on 3 of the last
  28 days" (`full28`). Each tap sends the day's new total (PUT), so a queued tap sent twice can't count twice.
  Complete ones shrink to chips under the rest ("✓ Creatine 3 g", the creatine stores named below them); a chip opens
  its row (minus, pencil) to correct a wrong tick, a tap on the row folds it back. With every supplement complete the
  card folds to "✓ All 3 taken" (the chevron opens it).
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
  reminder; More → Supplements → Reminders, which lists the times in use): with Reminders on (More → Settings →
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
  (as the day began until today's dose is complete), or how they run down after stopping; Supplements charts the stores.
- **Where the water counts** (`server/body/weight.ts`): the 7-day average stays the scale's, and so do the kcal targets, BMR,
  macros and activity kcal (1 kg is ~10 kcal of BMR; the body does carry it). Each window also gets the mean water of its
  weigh-in dates (`weight.water`: `kg`, `withoutKg`, `changeKg` = the week's change without water; null until a water-holding
  supplement was logged). Without the water: the **trend** (so the goal forecast's trend date), the **adaptive TDEE**'s
  weight slope (filling up is no surplus, stopping no deficit: 1 kg over 3 weeks would otherwise move the TDEE ~300 kcal),
  and the dashed line on the History weight chart (`withoutWater` in `/api/weights`). The goal forecast's dates start from
  the weight once the water has settled (`goalWeight.waterToComeKg`: still to come while taking it — taken in the last
  3 days —, to go after stopping), but from the weight on the scale where that alone would settle past the goal; "kg to go" and "reached" stay on the scale. Today's weight card shows
  "Incl. ≈ 0.9 kg creatine water · without it 79.3 kg, −0.4 kg per week", the check-in the week's change without water.
- It is an estimate: people hold 0.5–2 kg. If the scale jumped when you started, set that jump as `water_kg`.
- API: `GET/POST /api/supplements` (`?archived=1`, `?date=` for `days28`/`full28` among the `due28` days due, null as
  needed, and `lastTaken`; a supplement has `slot`, `schedule`, `weekdays`), `PUT/DELETE /api/supplements/:id`,
  `GET /api/supplements/day/:date` (`items` with `amount` and `due`, in the order of the day's times; `slots`, as
  `/api/supplements/slots` gives them; `creatine` states), `PUT/DELETE /api/supplements/:id/intake/:date`
  (`{ amount? }`, default the dose), `POST /api/supplements/:id/period` (`{ from, to, amount | null }`, ≤ 400 days),
  `GET /api/supplements/:id/intake?from&to` (days, `notDue`: the dates it wasn't due on, and for creatine the stores and
  water per day).
