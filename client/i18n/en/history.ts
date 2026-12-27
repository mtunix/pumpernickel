// History (history/HistoryPage.tsx, common/LineChart.tsx, energy/NutritionHistory.tsx, energy/NutritionCharts.tsx,
// body/WeightHistory.tsx, body/WaistHistory.tsx) and the texts made from the history APIs (energy/history-types.ts,
// also used by the check-in and the adaptive TDEE card).

export const history = {
  // The training part (history/TrainingWeeks.tsx, history/ExerciseProgress.tsx)
  training: {
    title: 'Training',
    notLoaded: 'The training history',
  },
  groupWeeks: {
    title: 'Muscle groups per week',
    description: (min: number, max: number) => `Done sets per week. ${min}–${max} is the zone.`,
    table: 'Sets per muscle group and week',
    group: 'Muscle group',
    /** A cell: "Chest, week of 2 Nov: 9 sets", "6.5 sets" (+ the zone for screen readers). */
    cell: (group: string, week: string, sets: string) => `${group}, week of ${week}: ${sets === '1' ? '1 set' : `${sets} sets`}`,
    inZone: ', in zone',
    above: (max: number) => `, above ${max}`,
    /** The legend: "8–12 zone". */
    zone: (min: number, max: number) => `${min}–${max} zone`,
  },
  trainingDays: {
    title: 'Training days',
    count: (days: number, weeks: number) => `${days === 1 ? '1 training day' : `${days} training days`} in ${weeks} weeks`,
    /** Goes right after count. */
    effortNote: ". The number is the day's highest effort (RPE).",
    table: 'Training days',
    weekday: 'Weekday',
    upcoming: 'upcoming',
    rest: 'rest',
    /** A training day's square: "5 sets, RPE 8". */
    sets: (sets: number, rpe: number | null) => `${sets === 1 ? '1 set' : `${sets} sets`}${rpe ? `, RPE ${rpe}` : ''}`,
  },
  progress: {
    title: 'Exercise progress',
    exercise: 'Exercise',
    choose: 'Choose an exercise…',
    archived: (name: string) => `${name} (archived)`,
    noSets: 'No sets logged yet.',
    /** The switch between the weight and % of body weight. */
    chartIn: 'Chart in',
    percentOfBody: '% body weight',
    // Chart titles
    heaviestPercent: (unit: string) => `Heaviest set, body + ${unit} as % of body weight`,
    heaviest: (unit: string) => `Heaviest set per session (${unit})`,
    /** Exercises with bands: the strongest bands of each session, their middle as the line and their range shaded. */
    strongestBands: (unit: string) => `Strongest bands per session (${unit})`,
    /** Assisted exercises, where the bands help: the chart is upside down, no band (0) at the top. */
    leastHelp: (unit: string) => `Least help from bands per session (${unit}, less is higher up)`,
    bandsRange: 'Range of the bands',
    mostTimedReps: 'Most reps within a held set',
    longestHold: 'Longest hold (s)',
    mostReps: 'Most reps in a set',
    setsPerSession: 'Sets per session',
    toppedPerSession: 'Boulders topped per session',
    /** Units after the chart's numbers: "12 reps". */
    unitReps: 'reps',
    unitSets: 'sets',
    unitBoulders: 'boulders',
    unitSeconds: 's',
    sessions: 'Sessions',
    sets: 'Sets',
    details: 'Details',
  },
  // training/ClimbHistory.tsx
  climbs: {
    title: 'Bouldering pyramid',
    description: 'Boulders topped per colour, the hardest on top.',
    gym: 'Gym',
    period: 'Period',
    weeks: (n: number) => `${n} weeks`,
    table: (gym: string) => `Boulders topped per colour, ${gym}`,
    colour: 'Colour',
    topped: 'Topped',
    /** Beside a colour's bar: "9 (8 flashed)", "3" */
    step: (topped: number, flashes: number) => (flashes ? `${topped} (${flashes} flashed)` : `${topped}`),
  },
  // common/LineChart.tsx
  chart: {
    /** A marker on the chart: "55 cm from 8 Dec". */
    markerFrom: (label: string, date: string) => `${label} from ${date}`,
    /** A shaded range at a date: "Range of the bands: 18–39 kg, 2 Nov". */
    rangeOn: (label: string, range: string, date: string) => `${label}: ${range}, ${date}`,
  },

  // Nutrition (energy/NutritionHistory.tsx, energy/NutritionCharts.tsx)
  nutrition: {
    title: 'Nutrition',
    weeks: (n: number) => `${n} weeks`,
    notLoaded: 'The nutrition history',
  },
  days: {
    summary: 'Days as a table',
    table: 'Days',
    target: 'Target',
    logged: 'Logged',
    targetHit: ', target hit',
    // The day's state
    nothingLogged: 'nothing logged',
    complete: 'complete',
    notMarkedComplete: 'not marked complete',
  },
  weekAverages: {
    title: 'Weekly averages',
    description: 'Per logged day, against the targets of those days.',
    previousWeek: 'Previous week',
    nextWeek: 'Next week',
    summary: (logged: number, days: number, complete: number, proteinHit: number) =>
      `${logged} of ${days} days logged · ${complete} complete · protein target hit on ${proteinHit}`,
    table: (range: string) => `Averages ${range}`,
    nutrient: 'Nutrient',
    perDay: 'Ø per day',
    target: 'Target',
    nothingLogged: 'Nothing logged in this week.',
  },
  tdee: {
    title: 'Adaptive TDEE',
    description: 'Estimated each week from the 28 days before (complete days and the 7-day weight), next to BMR × PAL.',
    /** After the description; reason from estimateReason. */
    noEstimate: (reason: string) => ` No estimate yet. ${reason}`,
    summary: 'Weeks as a table',
    table: 'Adaptive TDEE per week',
    week: 'Week',
    estimate: 'Estimate',
    formula: 'Formula',
  },
  phases: {
    title: 'Diet phases',
    description: 'A new phase starts when the goal in Profile & targets changes.',
    since: (date: string) => `since ${date}`,
    weeks: (n: number) => `${n} wk`,
  },
  checkIn: 'Weekly check-in',
  kcalChart: {
    title: 'kcal per day',
    label: 'kcal eaten per day against the target',
    eaten: 'Eaten',
    notMarkedComplete: 'Not marked complete',
    target: 'Target',
    nothingLogged: 'Nothing logged',
    /** An axis tick in thousands: "2.5k". */
    thousands: (n: string) => `${n}k`,
    /** The tooltip: "1,850 kcal of 2,010". */
    ofTarget: (kcal: string) => ` of ${kcal}`,
    protein: (grams: string) => `${grams} g protein`,
  },
  tdeeChart: {
    label: 'Adaptive estimate and formula base per week',
    estimateLegend: 'Estimate (28 days)',
    formulaLegend: 'Formula (BMR × PAL)',
    noEstimate: 'No estimate',
    estimate: (kcal: string) => `Estimate ${kcal} kcal`,
    formula: (kcal: string) => `Formula ${kcal} kcal`,
    window: (date: string) => `28 days to ${date}`,
  },

  // body/WeightHistory.tsx
  weight: {
    title: 'Weight',
    // The description, put together: intro, then the parts that apply, then the end.
    description: (days: number) => `Last ${days} days. The line is the 7-day average the targets use`,
    descriptionWater: ', the dashed one that average without the estimated creatine water (what the trend uses)',
    descriptionGoal: ', the horizontal dashed line your goal weight',
    descriptionEnd: '.',
    empty: 'No weigh-ins yet. Weigh in on Today.',
    chart: (unit: string) => `Weight (${unit})`,
    weighIn: 'Weigh-in',
    average: '7-day average',
    goal: (weight: string) => `Goal ${weight}`,
    withoutWater: 'Without creatine water',
    table: 'Weigh-ins',
    averageShort: '7-day avg.',
    deleteWeighIn: (date: string) => `Delete weigh-in of ${date}`,
  },
  // body/WaistHistory.tsx
  waist: {
    title: 'Waist',
    description: (days: number) =>
      `Last ${days} days. Enter it on Today, below the weigh-in; with the neck it gives body fat by the US Navy method (an estimate: the bars show its typical error, but for one person it is mostly a steady offset, so the trend is useful).`,
    chart: (unit: string) => `Waist (${unit})`,
    bodyFat: 'Body fat, Navy method (%)',
    typicalError: 'typical error of the method',
  },

  // energy/history-types.ts: why there is no adaptive estimate yet, and a diet phase's name
  estimateReason: {
    tooFewDays: (min: number, have: number) => `Needs ${min} days of logging, have ${have}.`,
    tooFewCompleteDays: (need: number, days: number, have: number) => `Needs ${need} of the ${days} days marked complete, have ${have}.`,
    tooFewWeights: (min: number, have: number) => `Needs ${min} days with a 7-day weight average, have ${have}.`,
  },
  /** "Cut −0.5 % / week", "Gain +300 kcal / day", "Maintain". */
  phase: {
    cut: 'Cut',
    maintain: 'Maintain',
    gain: 'Gain',
    perWeek: (pct: string) => `${pct} % / week`,
    perDay: (kcal: string) => `${kcal} kcal / day`,
  },
}
