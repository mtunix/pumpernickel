// More → Plan (training/plan/: PlanPage.tsx and its parts, plan-volume.ts).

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
    inZone: (n: number, total: number, zone: string) => `Planned sets per muscle group: ${n} of ${total} in the ${zone} zone.`,
    above: (max: number) => `Above ${max}`,
    /** Where a group's sets come from: "From Dips 16, Push-ups 8." */
    from: (list: string) => `From ${list}.`,
    allInZone: 'Every group is in the zone.',
    optional: (n: number) => ` (+${n} optional)`,
    noExercise: 'No exercise trains it yet (More → Exercises).',
    addSets: (n: number) => `Add ${n} ${n === 1 ? 'set' : 'sets'}, e.g.:`,
    alreadyPlanned: 'already planned',
    newInPlan: 'new in the plan',
    alreadyAbove: (group: string) => `${group} already above`,
    dayFor: (name: string) => `Day for ${name}`,
    day: 'Day…',
    add: (name: string) => `Add ${name}`,
  },
}
