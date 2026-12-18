// The exercise library: common exercises with the groups they train and how Today logs them. Plain data, also
// imported by the client (Exercises → Add from library); in other languages through localStarter() (localized.ts). Activity codes are 2024 Compendium codes (see server/activities/):
//   02054 resistance training, 8–15 reps (3.5 MET), the column default
//   02022 calisthenics, moderate (3.8 MET): push-ups, pull-ups, lunges
//   02024 calisthenics, light (2.8 MET): planks and other holds
//   15537 rock climbing, low-to-moderate (5.8 MET): a bouldering session is one set of 90 min
import type { StarterGroup } from './groups.ts'

export type StarterExercise = {
  name: string
  groups: StarterGroup[]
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

const weights = { track: 'weighted', activityCode: '02054', minutesPerSet: 3 } as const
const bodyweight = { track: 'amount', activityCode: '02022', minutesPerSet: 2.5 } as const
const hold = { track: 'amount', measure: 'seconds', activityCode: '02024', minutesPerSet: 2 } as const

/** The library as written, so the type checker knows its names (each needs a translation, see de.ts). */
function library<Name extends string, Easier extends string>(exercises: (Omit<StarterExercise, 'name' | 'easier'> & { name: Name; easier?: Easier })[]) {
  return exercises
}

const exercises = library([
  // Legs
  { name: 'Back squat', groups: ['Quads', 'Glutes'], ...weights, minutesPerSet: 4 },
  { name: 'Goblet squat', groups: ['Quads', 'Glutes'], ...weights },
  { name: 'Leg press', groups: ['Quads', 'Glutes'], ...weights },
  { name: 'Bulgarian split squat', groups: ['Quads', 'Glutes'], ...weights },
  { name: 'Walking lunge', groups: ['Quads', 'Glutes'], ...weights },
  { name: 'Leg extension', groups: ['Quads'], ...weights },
  { name: 'Deadlift', groups: ['Hamstrings', 'Glutes', 'Back & lats'], ...weights, minutesPerSet: 4 },
  { name: 'Romanian deadlift', groups: ['Hamstrings', 'Glutes'], ...weights },
  { name: 'Leg curl', groups: ['Hamstrings'], ...weights },
  { name: 'Hip thrust', groups: ['Glutes', 'Hamstrings'], ...weights },
  { name: 'Standing calf raise', groups: ['Calves'], ...weights },
  { name: 'Bodyweight squat', groups: ['Quads', 'Glutes'], ...bodyweight },
  { name: 'Reverse lunge', groups: ['Quads', 'Glutes'], ...bodyweight },
  { name: 'Split squat', groups: ['Quads', 'Glutes'], ...bodyweight },
  { name: 'Glute bridge', groups: ['Glutes', 'Hamstrings'], ...bodyweight },
  { name: 'Single-leg calf raise', groups: ['Calves'], ...bodyweight },
  // Push
  { name: 'Bench press', groups: ['Chest', 'Triceps', 'Shoulders'], ...weights, minutesPerSet: 4 },
  { name: 'Dumbbell bench press', groups: ['Chest', 'Triceps', 'Shoulders'], ...weights },
  { name: 'Incline dumbbell press', groups: ['Chest', 'Shoulders', 'Triceps'], ...weights },
  { name: 'Overhead press', groups: ['Shoulders', 'Triceps'], ...weights },
  { name: 'Dumbbell shoulder press', groups: ['Shoulders', 'Triceps'], ...weights },
  { name: 'Lateral raise', groups: ['Shoulders'], ...weights },
  { name: 'Triceps pushdown', groups: ['Triceps'], ...weights },
  { name: 'Overhead triceps extension', groups: ['Triceps'], ...weights },
  { name: 'Dip', groups: ['Chest', 'Triceps', 'Shoulders'], ...weights, bodyweight: true, activityCode: '02022' },
  { name: 'Push-up', groups: ['Chest', 'Triceps', 'Shoulders'], ...bodyweight, easier: 'Knee push-ups' },
  { name: 'Pike push-up', groups: ['Shoulders', 'Triceps'], ...bodyweight, easier: 'Push-ups' },
  // Pull
  { name: 'Barbell row', groups: ['Back & lats', 'Biceps'], ...weights },
  { name: 'One-arm dumbbell row', groups: ['Back & lats', 'Biceps'], ...weights },
  { name: 'Lat pulldown', groups: ['Back & lats', 'Biceps'], ...weights },
  { name: 'Seated cable row', groups: ['Back & lats', 'Biceps'], ...weights },
  { name: 'Face pull', groups: ['Shoulders', 'Rotator cuff'], ...weights },
  { name: 'Biceps curl', groups: ['Biceps'], ...weights },
  { name: 'Hammer curl', groups: ['Biceps', 'Fingers & forearms'], ...weights },
  { name: 'Pull-up', groups: ['Back & lats', 'Biceps'], ...bodyweight, easier: 'Negative pull-ups' },
  { name: 'Chin-up', groups: ['Back & lats', 'Biceps'], ...bodyweight, easier: 'Negative chin-ups' },
  { name: 'Band external rotation', groups: ['Rotator cuff'], ...bodyweight, activityCode: '02024', minutesPerSet: 2 },
  // Core
  { name: 'Plank', groups: ['Core'], ...hold },
  { name: 'Side plank', groups: ['Core'], ...hold },
  { name: 'Dead bug', groups: ['Core'], ...bodyweight, activityCode: '02024', minutesPerSet: 2 },
  { name: 'Hanging knee raise', groups: ['Core'], ...bodyweight },
  // Grip and climbing
  { name: 'Dead hang', groups: ['Fingers & forearms'], ...hold },
  { name: 'Max hangs', groups: ['Fingers & forearms'], track: 'weighted', measure: 'seconds', bodyweight: true, activityCode: '02022', minutesPerSet: 3.5 },
  { name: "Farmer's carry", groups: ['Fingers & forearms', 'Core'], ...weights, measure: 'seconds' },
  { name: 'Reverse wrist curl', groups: ['Fingers & forearms'], ...weights, minutesPerSet: 2 },
  { name: 'Bouldering', groups: ['Fingers & forearms', 'Back & lats'], track: 'sets', ownEffort: true, activityCode: '15537', minutesPerSet: 90 },
])

export type StarterExerciseName = (typeof exercises)[number]['name']
export type StarterEasierName = NonNullable<(typeof exercises)[number]['easier']>

export const starterExercises: StarterExercise[] = exercises
