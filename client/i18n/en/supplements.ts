// More → Supplements (supplements/SupplementsPage.tsx and its parts next to it), the card on Today
// (supplements/SupplementsCard.tsx), amounts and creatine's stores (supplements/supplement-types.ts).

/** Units counted in pieces: stored as these English keys, shown with a plural. */
const counted = ['capsule', 'tablet', 'drop', 'scoop']

export const supplements = {
  /**
   * A unit as shown with an amount: the stored key ('g', 'IU', 'capsule', …), counted ones with their plural
   * ("2 capsules"). Without an amount (a field's unit, the unit list) it is called with 1.
   */
  unit: (unit: string, amount: number) => (counted.includes(unit) && amount !== 1 ? `${unit}s` : unit),

  /** creatineText: "Stores ≈ 78 % full · ≈ 0.8 kg water · full in ~6 days at 5 g a day". */
  creatine: {
    water: (weight: string) => `≈ ${weight} water`,
    full: (water: string, max: string) => `Stores full · ${water} (of up to ${max})`,
    /** "in ~6 days". */
    inDays: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
    fullIn: (days: string, dose: string) => `full in ~${days} at ${dose} a day`,
    notFullAtDose: 'not full at this dose',
    filling: (pct: string, water: string, when: string) => `Stores ≈ ${pct} % full · ${water} · ${when}`,
    atBaseline: 'Stores back to baseline · no water held',
    backIn: (days: string) => `back to baseline in ~${days}`,
    notTaken: (pct: string, water: string) => `Not taken lately: stores ≈ ${pct} % · ${water}`,
  },

  /** How often, as picked in the form. */
  schedules: { daily: 'Every day', optional: 'As needed', training: 'Training days', weekdays: 'On weekdays' },
  /** How often, after a dose ("300 mg · as needed"); chosen weekdays are their short names. */
  scheduleShort: { optional: 'as needed', training: 'training days' },

  /** The card on Today. */
  card: {
    title: 'Supplements',
    allTaken: (n: number) => `All ${n} taken`,
    progress: (complete: number, total: number) => `${complete} of ${total} complete`,
    partial: (n: number) => `${n} partial`,
    fold: 'Fold supplements',
    show: 'Show supplements',
    manage: 'Manage supplements',
    empty: 'Tick off what you take each day. Creatine also corrects your weight trend for the water it holds.',
    addSupplements: 'Add supplements',
    taken: 'Taken',
    /** After the name on a row's button: "Creatine: taken". */
    status: { complete: 'taken', partial: 'partly taken', none: 'not taken' },
    takeBackStep: (name: string) => `Take back one step of ${name}`,
    takeBack: (name: string) => `Take back ${name}`,
    otherAmount: (name: string) => `Other amount of ${name}`,
    stores: (name: string) => `${name} stores`,
    /** A row's amount line: "1 of 2 capsules · tap for the next". */
    partly: (taken: string, dose: string) => `${taken} of ${dose} · tap for the next`,
    more: (amount: string, dose: string) => `${amount} (usually ${dose})`,
    stepped: (dose: string, step: string) => `${dose}, ${step} per tap`,
    amountOf: (name: string, unit: string) => `Amount of ${name} (${unit})`,
    notTaken: 'Not taken',
    takeAll: 'Take all',
    takeAllAt: (time: string) => `Take all at ${time}`,
    /** After a meal's time: when the meal was first logged today. */
    logged: (time: string) => `logged ${time}`,
  },

  /** Timing hints (supplements/supplement-hints.ts), above the list and under When in the form. */
  hints: {
    title: 'Timing hints',
    apart: (a: string, b: string) => `${a} and ${b} compete for absorption: take them at different times.`,
    withMeal: (name: string) => `${name} is taken up better with a meal that has some fat.`,
  },

  /** More → Supplements → Reminders: per time of day. */
  reminders: {
    title: 'Reminders',
    description: "A push when a time's supplements aren't taken by then; for a meal also 30 minutes after you log it.",
    remindAt: (time: string) => `Remind at ${time}`,
    /** profilePage: "Profile & targets" (app.morePages.profile). */
    off: (profilePage: string) => `Reminders are off: switch them on under ${profilePage} → Reminders.`,
  },

  /** More → Supplements. */
  page: {
    noArchived: 'No archived supplements.',
    empty: 'No supplements yet. Add the ones you take below.',
    holdsWater: 'holds water',
    reminder: (time: string) => `reminder ${time}`,
    takenOn: (days: number) => `taken on ${days} of the last 28 days`,
    fullAndPartly: (full: number, partly: number) => `full on ${full}, partly on ${partly} of the last 28 days`,
    /** As needed: the days taken. */
    takenOnDays: (days: number) => `taken on ${days} ${days === 1 ? 'day' : 'days'} of the last 28`,
    /** Training days or chosen weekdays: among the days due. */
    takenOnDue: (days: number, due: number, training: boolean) => `taken on ${days} of ${due} ${training ? 'training' : 'due'} days in the last 28 days`,
    fullAndPartlyDue: (full: number, partly: number, due: number, training: boolean) =>
      `full on ${full}, partly on ${partly} of ${due} ${training ? 'training' : 'due'} days in the last 28 days`,
    last: (day: string) => `last ${day}`,
    restore: 'Restore',
    deleteForGood: 'Delete for good',
    withDays: (n: number) => `(with ${n} days)`,
    archivedNote: (creatine: boolean) => `Archived supplements leave Today; their days stay${creatine ? ' (and still count for the creatine water)' : ''}.`,
  },

  form: {
    usualDose: 'Usual dose',
    unit: 'Unit',
    perTap: 'Per tap',
    wholeDose: 'Whole dose',
    when: 'When',
    howOften: 'How often',
    weekdays: 'Weekdays',
    hint: 'Per tap: take a dose in steps (2 capsules, 1 per tap); the day is complete at the dose, partial below.',
    holdsWater: 'Holds water (creatine)',
    holdsWaterHint: 'Takes the water out of the weight trend, adaptive TDEE and goal forecast.',
    water: (unit: string) => `Water with full stores (${unit})`,
    waterHint: (typical: string, low: string, high: string) =>
      `Typically about ${typical} (${low}–${high}). If your scale jumped when you started, use that jump. Counted in g.`,
  },

  add: {
    title: 'Add supplement',
    description: 'Pick one to start from, or type your own. Protein powder belongs in the diary (it has kcal).',
    /** The presets' names (a suggestion; saved, the name is the user's). */
    presets: { creatine: 'Creatine', vitaminD3: 'Vitamin D3', omega3: 'Omega-3', magnesium: 'Magnesium', zinc: 'Zinc', calcium: 'Calcium' },
  },

  history: {
    label: (name: string) => `${name} history`,
    last8Weeks: 'Last 8 weeks',
    /** The dots' column heads, Monday to Sunday. */
    weekdayLetters: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    complete: 'complete',
    partial: 'partial',
    missed: 'missed',
    chart: 'Creatine stores (% full)',
    stores: 'Stores',
    waterHeld: (perFull: string, now: string) => `Water held ≈ ${perFull} × stores: now ≈ ${now}.`,
    /** A dot's title: "16 Dec: 5 g" or "16 Dec: not taken". */
    day: (day: string, amount: string) => `${day}: ${amount}`,
    notTaken: 'not taken',
    notDue: 'not due',
  },

  /** Filling in or clearing past days. */
  period: {
    open: 'Log a period (e.g. before you used the app)',
    title: 'Log a period',
    from: 'From',
    to: 'To',
    perDay: (unit: string) => `Per day (${unit})`,
    loadingPhase: 'A loading phase (e.g. 20 g a day for 5–7 days) is a period of its own with its amount.',
    takenEveryDay: 'Taken every day',
    clear: 'Clear these days',
  },

  /** "How creatine is counted" at the bottom of the page. */
  note: {
    title: 'How creatine is counted',
    water: (weight: string) =>
      `Creatine fills the muscles' creatine stores, and full stores hold extra water: about ${weight} for most people. The scale shows it, but it is neither fat nor muscle.`,
    model:
      'The app estimates the stores from the days ticked: a day with g grams fills 1 − e^(−g/28) of what is missing (20 g a day fill them in 5 days, 5 g a day in 17 days, 3 g a day in 4 weeks), a day without lets them fall back by e^(−1/12) (back to baseline about 5 weeks after the last dose). The water on a morning is the water with full stores × the stores at the end of the day before.',
    weight:
      'The 7-day average and the kcal targets stay on the scale weight. The weight trend, the goal forecast and the adaptive TDEE use the weight without that water, so filling up looks like no surplus and stopping like no deficit. History shows that weight as a dashed line.',
  },
}
