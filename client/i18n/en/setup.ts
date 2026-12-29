// The first-run setup (setup/WelcomePage.tsx and its steps/, StarterPlans.tsx, LibrarySheet.tsx), and food-data/food-data-text.ts.

export const setup = {
  /** The first question of the welcome step. */
  language: {
    label: 'Language & format',
    hint: 'Can be changed any time under More → Settings.',
  },
  /** The header's step dots. */
  stepOf: (step: number, steps: number) => `Step ${step} of ${steps}`,
  skipSetup: 'Skip setup',
  skipStep: 'Skip this step',
  welcome: {
    title: 'Welcome',
    description:
      'Plan your training and log it set by set, and track what you eat against a kcal target that follows your weight. A few questions to set it up; everything can be changed later under More.',
    getStarted: 'Get started',
    ont: 'I have OpenNutriTracker data',
  },
  uses: {
    title: 'What is it for?',
    description: 'Pick one or both. The other stays there, just without setting it up now.',
    training: 'Training',
    trainingHint: 'A weekly plan, sets ticked off, volume per muscle group',
    nutrition: 'Nutrition',
    nutritionHint: 'Meals, kcal and macros against a target, weight trend',
  },
  /** The "About you" step: the profile and the first weigh-in. */
  you: {
    title: 'About you',
    description: "For your daily kcal target (Mifflin-St Jeor). Today's weight becomes your first weigh-in.",
    sex: 'Sex',
    female: 'Female',
    male: 'Male',
    birthDate: 'Birth date',
    heightFt: 'Height (ft)',
    /** The inches field's visible label (next to "Height (ft)") and its full name. */
    inches: '(in)',
    heightIn: 'Height (in)',
    heightCm: 'Height (cm)',
    weightToday: (unit: string) => `Weight today (${unit})`,
    waist: 'Measure my waist too',
    waistHint: 'Once a week, on Today below your weight. More → Settings changes how often.',
    activity: 'Activity on a day without training',
    activityQuestion: 'On a day without training you are…',
    /** The activity level of a day without training (PAL 1.4, 1.6, 1.8, 2.0), in plain words. */
    levels: {
      sitting: { label: 'Mostly sitting', hint: 'Desk job, little walking' },
      onFeet: { label: 'On your feet a fair bit', hint: 'Teaching, shop work, lots of walking' },
      physical: { label: 'Physical job', hint: 'Care, trades, warehouse' },
      veryPhysical: { label: 'Very physical', hint: 'Construction, farm work' },
    },
    goal: 'Goal',
    cut: 'Lose',
    maintain: 'Keep',
    gain: 'Gain',
    pace: 'Pace',
    paces: { gently: 'Gently', steady: 'Steady', faster: 'Faster' },
    paceHint: '% of body weight a week',
  },
  /** After "About you" is saved. */
  target: {
    title: 'Your target',
    saved: 'Saved. Today shows your kcal target.',
    /** Under the big "2,150 kcal". */
    perDay: 'a day, before training and other activity (those add to it on the day).',
    changeLater: 'Change anything under More → Profile & targets.',
  },
  training: {
    title: 'Your training',
    description: 'Start from a plan and change it as you like: sets and reps are ranges, the exercises are ordinary ones.',
    addedTitle: 'Your plan',
    added: (name: string, exercises: number, entries: number, groups: number) =>
      `${name}: ${exercises} exercises and ${entries} plan entries added${groups > 0 ? `, with ${groups} muscle groups` : ''}. Change it under More → Plan; add exercises under More → Exercises.`,
    /** Under it, with nutrition: "2,113" and "2,041" kcal. */
    targetToday: (target: string, without: string) => `Today is a training day: your target is ${target} kcal today, ${without} kcal without the training.`,
    targetOnTrainingDays: (without: string) => `On a training day your target is higher than ${without} kcal: the training is added.`,
  },
  food: {
    title: 'Food data',
    description: 'What the food search finds besides your own foods.',
    offline: 'The state of the food data needs a connection.',
    running: 'You can go on: the import keeps running on the server, and the search finds the new foods once it is done.',
    /** size: "1.5" (GB). */
    notRunning: (size: string) => `The import downloads about ${size} GB and then refreshes monthly. The food country is under More → Data → Food database.`,
  },
  /** The food data in plain words (food-data/food-data-text.ts), also in the food search. */
  foodData: {
    missing:
      'No food data yet: generic foods and products come with the food import (about 10 minutes, More → Data → Food database). Until then your own foods, barcodes (looked up online) and quick add work.',
    /** foods: "12,345"; imported: a date ("16 Dec 2026") or none. */
    there: (foods: string, imported?: string) => `The food data is there: ${foods} foods and products${imported ? `, imported ${imported}` : ''}.`,
  },
  done: {
    title: 'All set',
    description: 'Everything you set up is under More, ready to change.',
    firstSet: 'Log your first set',
    firstMeal: 'Log your first meal',
  },
  /** The starter plans to pick from (StarterPlans.tsx), also on an empty Plan. */
  starter: {
    label: 'Starter plan',
    noDays: 'No days yet',
    days: (n: number) => `${n} days a week`,
    /** Under the picked plan's days: "Needs pull-up bar, dip bars". */
    needs: (equipment: string) => `Needs ${equipment}`,
    library: (n: number) => `Also add ${n} common exercises`,
    libraryHint: 'To pick from later. These and many more are always one tap away under Exercises → Add from library.',
    /** The second step: the days the picked plan goes on (StarterWeek.tsx). */
    yourDays: 'Next: your days',
    daysHint: 'Which days suit you? The week below follows, and you can change every day later.',
    trainingDays: 'Training days',
    workouts: (n: number) => `${n} workouts, in this order on the days you pick`,
    pickDays: (n: number, picked: number) => `Pick ${n} days, ${picked} picked`,
    climbingDays: 'Climbing days',
    climbingHint: 'On a training day, climbing comes last.',
    pickClimbing: 'Pick at least one day',
    sessionLength: 'Minutes a session',
    minutes: (n: number) => `${n} min`,
    addGroups: 'Add the muscle groups',
    use: 'Use this plan',
    /** The list of the picked plan's days. */
    week: (name: string) => `${name} week`,
  },
  /** Add from library (LibrarySheet.tsx), on Exercises and Training. */
  library: {
    title: 'Add from library',
    description: 'Common exercises with their muscle groups and how their sets are logged. One tap adds one; change it under Exercises like any other.',
    find: 'Find an exercise',
    group: 'Muscle group',
    all: 'All',
    /** After an exercise's muscle groups: its reps or seconds are for one leg or arm. */
    perSide: 'per side',
    added: (name: string) => `${name}, added`,
    add: (name: string) => `Add ${name}`,
    none: 'No exercise in the library matches.',
    /** One of yours looks like this library exercise. */
    yours: (name: string, archived: boolean) => `You have it as ${name}${archived ? ', archived' : ''}`,
    link: 'Link',
    linkName: (yours: string, name: string) => `Link ${yours} to ${name}`,
    addAnyway: 'Add anyway',
    addAnywayName: (name: string) => `Add ${name} anyway`,
  },
}
