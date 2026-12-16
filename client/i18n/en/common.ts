// Words used on many pages: buttons, nutrients, sets and reps. Page texts go in their page's file.

export const common = {
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved.',
  cancel: 'Cancel',
  delete: 'Delete',
  add: 'Add',
  edit: 'Edit',
  done: 'Done',
  back: 'Back',
  close: 'Close',
  next: 'Next',
  retry: 'Try again',
  undo: 'Undo',
  archive: 'Archive',
  unarchive: 'Unarchive',
  active: 'Active',
  archived: 'Archived',
  show: 'Show',
  name: 'Name',
  date: 'Date',
  note: 'Note',
  notes: 'Notes',
  optional: 'optional',
  loading: 'Loading…',
  today: 'Today',
  previousDay: 'Previous day',
  nextDay: 'Next day',
  /** The nutrients, as labels ("Protein") and as column heads where space is tight ("Sat. fat"). */
  nutrients: {
    kcal: 'kcal',
    protein: 'Protein',
    carbs: 'Carbs',
    sugar: 'Sugar',
    fat: 'Fat',
    saturatedFat: 'Saturated fat',
    fibre: 'Fibre',
    salt: 'Salt',
  },
  nutrientsShort: { saturatedFat: 'Sat. fat' },
  /** Protein, carbs, fat in one letter: "P 29.8 · C 40.1 · F 9.2 g". */
  macroLetters: { protein: 'P', carbs: 'C', fat: 'F' },
  sets: (n: number) => (n === 1 ? '1 set' : `${n} sets`),
  reps: (n: number) => (n === 1 ? '1 rep' : `${n} reps`),
  /** Not known: in place of a number. */
  unknown: '–',
  /** Shown while a page or card can't be read: offline and never loaded on this phone (NotLoaded). */
  notLoaded: {
    title: (what?: string) => `${what ?? 'This'} hasn't been loaded on this phone yet`,
    text: "It needs a connection the first time; after that it's kept for offline use.",
  },
}
