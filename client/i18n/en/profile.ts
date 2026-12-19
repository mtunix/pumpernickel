// More → Profile & targets: the profile form (body/ProfilePage.tsx), the adaptive estimate
// (energy/AdaptiveTdeeCard.tsx, also in the weekly check-in), the meal names (diary/MealNamesCard.tsx) and the
// reminders (reminders/RemindersCard.tsx).

type Direction = 'cut' | 'gain'

export const profile = {
  body: {
    title: 'Body',
    description: 'For the basal metabolic rate (Mifflin-St Jeor). Weight comes from your weigh-ins.',
    sex: 'Sex',
    choose: 'Choose…',
    male: 'male',
    female: 'female',
    birthDate: 'Birth date',
    heightCm: 'Height (cm)',
    /** Imperial: the height in two fields, feet and inches. */
    height: 'Height',
    heightFt: 'Height (ft)',
    heightIn: 'Height (in)',
    pal: 'Activity level (PAL)',
    palHint: (deskJob: string) => `A day without training; desk job ≈ ${deskJob}`,
  },
  goal: {
    title: 'Goal',
    goal: 'Goal',
    cut: 'lose weight',
    maintain: 'maintain',
    gain: 'gain weight',
    goalWeight: (unit: string) => `Goal weight (${unit})`,
    goalWeightHint: 'Optional. Today shows when you get there.',
    paceIn: 'Pace in',
    paceRate: '% body weight / week',
    paceKcal: 'kcal / day',
    ratePct: '% body weight per week',
    deficit: 'Deficit (kcal/day)',
    surplus: 'Surplus (kcal/day)',
    activityShare: 'Activity kcal added (%)',
    activityShareHint: "Share of activity kcal added to the day's target",
  },
  /** What the pace means for the 7-day weight, under the pace field; weights and numbers come formatted. */
  pace: {
    noWeight: (unit: string) => `Add a weigh-in to see this in ${unit} and kcal.`,
    /** Pace in %: "= lose 0.41 kg a week, about 447 kcal a day below your base" */
    byRate: (direction: Direction, perWeek: string, kcalPerDay: string) =>
      `= ${direction === 'cut' ? 'lose' : 'gain'} ${perWeek} a week, about ${kcalPerDay} kcal a day ${direction === 'cut' ? 'below' : 'above'} your base`,
    /** Pace in kcal: "= lose 0.45 kg a week (0.56 % of 81.3 kg)" */
    byKcal: (direction: Direction, perWeek: string, percent: string, weight: string) =>
      `= ${direction === 'cut' ? 'lose' : 'gain'} ${perWeek} a week (${percent} % of ${weight})`,
    full: (first: string, perMonth: string, weight: string) => `${first}; ${perMonth} a month. Based on ${weight} (7-day average).`,
  },
  macros: {
    title: 'Macros',
    macrosAs: 'Macros as',
    perKg: (unit: string) => `g per ${unit} body weight (carbs fill the rest)`,
    ratio: '% of kcal',
    proteinPerKg: (unit: string) => `Protein (${unit})`,
    fatPerKg: (unit: string) => `Fat, at least (${unit})`,
    proteinPct: 'Protein (%)',
    carbsPct: 'Carbs (%)',
    fatPct: 'Fat (%)',
  },
  nutrients: {
    title: 'Nutrients',
    fibre: 'Fibre, at least (g)',
    salt: 'Salt, at most (g)',
    sugar: 'Sugar, at most (% kcal)',
    saturatedFat: 'Sat. fat, at most (% kcal)',
  },
  base: {
    title: 'Daily base',
    description: 'The kcal of a day without training, before the goal.',
    from: 'Base from',
    formula: 'BMR × PAL',
    adaptive: 'accepted estimate',
    acceptedTdee: 'Accepted TDEE (kcal)',
    acceptedTdeeHint: 'Your share of its usual activity comes off. Empty: BMR × PAL',
  },
  appliesFrom: 'Applies from',
  appliesFromHint: 'Days before keep the settings they had.',
  currentFrom: (date: string) => `Current settings apply from ${date}.`,
  savedFrom: (date: string) => `Saved. Applies from ${date}.`,
  chooseToSave: 'Choose your sex and goal to save.',

  /** The adaptive TDEE estimate (energy/AdaptiveTdeeCard.tsx). */
  adaptive: {
    title: 'Adaptive estimate',
    description:
      "Your real daily energy use (TDEE) from the last 28 days (until yesterday): the intake of the days marked complete and the trend of your 7-day weight. It already holds your usual activity, so your share of that comes off your base, while each day's activities are added on top. It never changes your target on its own.",
    accepted: (kcal: string) => `From today your base is ${kcal} kcal.`,
    backToFormula: 'From today your base is BMR × PAL again.',
    noEstimate: 'No estimate yet.',
    estimated: 'estimated TDEE',
    asBase: 'As your base:',
    /** After the suggested base: the share of the usual activity taken off. */
    activityOff: (percent: string, kcal: string) => `(− ${percent} % of Ø ${kcal} kcal activity)`,
    /** "Ø 2,310 kcal eaten, weight −0.42 kg / week · 20 of 28 days complete" */
    eaten: (kcal: string, perWeek: string, unit: string, complete: number, days: number) =>
      `Ø ${kcal} kcal eaten, weight ${perWeek} ${unit} / week · ${complete} of ${days} days complete`,
    baseNow: 'Your base now:',
    inUseAdaptive: 'accepted estimate',
    inUseFormula: 'BMR × PAL',
    formulaBase: (kcal: string) => `; formula ${kcal}`,
    useEstimate: 'Use this estimate',
    useFormula: 'Back to formula',
  },

  /** The names of the four meals (diary/MealNamesCard.tsx); the names themselves come from the server. */
  meals: {
    title: 'Meals',
    description: 'The four meals of a day. An empty name goes back to the default.',
    form: 'Meal names',
    name: (n: number) => `Name of meal ${n}`,
    save: 'Save meal names',
  },

  /** Push reminders via ntfy (reminders/RemindersCard.tsx). */
  reminders: {
    title: 'Reminders',
    description:
      'Push messages via ntfy (subscribe to the topic in the ntfy app): no weigh-in by a time, nothing logged by a time, and supplements not taken by their time of day (set per time under More → Supplements, for a meal also 30 minutes after you log it). At most one of each a day.',
    on: 'Reminders on',
    server: 'ntfy server',
    serverDefault: (url: string) => `Empty: ${url} (set on the server).`,
    topic: 'Topic',
    weighInBy: 'No weigh-in by',
    loggedBy: 'Nothing logged by',
    emptyTime: 'An empty time switches that reminder off. A day marked complete counts as logged.',
    save: 'Save reminders',
    test: 'Send test message',
    testSent: 'Test message sent. It should be on the phone now.',
  },
}
