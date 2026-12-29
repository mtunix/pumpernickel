// More → Exercises (training/exercises/ExercisesPage.tsx, training/exercises/ExerciseActivityFields.tsx,
// training/exercises/ExerciseInfo.tsx, training/exercises/BandsCard.tsx,
// training/exercises/GymsCard.tsx).
import type { Equipment } from '../../../shared/training/starter/equipment.ts'

/** What an exercise of the library needs. */
const equipment: Record<Equipment, string> = {
  barbell: 'barbell',
  'trap-bar': 'trap bar',
  dumbbells: 'dumbbells',
  'added-weight': 'added weight (belt, vest, plates)',
  kettlebell: 'kettlebell',
  cable: 'cable machine',
  machine: 'machine',
  bench: 'bench',
  'pull-up-bar': 'pull-up bar',
  'dip-bars': 'dip bars',
  rings: 'rings',
  pole: 'upright pole or wall bars',
  bands: 'bands',
  hangboard: 'hangboard',
  'pinch-block': 'pinch block',
  box: 'box',
  'ab-wheel': 'ab wheel',
  'climbing-wall': 'climbing wall',
}

export const exercises = {
  title: 'Exercises',
  tabs: { exercises: 'Exercises', bands: 'Bands', gyms: 'Gyms', equipment: 'Equipment' },
  description: 'Tap one to change it.',
  addFromLibrary: 'Add from library',
  library: {
    found: (n: number) => (n === 1 ? '1 of yours looks like a library exercise' : `${n} of yours look like library exercises`),
    foundText:
      'Linking notes which one it is, so it is not offered again, and fills in the equipment it needs if that is not said yet. Its name, muscle groups and logging stay as they are.',
    list: 'Exercises to link',
    in: (name: string) => `Library: ${name}`,
    unlink: 'Unlink',
    unlinkName: (yours: string, name: string) => `Unlink ${yours} from ${name}`,
  },
  /** An exercise's muscle groups: main ones (it is done for them) and those that help. */
  muscles: {
    /** After a group's name, for screen readers: "Triceps, helps" */
    helps: ', helps',
    /** On an exercise's line: "Chest, helped by Triceps"; helping: '' for none */
    trains: (main: string, helping: string) => `${main}${helping && `, helped by ${helping}`}`,
    /** Above the groups to tap */
    hint: 'Muscles: tap once for main, twice for helping.',
    onlyMain: (name: string) => `${name} is its only main muscle: make another one main first.`,
    /** What the library says of a linked exercise that has other ones; helping: '' for none */
    library: (main: string, helping: string) => `Library muscles: ${main}${helping && `, helped by ${helping}`}`,
    useLibrary: "Use the library's",
    useLibraryName: (name: string) => `Use the library's muscles for ${name}`,
  },
  /** What the library knows of an exercise (training/exercises/ExerciseInfo.tsx), and the buttons that open it. */
  info: {
    about: (name: string) => `About ${name}`,
    open: 'How to do it',
    description: 'How the exercise is done, the muscles it trains and what it needs.',
    primary: 'Main muscles',
    secondary: 'Also trains',
    needs: 'Equipment',
    noEquipment: 'none',
    /** Before "per side": what its number (reps or seconds) is for. */
    counted: 'Counted',
    /** The skill it is a step of (More → Skills), as a button to it. */
    partOf: (skill: string) => `Part of: ${skill}`,
    /** The next easier and harder exercise of its family. */
    variations: 'Variations',
    easier: 'Easier',
    harder: 'Harder',
    yours: (archived: boolean) => `You have it${archived ? ', archived' : ''}`,
    addToYours: 'Add to your exercises',
    /** From a variation to the exercise it was opened from. */
    backTo: (name: string) => `Back to ${name}`,
    notLoaded: "How it is done couldn't be loaded. Check your connection, or reload the app.",
    /** The moving figure (training/figure/Figure.tsx). */
    figure: {
      label: (name: string) => `Figure doing: ${name}`,
      hint: 'Drag to turn it, tap a muscle for its name.',
      play: 'Play',
      pause: 'Pause',
    },
    equipment,
  },
  /** The "How exercises work" fold-out; unit: kg or lb. Names in quotes are the labels below each exercise. */
  howTitle: 'How exercises work',
  how: (unit: string) =>
    `A set counts for all muscle groups of its exercise, or as half for the helping ones if you choose so under Plan. Per set, log says what Today asks for per set (reps, seconds, ${unit}: it suggests the next set from the one before or last time). With an easier variation each set is noted as reps + easier reps, like 4 pistols + 4 box pistols; "seconds + reps in that time" notes both, like 12 hip dips in a 45 s side plank. Below that: the activity a done set counts as, and its minutes incl. rest. "${unit} added to body weight" also shows sets as % of body weight (pull-ups, hangs); "Own effort" gives the exercise its own RPE per day, apart from the rest (bouldering). "Harder by" names what makes it harder without ${unit}, like feet to hands in cm on pike push-ups, and the step of one level-up: Today keeps its value from the day you change it, and records count the harder setting first. With bands, "Bands help" is for exercises they make easier, like assisted pull-ups: the next step is less band, then none. "Boulders per colour" is for bouldering: Today counts what you flashed, sent and tried in the colours of your gym (on the Gyms tab), and the session stays one set. "Rest after a set" is how long the rest timer runs. Copy makes a new exercise with the same settings.`,
  empty: 'No exercises yet. Add common ones from the library, or type a name below.',
  name: 'Exercise name',
  archiveTitle: (name: string) => `Archive "${name}"?`,
  archiveText: 'It leaves the plan, and its logged sets stay. Under Archive, at the end of this page, you can restore it or delete it for good.',
  /** One never used. */
  deleteTitle: (name: string) => `Delete "${name}"?`,
  deleteText: (inLibrary: boolean) =>
    `Nothing is logged with it yet, so nothing is lost. It leaves the plan${inLibrary ? ', and you can add it again from the library' : ''}.`,
  /** What Today asks for per set; unit: kg or lb. */
  perSet: {
    label: 'Per set, log',
    sets: 'just the set',
    reps: 'reps',
    seconds: 'seconds',
    secondsReps: 'seconds + reps in that time',
    weightedReps: (unit: string) => `reps + ${unit}`,
    weightedSeconds: (unit: string) => `seconds + ${unit}`,
    weightedSecondsReps: (unit: string) => `seconds + reps in that time + ${unit}`,
    /** The bands used in place of kg (More → Exercises → Bands) */
    bandsReps: 'reps + bands',
    bandsSeconds: 'seconds + bands',
    bandsSecondsReps: 'seconds + reps in that time + bands',
    /** kg and bands together (a deadlift with a band over the bar) */
    weightedBandsReps: (unit: string) => `reps + ${unit} + bands`,
    weightedBandsSeconds: (unit: string) => `seconds + ${unit} + bands`,
    weightedBandsSecondsReps: (unit: string) => `seconds + reps in that time + ${unit} + bands`,
    /** Bouldering: what was climbed in the session, by the gym's colours (More → Exercises → Gyms) */
    climbs: 'boulders per colour',
  },
  bodyweight: (unit: string) => `${unit} added to body weight`,
  /** Exercises with bands: they help instead of making it harder. */
  assisted: 'Bands help: less is harder (assisted pull-ups)',
  ownEffort: 'Own effort (RPE)',
  newExercise: 'New exercise',
  addExercise: 'Add exercise',
  groups: {
    title: 'Muscle groups',
    empty: (standard: string) => `No muscle groups yet. The 12 standard ones: ${standard}.`,
    addStandard: 'Add the 12 standard groups',
    name: 'Muscle group name',
    deleteTitle: (name: string) => `Delete "${name}"?`,
    deleteText: 'It is removed from all exercises. Logged sets stay.',
    newGroup: 'New muscle group',
    addGroup: 'Add muscle group',
  },
  /** Delete button of a group, an exercise never used or an archived one. */
  deleteName: (name: string) => `Delete ${name}`,
  archive: {
    title: 'Archive',
    description: 'Not in the plan or pickers; their logged sets still count in the history.',
    list: 'Archived exercises',
    restoreName: (name: string) => `Restore ${name}`,
    restore: 'Restore',
    deleteTitle: (name: string) => `Delete "${name}" for good?`,
    deleteText: 'Its logged sets are deleted too. This cannot be undone.',
  },
  copy: {
    /** The name suggested for the copy. */
    name: (name: string) => `${name} (copy)`,
    button: (name: string) => `Copy ${name}`,
    title: (name: string) => `Copy "${name}"`,
    text: 'A new exercise with the same muscle groups and settings. Its plan entries and logged sets stay with the original.',
    nameLabel: 'Name of the copy',
    copy: 'Copy',
  },
  easier: {
    then: 'then easier',
    label: 'Easier variation',
    placeholder: 'optional, e.g. Box pistols',
  },
  /** What an exercise needs and what you have (training/EquipmentChips.tsx, training/exercises/KitCard.tsx). */
  equipment: {
    names: {
      barbell: 'Barbell',
      'trap-bar': 'Trap bar',
      dumbbells: 'Dumbbells',
      'added-weight': 'Added weight',
      kettlebell: 'Kettlebell',
      cable: 'Cable machine',
      machine: 'Gym machines',
      bench: 'Bench',
      'pull-up-bar': 'Pull-up bar',
      'dip-bars': 'Dip bars',
      rings: 'Rings',
      pole: 'Upright pole or wall bars',
      bands: 'Bands',
      hangboard: 'Hangboard',
      'pinch-block': 'Pinch block',
      box: 'Box',
      'ab-wheel': 'Ab wheel',
      'climbing-wall': 'Climbing wall',
    },
    /** list: "Barbell, Bench", none or notSaid */
    needs: (list: string) => `Equipment: ${list}`,
    none: 'none',
    notSaid: 'not said',
    /** The chip for an exercise that needs nothing */
    noneNeeded: 'None needed',
    needsOf: (name: string) => `What ${name} needs`,
    unsaid: (n: number) => (n === 1 ? '1 of yours doesn’t say what equipment it needs' : `${n} of yours don’t say what equipment they need`),
    unsaidText: 'Tap everything it needs, or "None needed". A swap then knows whether you can do it with what is there.',
    allSaid: 'All of yours say what equipment they need',
    kit: 'Equipment you have',
    kitText:
      'What you can usually train with. A swap for an exercise picks from what you can do with it. "Added weight" is anything to hang on: a belt, a vest, plates.',
    all: 'Tick all',
    nothing: 'Untick all',
  },
  /** The rest timer's length after a set, in seconds. */
  rest: {
    label: 'Rest after a set',
    seconds: 'Rest after a set in seconds',
    placeholder: 'as planned, else 120',
    limits: (min: number, max: number) => `${min}–${max}`,
  },
  /** The activity a done set counts as (ExerciseActivityFields); descriptions are the Compendium's, not translated. */
  activity: {
    label: 'Counts as activity',
    none: 'Not counted as activity',
    compendium: (code: string) => `Compendium ${code}`,
    withMet: (description: string, met: string) => `${description} (${met} MET)`,
    minutes: 'Minutes per set',
    perSet: 'min/set',
  },
  /** What makes an exercise harder without kg (training/SettingInputs.tsx, also on the Training screen). */
  setting: {
    harderBy: 'Harder by',
    name: 'Setting',
    namePlaceholder: 'optional, e.g. Feet to hands',
    unit: 'Setting unit',
    unitPlaceholder: 'unit, e.g. cm',
    direction: 'Which way is harder',
    less: 'less is harder',
    more: 'more is harder',
    step: 'step',
    stepLabel: 'Setting step',
    stepPlaceholder: 'e.g. 5',
  },
  /** The bands you own (training/exercises/BandsCard.tsx); unit: kg or lb. */
  bands: {
    title: 'Bands',
    description: 'The resistance bands you have: their colour and the range printed on them (the pull grows as they stretch).',
    empty: 'No bands yet. Add each band you have, with the range printed on it.',
    list: 'Bands',
    add: 'Add band',
    /** How many of a band you have, after its range: "× 2". */
    owned: (count: number) => `× ${count}`,
    edit: (name: string) => `Edit ${name}`,
    archiveName: (name: string) => `Archive ${name}`,
    archived: 'Archived bands',
    restoreName: (name: string) => `Restore ${name}`,
    restore: 'Restore',
    form: {
      new: 'New band',
      edit: 'Edit band',
      name: 'Band name',
      colour: 'Colour',
      chooseColour: 'Choose a colour',
      from: (unit: string) => `From (${unit})`,
      to: (unit: string) => `To (${unit})`,
      /** The upper end left empty: one value printed on the band. */
      toPlaceholder: 'same',
      owned: 'How many',
    },
    colours: {
      yellow: 'Yellow',
      orange: 'Orange',
      red: 'Red',
      green: 'Green',
      blue: 'Blue',
      purple: 'Purple',
      black: 'Black',
      grey: 'Grey',
    },
  },
  /** The gyms you boulder in and their colours (training/exercises/GymsCard.tsx). */
  gyms: {
    title: 'Gyms',
    description: 'Where you boulder, with the colours each gym marks its boulders with, easiest first: they are the grades.',
    empty: 'No gym yet. Add yours with the colours of its boulders, easiest first.',
    list: 'Gyms',
    add: 'Add gym',
    edit: (name: string) => `Edit ${name}`,
    /** Also of a colour, in the form. */
    archiveName: (name: string) => `Archive ${name}`,
    archived: 'Archived gyms',
    restoreName: (name: string) => `Restore ${name}`,
    restore: 'Restore',
    /** An archived colour, where one in use may have the same name. */
    archivedColour: (name: string) => `${name} (archived)`,
    form: {
      new: 'New gym',
      edit: 'Edit gym',
      name: 'Name of the gym',
      colours: 'Colours, easiest first',
      /** How a colour looks (its swatch): one of swatches below. */
      looks: 'Looks',
      colourName: 'Name of the colour',
      addColour: 'Add colour',
      /** A colour without a name yet, by its place: "colour 3". */
      colourNumber: (place: number) => `colour ${place}`,
      easier: (name: string) => `Move ${name} to easier`,
      remove: (name: string) => `Remove ${name}`,
      /** Why Save is off. */
      nameTwice: (name: string) => `Two colours in use are called “${name}”: rename or archive one.`,
    },
    swatches: {
      white: 'White',
      yellow: 'Yellow',
      orange: 'Orange',
      red: 'Red',
      pink: 'Pink',
      purple: 'Purple',
      blue: 'Blue',
      turquoise: 'Turquoise',
      green: 'Green',
      brown: 'Brown',
      grey: 'Grey',
      black: 'Black',
    },
  },
}
