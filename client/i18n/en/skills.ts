// More → Skills (training/skills/): the skills to follow, and one with the steps on the way to it. Exercises go by their
// names in the library, and so does a skill (its goal's) unless it has a name here.

/** What the sheet says of a holiday the move starts in, whose own week stays: "holiday" (en-GB) or "vacation" (en-US, en/us.ts). */
export const afterHolidayText = (holiday: 'holiday' | 'vacation') => ({
  /** Before the tap. date: "Monday 14 December" */
  afterYourHoliday: (date: string) => `After your ${holiday}, from ${date}.`,
  afterHoliday: (name: string, until: string) => `Your ${holiday} keeps its own week until ${until}. After that, ${name} is in your plan.`,
})

export const skills = {
  /** For NotLoaded: "… hasn't been loaded on this phone yet" */
  notLoaded: 'This page',
  /** By the skill's id (shared/training/skills/skills.ts), where its goal's name isn't the best one. */
  names: { 'wall-handstand': 'Wall handstand' } as Record<string, string>,
  /** What it is, by its id. */
  about: {
    'nordic-curl': 'Kneel with your feet held down, lower your straight body to the floor and pull it back up with your hamstrings.',
    'pull-up': 'Hang with straight arms and pull yourself up until your chin is over the bar.',
    'front-lever': 'Hold your whole body level under the bar, arms straight.',
    'handstand-push-up': 'In a handstand against the wall, lower your head to the floor and press back up.',
    'wall-handstand': 'Stand on your hands, chest to the wall.',
  } as Record<string, string>,
  /** The list, while none is followed. */
  intro: 'A skill is a goal with the steps on the way to it. Follow one, and Training tells you when the next step is due.',
  followed: 'You follow',
  /** For screen readers, beside a skill in the list below. */
  youFollow: 'You follow it',
  /** The rest of the list, by what a skill trains; so the training apps name them. */
  groups: { legs: 'Legs', push: 'Push', pull: 'Pull', core: 'Core' },
  /** Two steps to choose from count as one: "Step 2 of 4". */
  stepOf: (level: number, levels: number) => `Step\u00a0${level}\u00a0of\u00a0${levels}`,
  steps: (levels: number) => `${levels} steps`,
  goalReached: 'Goal reached',
  follow: {
    text: 'Follow it, and Training tells you when the next step is due.',
    follow: 'Follow',
    following: 'Following',
    unfollow: 'Unfollow',
  },
  /** Asked before a skill held with straight arms is followed. */
  caution: {
    title: 'Go easy on your elbows and shoulders',
    text: 'Holds with straight arms are hard on them. Train them 2 or 3 times a week at most, stop when something hurts, and go back a step rather than push through.',
    /** Under its steps, always there. */
    short: 'With straight arms: 2 or 3 times a week at most, and stop when an elbow or shoulder hurts.',
  },
  way: 'The way there',
  /** What comes before the first step. */
  needs: {
    title: 'Usually comes first',
    /** In its place while the goal of another skill is among it and open: "Pistol squat first", "Pull-up and Dip first" */
    first: (skills: string[]) => `${skills.join(' and ')} first`,
    startAnyway: 'You can start anyway.',
    /** What a tap on one of these opens (for screen readers). */
    skill: (name: string) => `Skill “${name}”`,
    met: 'Done',
    open: 'Open',
    /** In a step: "First, usually: Chest-to-wall handstand 3 × 30 s (open)" */
    ofStep: (needs: string) => `First, usually: ${needs}`,
    one: (name: string, target: string, met: boolean) => `${name} ${target} (${met ? 'done' : 'open'})`,
  },
  /** The skills that need this one's goal: under the way, and once the goal is reached above it as the next ones. */
  buildsOnThis: 'Builds on this',
  goalReachedNext: 'Goal reached. Next:',
  /** Over steps of which one is enough. */
  oneIsEnough: 'One of these is enough',
  states: { reached: 'Reached', training: 'In training', passed: 'Behind you', open: 'Open' },
  startHere: 'Start here',
  youAreHere: 'You are here',
  target: 'Target',
  /** After a target: the seconds each rep takes on the way down, as in "3 × 3, 5 s down each" */
  lowering: (seconds: number) => `, ${seconds}\u00a0s down each`,
  twice: 'in two sessions in a row',
  once: 'in one session',
  best: (date: string) => `Best session, ${date}`,
  /** A set of the best session: "9 of 12 s" (for screen readers) */
  ofTarget: (amount: number, target: string) => `${amount} of ${target}`,
  nothingYet: 'No session yet.',
  /** The person's exercise logs no amount the target could be held against. */
  notTracked: (name: string, seconds: boolean) =>
    `Your “${name}” doesn’t log ${seconds ? 'seconds' : 'reps'} per set, so nothing here can tell when you have reached the target: you decide. To change that, set what it logs under More → Exercises.`,
  planned: (days: string) => `In your plan: ${days}`,
  notPlanned: 'Not in your plan yet',
  /** On the step one is on; each opens the sheet. */
  actions: { putInPlan: 'Put it in my plan', next: 'Next step', back: 'Back a step' },
  /** The sheet that puts a step into the plan. */
  sheet: {
    description: 'What the step asks for, and what changes in your plan',
    next: 'Next step',
    back: 'A step back',
    choose: 'Which one next?',
    chooseBack: 'Back to which one?',
    openNeeds: (needs: string) => `Usually comes first and is still open: ${needs}. You can start anyway.`,
    /** Further ahead than the next one: the steps in between, "Advanced tuck front lever, One-leg front lever or Straddle front lever" */
    skips: (steps: string) => `This skips ${steps}.`,
    howTo: (name: string) => `How it’s done: ${name}`,
    inPlaceOf: (name: string) => `In your plan, in place of ${name}`,
    /** Over the days of a later plan that has the old step too. date: "4 Jan 2027" */
    alsoFrom: (date: string) => `And in your plan from ${date} on`,
    /** Before the sets of a day the step is planned on already: the other one goes. */
    already: 'Already planned:',
    fromToday: 'From today.',
    /** With the old step done, skipped or swapped out today. */
    fromTomorrow: 'From tomorrow: today stays as it is.',
    fromTomorrowOn: 'From tomorrow.',
    /** Only a later plan has the step it takes the place of. */
    fromLaterPlan: (date: string) => `Only from ${date} on, when that plan starts.`,
    whichDays: 'On which days?',
    whichMoreDays: 'On which other days?',
    eachTime: (sets: string) => `To start with, ${sets} each time. You can change that in your plan.`,
    putInPlan: 'Put it in my plan',
    /** For NotLoaded: "… hasn't been loaded on this phone yet" */
    preview: 'What changes in your plan',
    /** After a tap that was refused, as the plan was changed on another device; what it does now is below. */
    changedMeanwhile: 'Your plan has changed meanwhile. This is how it looks now.',
    moved: 'Your plan is changed',
    counts: (name: string, from: string) => `${name} is in your plan from ${from}.`,
    today: 'today',
    tomorrow: 'tomorrow',
    ...afterHolidayText('holiday'),
  },
  /** The sessions on the way so far. */
  line: {
    title: 'Your way so far',
    none: 'Every session of a step becomes a point here, on one line up to the goal.',
    chart: 'Step by step up to the goal',
    goal: 'Goal',
    /** A point of the line: how near its session came to the step's target. */
    near: (percent: number) => `${percent} % of the target`,
    summary: 'Sessions as a table',
    table: 'Sessions on the way to the goal',
    step: 'Step',
    bestSet: 'Best set',
  },
  targetsNote: 'The targets are usual values from coaching, not measurements. When in doubt, go by how it feels.',
}
