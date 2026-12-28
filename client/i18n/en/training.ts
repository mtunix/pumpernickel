// The Training screen (training/TrainingPage.tsx and its parts in training/day/), a day without anything planned
// (training/EmptyDay.tsx), the rest timer (training/day/RestBar.tsx) and the hang timer (training/HangTimer.tsx). Exercise, group, variation and setting names
// are the user's: put in as they are.

export const training = {
  saveFailed: 'Could not save. Showing what is saved.',
  /** For NotLoaded: "… hasn't been loaded on this phone yet" */
  thisDay: "This day's training",
  /** The progress bar under the date: "3 of 5 done" */
  progress: (done: number, total: number) => `${done} of ${total} done`,
  laterToday: 'Later today',
  stillToDo: 'Still to do',
  /** The heading over the done exercises: "Done · 4" */
  doneSection: (n: number) => `Done · ${n}`,
  /** A done exercise's check (an icon's name) */
  done: 'Done',
  upNext: 'Up next',
  justDone: 'Just done',
  badges: { extra: 'extra', swappedIn: 'swapped in', newBest: 'New best', skipped: 'skipped' },
  /** The + on a row still to do: "Log set 2 of Squat" */
  logSetOf: (n: number, name: string) => `Log set ${n} of ${name}`,
  undoSkip: 'Undo skip',
  /** Of a skipped exercise another was picked for: takes both back */
  undoSwap: 'Undo swap',
  timer: 'Timer',
  skip: 'Skip',
  removeExtra: 'Remove extra',
  /** What removing an extra asks first when it has sets logged */
  removeExtraAsk: {
    title: (name: string) => `Remove ${name}?`,
    setsGo: (n: number) => (n === 1 ? 'Its logged set goes with it.' : `Its ${n} logged sets go with it.`),
    keep: 'Keep',
    confirm: 'Remove',
  },
  /** Doing another exercise instead (training/SwapSheet.tsx): for a day, or in a holiday's week */
  swap: {
    title: (name: string) => `Swap ${name}`,
    /** sets: those logged already */
    forDay: (sets: number) =>
      `For this day only: the one you pick takes its place, with the sets still to do.${sets ? ` Its ${sets === 1 ? 'logged set stays' : `${sets} logged sets stay`}.` : ''}`,
    untick: 'Tick what is there, untick what is missing:',
    instead: 'Instead',
    noEquipment: 'No equipment',
    notSaid: 'Equipment not said',
    /** seconds: the exercise counts seconds, the planned one reps; else the other way round */
    clearsReps: (seconds: boolean): string => (seconds ? 'Counts seconds: the reps are cleared' : 'Counts reps: the seconds are cleared'),
    /** Between a bouldering session and sets, on a day */
    clearsSets: 'Counts differently: takes over no sets',
    fromLibrary: 'from the library',
    libraryNote: 'From the library: added to your exercises first, which needs a connection.',
    none: 'Nothing else for its main muscles works with what is there.',
    more: 'Show more',
  },
  fold: 'Fold',
  /** "Last time, Wed 9 Dec: " (then the sets) */
  lastTime: (date: string) => `Last time, ${date}: `,
  /** "Best, 2 Dec: " (then the set) */
  best: (date: string) => `Best, ${date}: `,
  /** The load as % of body weight (the percent already written): "120 % BW" */
  percentOfBody: (percent: string) => `${percent} % BW`,
  /** In the tiles: the next set, and before last time's set, under today's ("was 12 × 20") */
  tileNext: 'next',
  tileWas: 'was',
  nextStep: 'Next step',
  /** The hint's button: "Use 50 cm", "Use 42.5 kg" */
  use: (value: string) => `Use ${value}`,
  /** "Each set: Pull-up + Negative" (the exercise and its easier variation) */
  eachSetEasier: (name: string, easier: string) => `Each set: ${name} + ${easier}`,
  eachSetTimed: 'Each set: seconds held, reps in that time',
  /** On an exercise with weights that was never logged. */
  firstWeight: 'First time? Take a weight you could lift about two more times than planned. If unsure, start light.',
  /** "Log set 3" and with the set as it stands: "Log set 3 · 8 × 47.5 kg" */
  logSet: (n: number, set: string) => (set ? `Log set ${n} · ${set}` : `Log set ${n}`),
  undoSet: (n: number) => `Undo set ${n}`,
  details: 'Details',
  /** unit: "kg" or "lb" */
  addSetting: (unit: string) => `Harder without ${unit} (feet closer, a higher box)? Add a setting`,
  /** Once done: on to the next exercise */
  goNext: (name: string) => `Next: ${name}`,
  /** A session kept apart on a holiday (done differently there): its Last time and hint are its own */
  keptApart: (name: string) => `Kept apart from your usual ${name}`,
  /** Under the hang timer's clock: "with 25 kg" */
  withLoad: (load: string) => `with ${load}`,
  /** The fields of a set: visible labels (above the − and +) and the fields' names ("Reps of set 2"). */
  fields: {
    reps: 'Reps',
    seconds: 'Seconds',
    timed: 'Reps in the time',
    /** Short labels, above a stepper */
    repsShort: 'Reps',
    timedShort: 'Reps in the time',
    /** "Negative reps": the easier variation's name and what it counts */
    easier: (easier: string, seconds: boolean) => `${easier} ${seconds ? 'seconds' : 'reps'}`,
    of: (what: string, set: string) => `${what} of ${set}`,
    nextSet: 'next set',
    set: (n: number) => `set ${n}`,
    /** The label in front of a done set's fields */
    setLabel: (n: number) => `Set ${n}`,
    /** Units after the fields */
    repsUnit: 'reps',
    secondsUnit: 's',
    /** The − and + buttons: "Less reps", "More kg" (label: a stepper's label) */
    less: (label: string) => `Less ${label.toLowerCase()}`,
    more: (label: string) => `More ${label.toLowerCase()}`,
    /** A set's bands (exercises that track them): picked as chips, "Bands of next set"; "Red + Blue · 18–39 kg" */
    bands: 'Bands',
    noBands: 'No bands',
    /** Assisted exercises (the bands help): a chip for a set without one, and what to do before anything is picked. */
    noBand: 'No band',
    pickBands: 'Pick the bands that help, or No band',
    noBandsYet: 'No bands yet: add yours under More → Exercises → Bands.',
  },
  /** What was climbed in a session (training/day/ClimbCounters.tsx); colours are the user's, as named in their gym. */
  climbs: {
    /** The counts' name: "Boulders: Bouldering" */
    group: (name: string) => `Boulders: ${name}`,
    gym: 'Gym',
    /** Topped at the first try, topped after more, not topped */
    kinds: { flashes: 'Flash', sends: 'Sent', tries: 'Tried' },
    /** A count's button: "Blue, Flash: 2"; with takeBack on: "Blue, Flash: 2, take one off" */
    count: (colour: string, kind: string, n: number) => `${colour}, ${kind}: ${n}`,
    takeOne: (colour: string, kind: string, n: number) => `${colour}, ${kind}: ${n}, take one off`,
    /** On, a tap on a count takes a boulder off: says so apart from undoing the session */
    takeBack: 'Take boulders off',
    hardestBefore: (colour: string) => `Hardest before: ${colour}`,
    noGym: 'To note what you climb, add your gym with the colours of its boulders.',
    setUp: 'Set up your gym',
    /** A done session in short, the hardest colour topped first: "up to Blue, 9 topped"; without its gym: "9 topped" */
    topped: (n: number, hardest?: string) => (hardest ? `up to ${hardest}, ${n} topped` : `${n} topped`),
    tried: (n: number) => `${n} tried`,
    /** One gym's part, climbed in several that day: "Hall: up to Green, 5 topped" */
    inGym: (gym: string, climbed: string) => `${gym}: ${climbed}`,
    /** The button that logs a session without a boulder, and the small one for a second on the same day. */
    logSession: 'Log session',
    logAnother: 'Log another session',
    /** Taking a session back: the button, and the question it asks first when it has boulders. */
    undoSession: 'Undo session',
    undoSessionTitle: 'Undo the session?',
    bouldersGo: (n: number) => (n === 1 ? 'Its boulder goes with it.' : `Its ${n} boulders go with it.`),
    keepSession: 'Keep',
    confirmUndo: 'Undo',
  },
  /** A setting on the card (feet to hands: 55 cm) */
  setting: {
    /** The field's name: "Feet distance of Pike push-up" */
    of: (setting: string, name: string) => `${setting} of ${name}`,
    beforeOf: (setting: string, name: string) => `${setting} of ${name} before today`,
    notSet: 'not set yet',
    changedToday: 'changed today',
    since: (date: string) => `since ${date}`,
    harder: (way: 'less' | 'more') => `${way} is harder`,
    beforeToday: 'Before today it was',
    beforeNote: 'optional: your sets logged before count at it, for last time and records',
  },
  /** The session RPE (CR10 words, 1–10) */
  effort: {
    words: ['', 'Very easy', 'Easy', 'Moderate', 'Somewhat hard', 'Hard', 'Hard', 'Very hard', 'Very hard', 'Almost max', 'Max'],
    /** "RPE 7, very hard" */
    given: (rpe: number, word: string) => `RPE ${rpe}, ${word.toLowerCase()}`,
    ask: 'how hard? RPE 1 very easy – 10 max',
    /** The row's name: "Effort: Bouldering" */
    group: (label: string) => `Effort: ${label}`,
    /** One row for all */
    effort: 'Effort',
    rest: 'Rest of the training',
    training: 'Training',
  },
  note: {
    label: 'Note for the day',
    placeholder: 'Note for the day: how it felt, skin, fingers…',
  },
  extra: {
    add: 'Add an extra',
    description: 'An exercise for this day only; the plan stays as it is.',
    find: 'Find an exercise',
    noExercises: 'No exercises yet. Add common ones from the library first.',
    fromLibrary: 'Add from library',
    noMatch: (query: string) => `No exercise matches “${query}”.`,
    allOnDay: 'Every exercise is on this day already.',
    /** Below yours, once something is searched: the library's matches and those you archived. */
    others: 'Not in your exercises',
    othersNote: 'One tap adds it to your exercises and to this day.',
    more: (n: number) => `Show ${n} more`,
  },
  week: {
    title: 'This week',
    /** "· 3 of 9 groups at 8+" */
    reached: (reached: number, count: number, min: number) => `· ${reached} of ${count} ${count === 1 ? 'group' : 'groups'} at ${min}+`,
    onlyBehind: 'Only the ones furthest behind',
    allGroups: (n: number) => `All ${n} muscle groups`,
    fewer: 'Fewer',
    all: (n: number) => `All ${n}`,
    /** "9 Nov – 15 Nov · aim for 8–12 sets per muscle group" (range: the week's dates) */
    aim: (range: string, min: number, max: number) => `${range} · aim for ${min}–${max} sets per muscle group`,
    /** sets: a number as shown, also "4.5" */
    planned: (sets: string) => `+${sets} planned`,
    legendDone: 'done',
    legendPlanned: 'planned',
    zone: (min: number, max: number) => `${min}–${max} zone`,
    goal: (min: number) => `goal ${min}`,
    above: (max: number) => `Above ${max}`,
    inZone: 'In zone',
  },
  /** A day without anything on it (training/EmptyDay.tsx) */
  empty: {
    noPlan: 'No plan yet',
    noPlanText: 'A weekly plan says what to do on which day; Training then lists it here, ready to log set by set.',
    starter: 'Pick a starter plan',
    own: 'Build your own',
    restDay: 'Rest day',
    /** "Next: Monday, Squat, Bench press +3" (day: a weekday name, or nextWeek) */
    next: (day: string, names: string) => `Next: ${day}, ${names}`,
    /** The same weekday a week on: "next Wednesday" */
    nextWeek: (weekday: string) => `next ${weekday}`,
    nothing: 'Nothing planned.',
  },
  /** The bar that counts down the rest after a set (training/day/RestBar.tsx); times are "1:42" or "45 s" */
  rest: {
    label: 'Rest timer',
    left: (time: string) => `Rest ${time}`,
    over: 'Rest over',
    more: (seconds: number) => `+${seconds} s`,
    /** Makes the rest now the exercise's own: "Keep 3:00" */
    keep: (time: string) => `Keep ${time}`,
    /** The same button read out: "Keep 3:00 for Dips" */
    keepFor: (time: string, name: string) => `Keep ${time} for ${name}`,
    skip: 'Skip rest',
  },
  /** The hang timer (training/HangTimer.tsx) */
  hang: {
    phase: { ready: 'Get ready', hang: 'Hang', rest: 'Off', setRest: 'Rest' },
    title: (name: string) => `Timer: ${name}`,
    /** "Set 2", "Set 2 of 5" */
    set: (n: number, planned: number | null) => (planned === null ? `Set ${n}` : `Set ${n} of ${planned}`),
    /** After the set: " · hang 3 of 6" */
    hangOf: (rep: number, reps: number) => ` · hang ${rep} of ${reps}`,
    allDone: 'All sets done',
    ready: 'Ready when you are',
    time: 'Time',
    oneMore: 'One more set',
    startSet: (n: number) => `Start set ${n}`,
    start: 'Start',
    letGo: 'Let go',
    startNow: 'Start now',
    skipRest: 'Skip rest',
    stop: 'Stop timer',
    settings: 'Settings',
    logged: (withSeconds: boolean) => `Each finished set is logged${withSeconds ? ' with the seconds held' : ''}.`,
    /** The summary: rest is "3:00" or "45 s" */
    rest: (rest: string) => `${rest} rest`,
    countUp: (rest: string) => `Count up until you stop, ${rest}`,
    single: (work: number, rest: string) => `${work} s hang, ${rest}`,
    repeaters: (reps: number, work: number, off: number, rest: string) => `${reps} × ${work} s on / ${off} s off, ${rest}`,
    fields: {
      work: 'Hang (s, empty: count up)',
      reps: 'Hangs per set',
      restRep: 'Off between hangs (s)',
      restSet: 'Rest between sets (s)',
    },
  },
}
