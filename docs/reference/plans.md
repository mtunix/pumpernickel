# Plans and holidays

- **Weekly volume** (top of More → Plan, `client/training/plan/plan-volume.ts`): the plan's sets per muscle group (required entries
  at the lower end of "5–6", optional ones apart) against 8–12, those of secondary groups counted as its switch says
  (see What a set counts for a secondary group in [How it counts](how-it-counts.md)). Groups below get up to 3 of your exercises that train them (those with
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
    timer's start; and a stall is looked for among the sessions of the same kind (see Stall in [How it counts](how-it-counts.md)).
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
