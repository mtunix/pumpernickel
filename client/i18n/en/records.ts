// Records and milestones (training/RecordsCard.tsx, on More → Exercises / History).

export const records = {
  title: 'Records & milestones',
  description: 'Best set per exercise: the harder setting first (feet closer), then heaviest, then most reps or seconds. Milestones count too.',
  /** unit: "kg" or "lb" */
  noneYet: (unit: string) => `No reps or ${unit} noted yet.`,
  listLabel: 'Personal records',
  /** "+2 reps since 24 Nov" */
  since: (gain: string, date: string) => `${gain} since ${date}`,
  /** The load as % of body weight: "120 % BW" (the percent already written). */
  percentOfBody: (percent: string) => `${percent} % BW`,
  showFewer: 'Show fewer',
  showAll: (n: number) => `Show all ${n}`,
  /** The hardest colour flashed and the hardest sent, per gym (the kinds' names: training.climbs.kinds). */
  boulders: 'Hardest boulders',
  milestones: 'Milestones',
  addMilestone: 'Add milestone',
  milestonesEmpty: 'A max you hit, a first muscle-up, a boulder grade: add it with its date. Sets from before the app count for the records above.',
  /** A milestone's row: its name (the exercise or note) and date. */
  rowLabel: (title: string, date: string) => `${title}, ${date}`,
  edit: (title: string) => `Edit ${title}`,
  delete: (title: string) => `Delete ${title}`,
  deleteTitle: 'Delete this milestone?',
  /** "Pull-up, 1 × 20 kg on 24 Nov." (value: "" or the set) */
  deleteText: (title: string, value: string, date: string) => `${title}${value && `, ${value}`} on ${date}.`,
  keep: 'Keep',
  form: {
    edit: 'Edit milestone',
    new: 'New milestone',
    exercise: 'Exercise',
    noExercise: 'No exercise',
    seconds: 'Seconds',
    reps: 'Reps',
    secondsUnit: 's',
    repsUnit: 'reps',
    notePlaceholder: 'Note, e.g. max pull',
    whatPlaceholder: 'What you reached, e.g. first 7A boulder',
  },
}
