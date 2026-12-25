// More → Plan (training/plan/: PlanPage.tsx and its parts, plan-volume.ts).

/** The holidays' texts with the word for one: "holiday" (en-GB) or "vacation" (en-US, en/us.ts). */
export function holidayTexts(holiday: 'holiday' | 'vacation') {
  const Holiday = holiday === 'holiday' ? 'Holiday' : 'Vacation'
  return {
    /** The holidays: a few weeks away with a week of their own (each opens in the editor of a plan). */
    holidays: {
      label: `${Holiday}s`,
      description: 'A few weeks away with other kit: a week of their own on those days, while your usual plan stays as it is.',
      /** The badge of the one on today */
      now: 'Now',
      newHoliday: `New ${holiday}`,
      /** The sheet of a new one; date: its first day ("23 Dec 2026") */
      newText: (date: string) => `Starts as a copy of your plan of ${date}: change what is different. Your usual plan goes on after it by itself.`,
      from: 'From',
      to: 'To',
      newStartsOn: `New ${holiday} starts on`,
      newEndsOn: `New ${holiday} ends on`,
      newNote: `New ${holiday} note`,
      notePlaceholder: 'Note (optional), e.g. where to',
      add: `Add ${holiday}`,
    },
    /** The one shown: its header, dates and note, the exercises it keeps apart; on its entries "Done differently here". */
    holiday: {
      label: Holiday,
      /** range: "23 Dec 2026 – 3 Jan 2027" */
      title: (range: string) => `${Holiday} ${range}`,
      description: 'On these days this week applies instead of your usual plan, which goes on after it by itself.',
      ended: `An earlier ${holiday}: its week is kept as it was for the days it applied to.`,
      startsOn: `${Holiday} starts on`,
      endsOn: `${Holiday} ends on`,
      note: `${Holiday} note`,
      /** The exercises done differently here (an entry's apart), also those no longer in its week; one more of its week */
      keptApart: 'Kept apart',
      toKeepApart: 'Exercise to keep apart',
      keepApartPlaceholder: 'Keep apart…',
      keepApart: 'Keep apart',
      deleteHoliday: `Delete ${holiday}`,
      deleteTitle: `Delete this ${holiday}?`,
      deleteText: 'Its days follow your usual plan again, and its kept-apart sessions count as usual again. Logged sets stay.',
      /** An entry's switch: its exercise kept apart from the usual progression there (one per exercise) */
      apart: 'Done differently here',
      apartNote: `Its sets aren’t “Last time” for your usual plan; the hint follows earlier ${holiday} sessions.`,
      /** The tag of such an entry, by its name */
      apartTag: 'kept apart',
      /** What there is, and what of its week doesn't work with it (plan/HolidayEquipment.tsx) */
      equipment: {
        label: 'Equipment there',
        asUsual: 'Equipment there: what you usually have',
        /** list: "Pull-up bar, Bands" or "none" */
        there: (list: string) => `Equipment there: ${list}`,
        backToUsual: 'As usual',
        missing: (n: number) => (n === 1 ? '1 exercise doesn’t work there' : `${n} exercises don’t work there`),
        /** list: the equipment missing */
        lacks: (list: string) => `Missing: ${list}`,
        /** The best swap */
        instead: (name: string) => `Instead: ${name}`,
        swap: 'Swap',
        swapOn: (name: string, weekday: string) => `Swap ${name} on ${weekday}`,
        /** minutes: the entry's minutes in all, which the new one doesn't take over (null: none) */
        forEntry: (weekday: string, minutes: number | null) =>
          `On ${weekday} in this ${holiday}’s week. The new one takes over the sets, and the reps unless it says otherwise. ${minutes === null ? '' : `Its ${minutes} minutes in all go with it: the new one counts its own. `}Your usual plan doesn’t change.`,
        allFit: 'Everything in its week works with it.',
        /** names: the exercises that don't say what they need */
        unsaid: (names: string) => `Not said what they need: ${names}. Fill it in on Exercises.`,
      },
      /** Over it, the usual plan of today, folded (plans.showPlan shows it) */
      usualPlan: `Your usual plan of today. A ${holiday}'s days leave it as it is.`,
    },
  }
}

export const plan = {
  /** For "… hasn't been loaded on this phone yet". */
  notLoaded: 'The plan',
  /** A day's badge. */
  exercises: (n: number) => (n === 1 ? '1 exercise' : `${n} exercises`),
  restDay: 'Rest day',
  /** When a plan applies: as a title, and inside a sentence ("A copy of the plan since 7 Dec 2026"). */
  range: {
    since: (date: string) => `Since ${date}`,
    from: (date: string) => `From ${date}`, // not started yet
    sinceInSentence: (date: string) => `since ${date}`,
    fromInSentence: (date: string) => `from ${date}`,
  },
  /** An empty plan of today: start from a starter plan. */
  starter: {
    title: 'Start from a template',
    description: 'A week of exercises with sets and reps, to change as you like. Its exercises and muscle groups are added too.',
    buildOwn: 'Or build your own: the days need exercises first.',
    addExercisesFirst: 'Add exercises first',
  },
  /** The card of the plans: which one is shown, its start and note, a new plan. */
  plans: {
    label: 'Plans',
    current: 'Current',
    ended: 'Ended',
    upcoming: 'Upcoming',
    onlyOne: 'Your plan. Start a new one when it changes: the days before keep this one.',
    earlier: 'An earlier plan, kept as it was for the days it applied to.',
    later: 'Days before it keep the plan they had.',
    planToShow: 'Plan to show',
    starts: 'Starts',
    startsOn: 'Starts on',
    note: 'Plan note',
    notePlaceholder: 'Note (optional), e.g. why it changed',
    deletePlan: 'Delete plan',
    deleteTitle: 'Delete this plan?',
    deleteText: (date: string) => `Its entries go with it, and the plan before it applies again from ${date} on. Logged sets stay.`,
    /** While a holiday is shown: the way back to the usual plan of today, folded under it (holiday.usualPlan). */
    showPlan: 'Show plan',
  },
  newPlan: {
    button: 'New plan',
    title: 'New plan',
    /** range: "since 7 Dec 2026" (range.sinceInSentence). */
    text: (range: string) => `A copy of the plan ${range}, to change what is different. That plan ends the day before; the days before keep it.`,
    startsOn: 'New plan starts on',
    note: 'New plan note',
    notePlaceholder: 'Note (optional), e.g. why it changes',
    start: 'Start plan',
  },
  ...holidayTexts('holiday'),
  /** One exercise on a day. */
  entry: {
    moveUp: (name: string) => `Move ${name} up`,
    moveDown: (name: string) => `Move ${name} down`,
    remove: 'Remove',
    sets: 'Sets',
    reps: 'Reps',
    notes: 'Notes',
    optional: 'Optional',
    /** The minutes an entry takes in all, as activity (empty: sets × the exercise's minutes per set). */
    minutes: 'Minutes in all',
    /** Placeholder: what counts without minutes, "1 × 90 min". */
    minutesDefault: (sets: string, minutes: string) => `${sets} × ${minutes} min`,
  },
  addEntry: {
    label: 'Exercise to add',
    placeholder: 'Add exercise…',
  },
  /** Weekly volume: planned sets per muscle group against the zone ("8–12"). */
  volume: {
    title: 'Weekly volume',
    /** The switch: what a set counts for the groups that only help (Exercises), and its note */
    half: "Count a helping muscle's sets as half",
    halfNote: 'A set of dips is then 1 for the chest and 0.5 for the triceps, in Training and History too. Exercises says which muscles help.',
    /** After an exercise to add, when that is so for the group it is offered for */
    countsHalf: 'counts half',
    inZone: (n: number, total: number, zone: string) => `Planned sets per muscle group: ${n} of ${total} in the ${zone} zone.`,
    above: (max: number) => `Above ${max}`,
    /** Where a group's sets come from: "From Dips 16, Push-ups 8." */
    from: (list: string) => `From ${list}.`,
    allInZone: 'Every group is in the zone.',
    optional: (sets: string) => ` (+${sets} optional)`,
    noExercise: 'No exercise trains it yet (More → Exercises).',
    /** Before the exercises to add; addSome when they take different numbers of sets, each then says its own */
    addSets: (n: number) => `Add ${n} ${n === 1 ? 'set' : 'sets'} of one of these:`,
    addSome: 'Add one of these:',
    alreadyPlanned: 'already planned',
    newInPlan: 'new in the plan',
    alreadyAbove: (group: string) => `${group} already above`,
    dayFor: (name: string) => `Day for ${name}`,
    day: 'Day…',
    add: (name: string) => `Add ${name}`,
  },
}
