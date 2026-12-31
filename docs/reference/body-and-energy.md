# Body & energy

- **Profile & targets** (More): sex, birth date, height, PAL, goal, macros, nutrient limits, daily base (with the
  share of activity kcal added). It is one form in one card with one **Save**, whose bar ends the card: the date it
  applies from, what is saved ("Current settings apply from 1 Nov.") or "Unsaved changes", and Save, which waits for a
  change (another date is one too). While something isn't saved the bar stays in view above the tab bar (above the
  keyboard while that is open), with **Discard**, which puts the saved values back. What is typed, and its date, is kept
  while the app is open and the person the same: the page left by the tab bar shows it again, still unsaved, over what is
  saved by then. Only what was typed after Save is unsaved once the save is answered, also when the page was left
  meanwhile. The adaptive estimate, which applies
  at once, is a card of its own below. Saving stores a
  version that applies from the chosen date (default today); a day is always computed with the version in force on it
  (or the first one for days before it), so changing the goal never rewrites the past. The form shows the version in
  force on the date it applies from, with what is typed over it: another date shows the settings of then, so a save
  never carries along another version's. A version that starts after today and isn't the one shown is named under the
  date ("Other settings apply from 1 Jan."). A birth date after the date the settings apply from is refused. Until a profile exists, Today
  asks for it instead of showing numbers. Defaults: PAL 1.4, lose 0.5 % body weight per week, protein 2.0 g/kg,
  fat 0.8 g/kg, 50 % of activity kcal added, fibre ≥ 30 g, salt ≤ 6 g, sugar and saturated fat ≤ 10 % of kcal each.
  Under the pace the profile page shows what it means for today's 7-day average weight (`paceHint` in
  `client/body/profile-form.ts`, with `paceKgPerWeek` and `dailyDeficit` of `shared/energy.ts`, as the day target): "0.5 %" → kg a week, kcal a day below/above the base and kg
  a month; "500 kcal" → kg and % a week. Without a weigh-in it asks for one.
- **Weight**: one weigh-in per date (again replaces it, can be deleted). The current weight on a date is the mean of
  the weigh-ins of that date and the 6 days before; under 3 weigh-ins it is marked "few data points"; with none in
  that week the last known 7-day average is used and its date shown. "Per week" compares with the 7-day average 7 days
  earlier (kg and %). History charts the weigh-ins as dots and the 7-day average as a line (last 90 days).
- **Goal weight** (optional, in the profile; it changes no target): Today shows it under the weight with the kg to go
  and two arrival dates, also in the weekly check-in (as of Sunday) and as a dashed line on the weight chart.
  - Trend: the least-squares slope of the daily 7-day averages (without creatine water) over the last 28 days (needs 14
    of them), straight on. With creatine the dates start from the weight once its water has settled;
    where that alone would settle past the goal, from the weight on the scale.
  - Plan: the pace in the profile. A rate in % shrinks with the weight like the day target does, so it compounds
    (weeks = ln(goal ÷ current) ÷ ln(1 − rate)); a fixed kcal deficit loses the same kg each week.
  - No date when the pace leads away from the goal or would take over 5 years; "reached" once a cut is at or below
    the goal (a gain at or above it). `server/energy/goal.ts`, part of the day energy, sent as `goalWeight` in `/api/energy/:date` and `/api/check-in/:date`.
- **Weight card folds** once the date has a weigh-in and no waist is due: one line
  "80.2 kg ✓ weighed in 80.5 kg · waist 81 cm" (tap or the chevron opens it; a new date starts folded again). A waist
  that could not be read counts as measured (the usual day).
- **How often the waist is asked for** is a choice: every week (default), every 2 or 4 weeks, or off. It is the
  `waist_every` key of the person's settings (`GET/PUT /api/settings`, `{ waistEvery: 7 | 14 | 28 | null }`, in days,
  `shared/waist.ts`), on More → Settings, and on or off in the setup's About you; kept on the device like the units. The
  waist is **due** when none was measured in that many days up to the date. Off, Today neither shows nor asks for a
  waist and the weight card folds on the weigh-in alone; what was measured stays in History and the export.
- **Waist and neck**: one measurement per date (`waist`: `cm` 30–250, optional `neck_cm`
  20–80), entered on Today under the weigh-in: due, its fields are there like the weight's; else "Change waist" or "Measure
  waist" opens them; the line shows the last waist and its date,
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
    The arithmetic is one pure function, `dayEnergy` in `shared/day-energy.ts` (sums of unrounded kcal, each number
    rounded once), which the phone asks too for the changes waiting on it (see [Offline](offline.md)); the current
    weight and the goal forecast, which need the whole weight log, are the server's.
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
  minutes = Σ sets × minutes per set, and kcal with the current weight, computed live. An exercise
  without done sets counts nothing; one skipped after some, as a swap halfway does (see Swaps in
  [Exercises and equipment](exercises.md)), counts those. One swapped in is planned the sets that one had still to do, in its
  own minutes per set. The minutes can be overridden for a date (kept when sets change) and reset.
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
