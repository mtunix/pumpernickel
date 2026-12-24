// The exercise library: common exercises with the muscles they train, what they need and how Today logs them. Plain
// data, also imported by the client (Exercises → Add from library); in other languages through localStarter()
// (localized.ts). Muscles, equipment and patterns are written here, from no dataset.
// Activity codes are 2024 Compendium codes (see server/activities/):
//   02054 resistance training, 8–15 reps (3.5 MET), the column default
//   02022 calisthenics, moderate (3.8 MET): push-ups, pull-ups, lunges
//   02024 calisthenics, light (2.8 MET): planks and other holds
//   15537 rock climbing, low-to-moderate (5.8 MET): a bouldering session is one set of 90 min
import type { Equipment } from './equipment.ts'
import type { StarterGroup } from './groups.ts'

/** How a body moves in an exercise: two of one pattern can stand in for each other. */
export const patterns = [
  'squat', // knees and hips bend together, or the knees alone (leg extension)
  'lunge', // the same with one leg in front, behind or to the side
  'hinge', // the hips stretch: deadlifts, bridges, back extensions
  'knee-flexion',
  'calf',
  'horizontal-push', // away from the chest: push-ups, dips, flies
  'vertical-push', // overhead
  'horizontal-pull', // rows
  'vertical-pull', // pull-ups, pulldowns
  'shoulder-isolation', // raises, flies to the back, rotations
  'arm-isolation',
  'core-brace', // the trunk stays still
  'core-flexion', // the trunk or the legs come up, or are held there
  'core-side', // sideways and turning
  'grip',
  'climbing',
] as const
export type Pattern = (typeof patterns)[number]

export type StarterExercise = {
  /** Permanent: exercises of a person point to it (exercises.library_id), so it is never renamed nor used again. */
  id: string
  name: string
  /** Other names of it, to find it and to know a person's own by (match.ts). */
  aliases?: string[]
  /** The muscles it is done for, and those that help. Adding it links both. */
  primary: StarterGroup[]
  secondary: StarterGroup[]
  /** All the equipment it takes; empty: none. */
  needs: Equipment[]
  pattern: Pattern
  /** What Today asks per set: just the set, its reps (or seconds), or those and the kg. */
  track: 'sets' | 'amount' | 'weighted'
  /** What its number counts; default reps. */
  measure?: 'reps' | 'seconds'
  /** kg are added to body weight: sets also show as % of body weight. */
  bodyweight?: boolean
  /** An easier variation each set can end with: its reps are noted too. */
  easier?: string
  /** Its own effort (RPE) per day, apart from the rest of the day's training. */
  ownEffort?: boolean
  activityCode: string
  /** Minutes one set counts as for the activity kcal, rest included. */
  minutesPerSet: number
}

/** Every group a library exercise trains, its primary ones first. */
export const groupsOf = <Group extends string>(exercise: { primary: Group[]; secondary: Group[] }) => [...exercise.primary, ...exercise.secondary]

const weights = { track: 'weighted', activityCode: '02054', minutesPerSet: 3 } as const
const bodyweight = { track: 'amount', activityCode: '02022', minutesPerSet: 2.5 } as const
const light = { track: 'amount', activityCode: '02024', minutesPerSet: 2 } as const
const hold = { track: 'amount', measure: 'seconds', activityCode: '02024', minutesPerSet: 2 } as const

/** The library as written, so the type checker knows its ids and names (each needs a translation, see de.ts). */
function library<Id extends string, Name extends string, Easier extends string>(
  exercises: (Omit<StarterExercise, 'id' | 'name' | 'easier'> & { id: Id; name: Name; easier?: Easier })[],
) {
  return exercises
}

const exercises = library([
  // Legs
  {
    id: 'back-squat',
    name: 'Back squat',
    aliases: ['Barbell squat', 'Barbell back squat'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: ['barbell'],
    pattern: 'squat',
    ...weights,
    minutesPerSet: 4,
  },
  {
    id: 'goblet-squat',
    name: 'Goblet squat',
    aliases: ['Dumbbell goblet squat'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'squat',
    ...weights,
  },
  { id: 'leg-press', name: 'Leg press', primary: ['Quads'], secondary: ['Glutes'], needs: ['machine'], pattern: 'squat', ...weights },
  {
    id: 'bulgarian-split-squat',
    name: 'Bulgarian split squat',
    aliases: ['Rear-foot-elevated split squat', 'Dumbbell Bulgarian split squat'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'lunge',
    ...weights,
  },
  {
    id: 'dumbbell-walking-lunge',
    name: 'Walking lunge',
    aliases: ['Dumbbell walking lunge'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'lunge',
    ...weights,
  },
  {
    id: 'leg-extension',
    name: 'Leg extension',
    aliases: ['Knee extension'],
    primary: ['Quads'],
    secondary: [],
    needs: ['machine'],
    pattern: 'squat',
    ...weights,
  },
  {
    id: 'deadlift',
    name: 'Deadlift',
    aliases: ['Barbell deadlift', 'Conventional deadlift'],
    primary: ['Hamstrings', 'Glutes'],
    secondary: ['Back & lats'],
    needs: ['barbell'],
    pattern: 'hinge',
    ...weights,
    minutesPerSet: 4,
  },
  {
    id: 'romanian-deadlift',
    name: 'Romanian deadlift',
    aliases: ['RDL', 'Barbell Romanian deadlift'],
    primary: ['Hamstrings'],
    secondary: ['Glutes'],
    needs: ['barbell'],
    pattern: 'hinge',
    ...weights,
  },
  {
    id: 'leg-curl',
    name: 'Leg curl',
    aliases: ['Hamstring curl', 'Lying leg curl', 'Seated leg curl'],
    primary: ['Hamstrings'],
    secondary: [],
    needs: ['machine'],
    pattern: 'knee-flexion',
    ...weights,
  },
  {
    id: 'hip-thrust',
    name: 'Hip thrust',
    aliases: ['Barbell hip thrust'],
    primary: ['Glutes'],
    secondary: ['Hamstrings'],
    needs: ['barbell', 'bench'],
    pattern: 'hinge',
    ...weights,
  },
  {
    id: 'standing-calf-raise',
    name: 'Standing calf raise',
    aliases: ['Machine calf raise'],
    primary: ['Calves'],
    secondary: [],
    needs: ['machine'],
    pattern: 'calf',
    ...weights,
  },
  {
    id: 'bodyweight-squat',
    name: 'Bodyweight squat',
    aliases: ['Air squat'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: [],
    pattern: 'squat',
    ...bodyweight,
  },
  {
    id: 'reverse-lunge',
    name: 'Reverse lunge',
    aliases: ['Backward lunge'],
    primary: ['Quads', 'Glutes'],
    secondary: [],
    needs: [],
    pattern: 'lunge',
    ...bodyweight,
  },
  { id: 'split-squat', name: 'Split squat', primary: ['Quads', 'Glutes'], secondary: [], needs: [], pattern: 'lunge', ...bodyweight },
  {
    id: 'glute-bridge',
    name: 'Glute bridge',
    aliases: ['Hip bridge'],
    primary: ['Glutes'],
    secondary: ['Hamstrings'],
    needs: [],
    pattern: 'hinge',
    ...bodyweight,
  },
  {
    id: 'single-leg-calf-raise',
    name: 'Single-leg calf raise',
    aliases: ['One-leg calf raise'],
    primary: ['Calves'],
    secondary: [],
    needs: [],
    pattern: 'calf',
    ...bodyweight,
  },
  // Push
  {
    id: 'bench-press',
    name: 'Bench press',
    aliases: ['Barbell bench press', 'Flat bench press'],
    primary: ['Chest'],
    secondary: ['Triceps', 'Shoulders'],
    needs: ['barbell', 'bench'],
    pattern: 'horizontal-push',
    ...weights,
    minutesPerSet: 4,
  },
  {
    id: 'dumbbell-bench-press',
    name: 'Dumbbell bench press',
    primary: ['Chest'],
    secondary: ['Triceps', 'Shoulders'],
    needs: ['dumbbells', 'bench'],
    pattern: 'horizontal-push',
    ...weights,
  },
  {
    id: 'incline-dumbbell-press',
    name: 'Incline dumbbell press',
    aliases: ['Incline dumbbell bench press'],
    primary: ['Chest'],
    secondary: ['Shoulders', 'Triceps'],
    needs: ['dumbbells', 'bench'],
    pattern: 'horizontal-push',
    ...weights,
  },
  {
    id: 'overhead-press',
    name: 'Overhead press',
    aliases: ['Military press', 'OHP', 'Barbell overhead press', 'Barbell shoulder press'],
    primary: ['Shoulders'],
    secondary: ['Triceps'],
    needs: ['barbell'],
    pattern: 'vertical-push',
    ...weights,
  },
  {
    id: 'dumbbell-shoulder-press',
    name: 'Dumbbell shoulder press',
    aliases: ['Dumbbell overhead press', 'Seated dumbbell shoulder press'],
    primary: ['Shoulders'],
    secondary: ['Triceps'],
    needs: ['dumbbells'],
    pattern: 'vertical-push',
    ...weights,
  },
  {
    id: 'lateral-raise',
    name: 'Lateral raise',
    aliases: ['Side raise', 'Side lateral raise', 'Dumbbell lateral raise'],
    primary: ['Shoulders'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'shoulder-isolation',
    ...weights,
  },
  {
    id: 'triceps-pushdown',
    name: 'Triceps pushdown',
    aliases: ['Triceps pressdown', 'Cable pushdown', 'Rope pushdown'],
    primary: ['Triceps'],
    secondary: [],
    needs: ['cable'],
    pattern: 'arm-isolation',
    ...weights,
  },
  {
    id: 'overhead-triceps-extension',
    name: 'Overhead triceps extension',
    aliases: ['Dumbbell overhead triceps extension'],
    primary: ['Triceps'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'arm-isolation',
    ...weights,
  },
  {
    id: 'dip',
    name: 'Dip',
    aliases: ['Weighted dip', 'Bar dip', 'Parallel bar dip', 'Chest dip'],
    primary: ['Chest'],
    secondary: ['Triceps', 'Shoulders'],
    needs: ['dip-bars'],
    pattern: 'horizontal-push',
    ...weights,
    bodyweight: true,
    activityCode: '02022',
  },
  {
    id: 'push-up',
    name: 'Push-up',
    aliases: ['Press-up'],
    primary: ['Chest'],
    secondary: ['Triceps', 'Shoulders'],
    needs: [],
    pattern: 'horizontal-push',
    ...bodyweight,
    easier: 'Knee push-ups',
  },
  {
    id: 'pike-push-up',
    name: 'Pike push-up',
    primary: ['Shoulders'],
    secondary: ['Triceps'],
    needs: [],
    pattern: 'vertical-push',
    ...bodyweight,
    easier: 'Push-ups',
  },
  // Pull
  {
    id: 'barbell-row',
    name: 'Barbell row',
    aliases: ['Bent-over row', 'Bent-over barbell row'],
    primary: ['Back & lats'],
    secondary: ['Biceps'],
    needs: ['barbell'],
    pattern: 'horizontal-pull',
    ...weights,
  },
  {
    id: 'one-arm-dumbbell-row',
    name: 'One-arm dumbbell row',
    aliases: ['Single-arm dumbbell row', 'Dumbbell row'],
    primary: ['Back & lats'],
    secondary: ['Biceps'],
    needs: ['dumbbells'],
    pattern: 'horizontal-pull',
    ...weights,
  },
  {
    id: 'lat-pulldown',
    name: 'Lat pulldown',
    aliases: ['Pulldown', 'Cable pulldown'],
    primary: ['Back & lats'],
    secondary: ['Biceps'],
    needs: ['cable'],
    pattern: 'vertical-pull',
    ...weights,
  },
  {
    id: 'seated-cable-row',
    name: 'Seated cable row',
    aliases: ['Cable row', 'Seated row'],
    primary: ['Back & lats'],
    secondary: ['Biceps'],
    needs: ['cable'],
    pattern: 'horizontal-pull',
    ...weights,
  },
  {
    id: 'face-pull',
    name: 'Face pull',
    aliases: ['Cable face pull'],
    primary: ['Shoulders'],
    secondary: ['Rotator cuff'],
    needs: ['cable'],
    pattern: 'shoulder-isolation',
    ...weights,
  },
  {
    id: 'biceps-curl',
    name: 'Biceps curl',
    aliases: ['Dumbbell curl', 'Dumbbell biceps curl'],
    primary: ['Biceps'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'arm-isolation',
    ...weights,
  },
  {
    id: 'hammer-curl',
    name: 'Hammer curl',
    aliases: ['Dumbbell hammer curl'],
    primary: ['Biceps'],
    secondary: ['Fingers & forearms'],
    needs: ['dumbbells'],
    pattern: 'arm-isolation',
    ...weights,
  },
  {
    id: 'pull-up',
    name: 'Pull-up',
    primary: ['Back & lats'],
    secondary: ['Biceps'],
    needs: ['pull-up-bar'],
    pattern: 'vertical-pull',
    ...bodyweight,
    easier: 'Negative pull-ups',
  },
  {
    id: 'chin-up',
    name: 'Chin-up',
    primary: ['Back & lats', 'Biceps'],
    secondary: [],
    needs: ['pull-up-bar'],
    pattern: 'vertical-pull',
    ...bodyweight,
    easier: 'Negative chin-ups',
  },
  {
    id: 'band-external-rotation',
    name: 'Band external rotation',
    aliases: ['Banded external rotation', 'Resistance band external rotation'],
    primary: ['Rotator cuff'],
    secondary: [],
    needs: ['bands'],
    pattern: 'shoulder-isolation',
    ...light,
  },
  // Core
  { id: 'plank', name: 'Plank', aliases: ['Front plank', 'Forearm plank'], primary: ['Core'], secondary: [], needs: [], pattern: 'core-brace', ...hold },
  { id: 'side-plank', name: 'Side plank', primary: ['Core'], secondary: [], needs: [], pattern: 'core-side', ...hold },
  { id: 'dead-bug', name: 'Dead bug', primary: ['Core'], secondary: [], needs: [], pattern: 'core-brace', ...light },
  { id: 'hanging-knee-raise', name: 'Hanging knee raise', primary: ['Core'], secondary: [], needs: ['pull-up-bar'], pattern: 'core-flexion', ...bodyweight },
  // Grip and climbing
  {
    id: 'dead-hang',
    name: 'Dead hang',
    aliases: ['Bar hang', 'Passive hang'],
    primary: ['Fingers & forearms'],
    secondary: [],
    needs: ['pull-up-bar'],
    pattern: 'grip',
    ...hold,
  },
  {
    id: 'max-hang',
    name: 'Max hangs',
    aliases: ['Weighted hang', 'Max fingerboard hang'],
    primary: ['Fingers & forearms'],
    secondary: [],
    needs: ['hangboard'],
    pattern: 'grip',
    ...weights,
    measure: 'seconds',
    bodyweight: true,
    activityCode: '02022',
    minutesPerSet: 3.5,
  },
  {
    id: 'farmers-carry',
    name: "Farmer's carry",
    aliases: ["Farmer's walk"],
    primary: ['Fingers & forearms'],
    secondary: ['Core'],
    needs: ['dumbbells'],
    pattern: 'grip',
    ...weights,
    measure: 'seconds',
  },
  {
    id: 'reverse-wrist-curl',
    name: 'Reverse wrist curl',
    aliases: ['Wrist extension'],
    primary: ['Fingers & forearms'],
    secondary: [],
    needs: ['dumbbells'],
    pattern: 'grip',
    ...weights,
    minutesPerSet: 2,
  },
  {
    id: 'bouldering',
    name: 'Bouldering',
    aliases: ['Boulder session', 'Bouldering session'],
    primary: ['Fingers & forearms'],
    secondary: ['Back & lats'],
    needs: ['climbing-wall'],
    pattern: 'climbing',
    track: 'sets',
    ownEffort: true,
    activityCode: '15537',
    minutesPerSet: 90,
  },
])

export type StarterExerciseId = (typeof exercises)[number]['id']
export type StarterExerciseName = (typeof exercises)[number]['name']
export type StarterEasierName = NonNullable<(typeof exercises)[number]['easier']>

export const starterExercises: StarterExercise[] = exercises
