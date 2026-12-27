// The Today screen's cards: the day and its numbers (today/TodayOverview.tsx), weight (body/WeightCard.tsx), activities
// (activities/ActivitiesCard.tsx), waist (body/WaistEntry.tsx) and the weekly check-in (energy/CheckInCard.tsx).
// Numbers come in formatted.

import type { ReactNode } from 'react'

export const today = {
  /** NotLoaded's "… hasn't been loaded on this phone yet". */
  thisDay: 'This day',
  profile: {
    title: 'Set up your profile',
    text: 'Your kcal target needs your sex, age, height and goal. Enter them once; you can change them any time.',
    button: 'Set up profile',
  },
  enterWeight: 'Enter your weight below to see your kcal target.',
  /** The folded weight card's line after the weight: "waist 81 cm, 21 Nov". */
  waistSummary: (waist: string, day?: string) => `waist ${waist}${day ? `, ${day}` : ''}`,
  todaysTraining: "Today's training",
  training: 'Training',

  /** The card with kcal left, the macros and the week. */
  numbers: {
    left: (today: boolean) => `kcal left${today ? ' today' : ''}`,
    over: (today: boolean) => `kcal over${today ? ' today' : ''}`,
    target: 'Target',
    eaten: 'Eaten',
    activities: 'Activities',
    /** The week of the day shown; current: today is in it. */
    week: (current: boolean): string => (current ? 'This week' : 'That week'),
    weekLeft: (kcal: string, current: boolean) => `${kcal} kcal left ${current ? 'this' : 'that'} week`,
    weekOver: (kcal: string, current: boolean) => `${kcal} kcal over ${current ? 'this' : 'that'} week`,
    weekOf: (eaten: string, target: string) => `${eaten} of ${target}`,
    overLimit: (names: string) => `Over the limit: ${names}`,
    /** In "Over the limit: sugar, sat. fat, salt". */
    exceeded: { sugar: 'sugar', saturatedFat: 'sat. fat', salt: 'salt' },
    showDetails: 'Show details',
    hideDetails: 'Hide details',
    ratio: (protein: string, carbs: string, fat: string) => `${protein} % protein · ${carbs} % carbs · ${fat} % fat`,
    nutrients: 'Nutrients',
    /** The base's line: "BMR 1,650 × 1.4 = 2,310 (TDEE … − … usual activity) − 500 deficit". */
    adaptiveBase: 'Adaptive base',
    bmr: (kcal: string, pal: string) => `BMR ${kcal} × ${pal}`,
    usualActivity: (tdee: string, kcal: string) => ` (TDEE ${tdee} − ${kcal} usual activity)`,
    deficit: (kcal: string) => ` − ${kcal} deficit`,
    surplus: (kcal: string) => ` + ${kcal} surplus`,
    activityShare: (percent: string, kcal: string) => `Activities: ${percent} % of ${kcal} kcal counted`,
    /** Today's sessions of the plan not logged yet, counted in the target until they are. */
    planned: 'Planned',
    plannedShare: (percent: string, kcal: string) => `Planned, until logged: ${percent} % of ~${kcal} kcal counted`,
  },

  weight: {
    title: 'Weight',
    fold: 'Fold weight',
    show: 'Show weight',
    /** Folded: "✓ weighed in 80.2 kg". */
    weighedIn: (weight: string) => `✓ weighed in ${weight}`,
    average: (until?: string) => (until ? `7-day average until ${until}` : '7-day average'),
    fewDataPoints: 'few data points',
    perWeek: (change: string, percent: string) => `${change} (${percent} %) per week`,
    goalWeight: 'Goal weight',
    noWeighIns: 'No weigh-ins yet.',
    field: (unit: string) => `Weigh-in (${unit})`,
    weighIn: 'Weigh in',
    update: 'Update',
    delete: 'Delete weigh-in',
    /** Creatine water in the 7-day average: "Incl. ≈ 0.9 kg creatine water · without it 79.3 kg, −0.4 kg per week". */
    water: 'Creatine water',
    waterIncluded: (kg: string) => `Incl. ≈ ${kg} creatine water · without it `,
    waterPerWeek: (change: string) => `, ${change} per week`,
    /** The goal weight's lines (also in the check-in). */
    goalReached: (goal: string) => `Goal ${goal} reached.`,
    switchToMaintain: 'Switch the goal to maintain in your profile when you want to stay there.',
    goalToGo: (goal: string, toGo: string) => `Goal ${goal}: ${toGo} to go.`,
    trendAndPlan: (trend: string, plan: string) => `Trend: ${trend}. Plan: ${plan}.`,
    trendNeeds: 'needs 14 days of weigh-ins',
    arrival: (perWeek: string, day: string) => `${perWeek} → around ${day}`,
    maintain: 'maintain',
    notHeadingThere: (perWeek: string) => `${perWeek}, not heading there`,
    waterToCome: (kg: string) => `The dates allow for ${kg} creatine water still to come.`,
    waterToGo: (kg: string) => `The dates allow for ${kg} creatine water still to go.`,
  },

  activities: {
    title: 'Activities',
    source: 'MET values from the 2024 Adult Compendium of Physical Activities.',
    none: 'No activities.',
    fromTraining: 'From training',
    /** Today's plan, not logged yet: an estimate the target counts until the sets (or the minutes) are logged. */
    planned: 'Planned today',
    plannedHint: 'Counted in the target until you log it.',
    added: 'Added activities',
    delete: (activity: string) => `Delete ${activity}`,
    add: 'Add activity',
    /** A training activity whose minutes were changed: " · from sets: 12 min". */
    fromSets: (minutes: string) => ` · from sets: ${minutes} min`,
    minutesOf: (activity: string) => `Minutes of ${activity}`,
    resetMinutes: (activity: string) => `Reset minutes of ${activity}`,
    min: 'min',
    minutes: 'Minutes',
    search: 'Search activities',
    /** The Compendium's descriptions are English only. */
    searchPlaceholder: 'Search activities (English)',
    found: 'Activities found',
    nothingFound: 'Nothing found.',
  },

  waist: {
    title: 'Waist',
    notMeasured: 'Waist: not measured yet',
    change: 'Change waist',
    measure: 'Measure waist',
    neck: (length: string) => `Neck ${length}`,
    bodyFat: 'Body fat ≈',
    navyMethod: '(Navy method)',
    addNeck: 'Add your neck to estimate body fat (Navy method).',
    waistField: (unit: string) => `Waist (${unit})`,
    neckField: (unit: string) => `Neck (${unit})`,
    delete: 'Delete measurement',
    howTo:
      'About once a week, in the morning. Waist: at the navel, relaxed, after breathing out. Neck: just below the larynx, tape sloping slightly down to the front',
    /** Goes right after howTo, before its full stop. */
    keepNeck: (length: string, day: string) => `; leave it empty to keep ${length} from ${day}`,
  },

  checkIn: {
    title: 'Weekly check-in',
    lastWeek: (range: string) => `Last week, ${range}`,
    close: 'Close check-in',
    weight: 'Weight',
    in7Days: 'in 7 days',
    withoutWater: (change: string, now: string) => `${change} without creatine water (≈ ${now} now)`,
    notEnoughWeighIns: 'Not enough weigh-ins to compare.',
    planned: (pace: string) => `Planned: ${pace}`,
    keepIt: 'keep it',
    intake: 'Intake',
    average: (kcal: string) => `Ø ${kcal} kcal`,
    ofTarget: (kcal: string) => ` of Ø ${kcal} target`,
    nothingLogged: 'Nothing logged.',
    /** "Target hit on 5 of 6 logged days", the first number bold. */
    proteinHit: (hit: ReactNode, logged: number): ReactNode[] => ['Target hit on ', hit, ` of ${logged} logged days`],
    logging: 'Logging',
    loggedDays: (logged: number, days: number, complete: number) => `${logged} of ${days} days logged, ${complete} marked complete`,
    supplements: 'Supplements',
    supplementsLastWeek: 'Supplements last week',
    partial: (n: number) => ` + ${n} partial`,
    /** A supplement taken as needed: on how many days. */
    days: (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`,
    /** Last week's training (training/WeekReview.tsx) */
    training: {
      title: 'Training',
      lastWeek: 'Training last week',
      /** "4 of 5 days"; "3 days" without any planned, "5 days, 4 planned" with more than planned. */
      days: (done: number, planned: number) =>
        planned >= Math.max(done, 1)
          ? `${done} of ${planned} ${planned === 1 ? 'day' : 'days'}`
          : `${done} ${done === 1 ? 'day' : 'days'}${planned ? `, ${planned} planned` : ''}`,
      /** The first few by name, more: how many others there are. */
      andMore: (items: string, more: number) => (more ? `${items} and ${more} more` : items),
      /** groups: "Calves 0, Hamstrings 4" */
      below: (min: number, groups: string) => `Below ${min} sets: ${groups}`,
      newBests: (bests: string) => `New bests: ${bests}`,
      /** An exercise in a stall, in the next two */
      stalled: (name: string, sessions: number) => `${name}, ${sessions} sessions`,
      noProgress: (exercises: string) => `No progress: ${exercises}`,
      held: (exercises: string) => `Held while losing weight: ${exercises}`,
    },
    differs: 'Your adaptive estimate differs from your base by more than 100 kcal.',
    adaptive: 'Adaptive estimate:',
    closeToBase: (kcal: string) => `${kcal} kcal as your base, close to the one in use.`,
  },
}
