// More → Profile & targets: the profile form (body/ProfilePage.tsx) and the adaptive estimate
// (energy/AdaptiveTdeeCard.tsx, also in the weekly check-in).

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
    paceRate: '% per week',
    paceKcal: 'kcal per day',
    ratePct: '% body weight per week',
    deficit: 'Deficit (kcal/day)',
    surplus: 'Surplus (kcal/day)',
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
    title: 'Nutrient limits',
    fibre: 'Fibre, at least (g)',
    salt: 'Salt, at most (g)',
    sugar: 'Sugar, at most (% kcal)',
    saturatedFat: 'Sat. fat, at most (% kcal)',
  },
  base: {
    title: 'Daily base',
    description: 'The kcal of a day without training, before the goal, and how much of your activities comes on top.',
    from: 'Base from',
    formula: 'BMR × PAL',
    adaptive: 'accepted estimate',
    acceptedTdee: 'Accepted TDEE (kcal)',
    acceptedTdeeHint: 'Your share of its usual activity comes off. Empty: BMR × PAL',
    activityShare: 'Activity kcal added (%)',
    activityShareHint: "Share of activity kcal added to the day's target",
  },
  appliesFrom: 'Applies from',
  appliesFromHint: 'Days before keep the settings they had.',
  currentFrom: (date: string) => `Current settings apply from ${date}.`,
  /** A version saved for a later date: the settings shown count until then. */
  laterFrom: (date: string) => `Other settings apply from ${date}.`,
  savedFrom: (date: string) => `Saved. Applies from ${date}.`,
  chooseToSave: 'Choose your sex and goal to save.',
  unsaved: 'Unsaved changes',
  discard: 'Discard',

  /** The adaptive TDEE estimate (energy/AdaptiveTdeeCard.tsx). */
  adaptive: {
    title: 'Adaptive estimate',
    description: 'Your real daily energy use (TDEE), worked out from what you ate and how your weight moved in the last 28 days.',
    howTitle: 'How it is worked out',
    how: "It takes the intake of the days marked complete, until yesterday, and the trend of your 7-day weight. It already holds your usual activity, so your share of that comes off your base, while each day's activities are added on top. It never changes your target on its own.",
    /** Next to its buttons, below the form with its own Save. */
    atOnce: 'Applies at once, from today.',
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
}
