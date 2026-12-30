// Starter plans: weekly plans for a new user, by exercise name (exercises.ts). Conservative, mainstream programming:
// mostly 2–3 sets in a range of reps, so most groups land near the low end of the 8–12 sets a week zone. Plain data,
// also imported by the client (the template cards of the wizard and of an empty Plan); in other languages through
// localStarter() (localized.ts).
import { type Equipment, equipment } from './equipment.ts'
import { type StarterExerciseName, starterExercises } from './exercises.ts'

/** minutes: a climbing session's, and only a climbing session has them (week.ts); else each set counts as the exercise's do. */
export type StarterEntry = { exercise: string; sets: string; reps: string; notes?: string; optional?: boolean; minutes?: number }

/** One training day: weekday 1 = Monday, a name for the preview ("Upper A"), its entries in order. */
export type StarterDay = { weekday: number; name: string; entries: StarterEntry[] }

export type StarterTemplate = {
  id: TemplateId
  name: string
  /** One line for the card: what it is and who it suits. How many days and what it needs, the card says by itself. */
  description: string
  /** No days: only the groups (and, if wanted, the library), the plan stays empty. */
  days: StarterDay[]
}

export const templateIds = ['full-body', 'upper-lower', 'bodyweight', 'calisthenics-basics', 'calisthenics', 'climber', 'climber-6-day', 'own'] as const
export type TemplateId = (typeof templateIds)[number]

export const isTemplateId = (value: unknown): value is TemplateId => templateIds.includes(value as TemplateId)

/** The templates as written, so the type checker knows their texts (each needs a translation, see de.ts). */
function templates<Name extends string, Description extends string, Day extends string, Note extends string, Reps extends string>(
  list: {
    id: TemplateId
    name: Name
    description: Description
    days: {
      weekday: number
      name: Day
      entries: { exercise: StarterExerciseName; sets: string; reps: Reps; notes?: Note; optional?: boolean; minutes?: number }[]
    }[]
  }[],
) {
  return list
}

/** A climbing session, the same in every plan; its days and its length are picked with the plan (week.ts). */
const session = { exercise: 'Bouldering', sets: '1', reps: '120 min', notes: 'Warm up on easy problems first', minutes: 120 } as const

/** Steps of the pull-up and the push-up on every day of the basics, so the next one takes their place on each. */
const hang = { exercise: 'Dead hang', sets: '3', reps: '18–30 s' } as const
const inclinePushUp = {
  exercise: 'Incline push-up',
  sets: '3',
  reps: '5–8',
  notes: 'The higher your hands, the easier: a table, a windowsill, the wall',
} as const

const list = templates([
  {
    id: 'full-body',
    name: 'Full body',
    description: 'The whole body each time, in a gym. A good start if you are new to it.',
    days: [
      {
        weekday: 1,
        name: 'Full body A',
        entries: [
          { exercise: 'Back squat', sets: '3', reps: '6–10' },
          { exercise: 'Bench press', sets: '3', reps: '6–10' },
          { exercise: 'Barbell row', sets: '3', reps: '8–12' },
          { exercise: 'Lateral raise', sets: '2', reps: '12–15' },
          { exercise: 'Plank', sets: '2', reps: '30–45 s' },
        ],
      },
      {
        weekday: 3,
        name: 'Full body B',
        entries: [
          { exercise: 'Romanian deadlift', sets: '3', reps: '8–10' },
          { exercise: 'Overhead press', sets: '3', reps: '6–10' },
          { exercise: 'Lat pulldown', sets: '3', reps: '8–12' },
          { exercise: 'Walking lunge', sets: '2', reps: '10–12', notes: 'Per leg' },
          { exercise: 'Biceps curl', sets: '2', reps: '10–15' },
        ],
      },
      {
        weekday: 5,
        name: 'Full body C',
        entries: [
          { exercise: 'Leg press', sets: '3', reps: '8–12' },
          { exercise: 'Incline dumbbell press', sets: '3', reps: '8–12' },
          { exercise: 'Seated cable row', sets: '3', reps: '8–12' },
          { exercise: 'Leg curl', sets: '3', reps: '10–15' },
          { exercise: 'Triceps pushdown', sets: '2', reps: '10–15' },
          { exercise: 'Standing calf raise', sets: '2', reps: '10–15' },
        ],
      },
    ],
  },
  {
    id: 'upper-lower',
    name: 'Upper / lower',
    description: 'In a gym: upper body and legs on days of their own, each twice a week. For more sets than fit into three days.',
    days: [
      {
        weekday: 1,
        name: 'Upper A',
        entries: [
          { exercise: 'Bench press', sets: '3', reps: '6–10' },
          { exercise: 'Barbell row', sets: '3', reps: '6–10' },
          { exercise: 'Dumbbell bench press', sets: '2', reps: '8–12' },
          { exercise: 'Lat pulldown', sets: '2', reps: '8–12' },
          { exercise: 'Biceps curl', sets: '2', reps: '10–15' },
          { exercise: 'Triceps pushdown', sets: '2', reps: '10–15' },
        ],
      },
      {
        weekday: 2,
        name: 'Lower A',
        entries: [
          { exercise: 'Back squat', sets: '3', reps: '6–10' },
          { exercise: 'Romanian deadlift', sets: '3', reps: '8–10' },
          { exercise: 'Leg curl', sets: '2', reps: '10–15' },
          { exercise: 'Standing calf raise', sets: '3', reps: '10–15' },
          { exercise: 'Plank', sets: '2', reps: '30–60 s' },
        ],
      },
      {
        weekday: 4,
        name: 'Upper B',
        entries: [
          { exercise: 'Overhead press', sets: '3', reps: '6–10' },
          { exercise: 'Incline dumbbell press', sets: '3', reps: '8–12' },
          { exercise: 'Seated cable row', sets: '3', reps: '8–12' },
          { exercise: 'Lateral raise', sets: '2', reps: '12–20' },
          { exercise: 'Face pull', sets: '2', reps: '12–15' },
          { exercise: 'Hammer curl', sets: '2', reps: '10–15' },
        ],
      },
      {
        weekday: 5,
        name: 'Lower B',
        entries: [
          { exercise: 'Deadlift', sets: '3', reps: '5' },
          { exercise: 'Leg press', sets: '3', reps: '8–12' },
          { exercise: 'Bulgarian split squat', sets: '2', reps: '8–12', notes: 'Per leg' },
          { exercise: 'Leg extension', sets: '2', reps: '10–15' },
          { exercise: 'Hanging knee raise', sets: '3', reps: '8–12' },
        ],
      },
    ],
  },
  {
    id: 'bodyweight',
    name: 'Bodyweight at home',
    description: 'The whole body with only a pull-up bar. Too hard? Finish each set with the easier variation.',
    days: [
      {
        weekday: 1,
        name: 'Home A',
        entries: [
          { exercise: 'Bodyweight squat', sets: '3', reps: '12–20' },
          { exercise: 'Push-up', sets: '3', reps: '5–15' },
          { exercise: 'Pull-up', sets: '3', reps: '3–8' },
          { exercise: 'Glute bridge', sets: '2', reps: '12–20' },
          { exercise: 'Plank', sets: '3', reps: '20–45 s' },
        ],
      },
      {
        weekday: 3,
        name: 'Home B',
        entries: [
          { exercise: 'Reverse lunge', sets: '3', reps: '8–12', notes: 'Per leg' },
          { exercise: 'Pike push-up', sets: '3', reps: '5–10' },
          { exercise: 'Chin-up', sets: '3', reps: '3–8' },
          { exercise: 'Single-leg calf raise', sets: '2', reps: '10–15', notes: 'Per leg' },
          { exercise: 'Hanging knee raise', sets: '2', reps: '6–12' },
        ],
      },
      {
        weekday: 5,
        name: 'Home C',
        entries: [
          { exercise: 'Split squat', sets: '3', reps: '8–12', notes: 'Per leg' },
          { exercise: 'Push-up', sets: '3', reps: '5–15' },
          { exercise: 'Pull-up', sets: '3', reps: '3–8' },
          { exercise: 'Sliding leg curl', sets: '3', reps: '6–12' },
          { exercise: 'Dead bug', sets: '2', reps: '8–12', notes: 'Per side' },
          { exercise: 'Dead hang', sets: '2', reps: '20–40 s', optional: true },
        ],
      },
    ],
  },
  {
    id: 'calisthenics-basics',
    name: 'Calisthenics basics',
    description:
      'From zero to your first pull-ups and push-ups, with only a pull-up bar. Follow both skills under More → Skills: they say when the next step is due.',
    days: [
      {
        weekday: 1,
        name: 'Basics A',
        entries: [
          hang,
          inclinePushUp,
          { exercise: 'Table row', sets: '3', reps: '6–12', notes: 'Or an inverted row under a low bar' },
          { exercise: 'Bodyweight squat', sets: '3', reps: '12–20' },
          { exercise: 'Reverse crunch', sets: '3', reps: '5–8' },
        ],
      },
      {
        weekday: 3,
        name: 'Basics B',
        entries: [
          hang,
          inclinePushUp,
          { exercise: 'Split squat', sets: '3', reps: '8–12', notes: 'Per leg' },
          { exercise: 'Glute bridge', sets: '3', reps: '8–12' },
          { exercise: 'Prone Y raise', sets: '2', reps: '8–12' },
          { exercise: 'Plank', sets: '3', reps: '20–45 s' },
        ],
      },
      {
        weekday: 5,
        name: 'Basics C',
        entries: [
          hang,
          inclinePushUp,
          { exercise: 'Table row', sets: '3', reps: '6–12', notes: 'Or an inverted row under a low bar' },
          { exercise: 'Bodyweight squat', sets: '3', reps: '12–20' },
          { exercise: 'Sliding leg curl', sets: '2', reps: '5–8' },
          { exercise: 'Reverse crunch', sets: '3', reps: '5–8' },
        ],
      },
    ],
  },
  {
    id: 'calisthenics',
    name: 'Calisthenics',
    description:
      'Pull-ups, dips and the first steps to the front lever and the handstand push-up. For five clean pull-ups and dips or more; follow both skills under More → Skills.',
    days: [
      {
        weekday: 1,
        name: 'Push A',
        entries: [
          { exercise: 'Pike push-up', sets: '3', reps: '5–8' },
          { exercise: 'Dip', sets: '3', reps: '5–10' },
          { exercise: 'Narrow push-up', sets: '3', reps: '8–15' },
          { exercise: 'Hollow hold', sets: '3', reps: '20–30 s' },
        ],
      },
      {
        weekday: 2,
        name: 'Pull & legs A',
        entries: [
          { exercise: 'Tuck front lever', sets: '3', reps: '9–15 s' },
          { exercise: 'Pull-up', sets: '3', reps: '4–8' },
          { exercise: 'Table row', sets: '3', reps: '8–12', notes: 'Or an inverted row under a low bar' },
          { exercise: 'Split squat', sets: '3', reps: '10–15', notes: 'Per leg' },
          { exercise: 'Sliding leg curl', sets: '3', reps: '6–12' },
        ],
      },
      {
        weekday: 4,
        name: 'Push B',
        entries: [
          { exercise: 'Wall walk', sets: '3', reps: '2–5', notes: 'Slowly, and only as close to the wall as feels safe', optional: true },
          { exercise: 'Pike push-up', sets: '3', reps: '5–8' },
          { exercise: 'Dip', sets: '3', reps: '5–10' },
          { exercise: 'Push-up', sets: '2', reps: '10–20' },
          { exercise: 'Tuck L-sit', sets: '3', reps: '10–20 s' },
        ],
      },
      {
        weekday: 5,
        name: 'Pull & legs B',
        entries: [
          { exercise: 'Tuck front lever', sets: '3', reps: '9–15 s' },
          { exercise: 'Chin-up', sets: '3', reps: '4–8' },
          { exercise: 'Box pistol', sets: '3', reps: '6–10', notes: 'Per leg' },
          { exercise: 'Single-leg glute bridge', sets: '2', reps: '8–15', notes: 'Per leg' },
          { exercise: 'Single-leg calf raise', sets: '3', reps: '10–15', notes: 'Per leg' },
        ],
      },
    ],
  },
  {
    id: 'climber',
    name: 'Climber',
    description: 'Bouldering twice, finger strength once, and the muscles climbing leaves out.',
    days: [
      {
        weekday: 1,
        name: 'Bouldering',
        entries: [session],
      },
      {
        weekday: 3,
        name: 'Fingers & push',
        entries: [
          {
            exercise: 'Max hangs',
            sets: '5',
            reps: '10 s, 3 min rest',
            notes: 'After a warm-up, on an edge you could hold for about 13 s. Skip it in your first year of climbing.',
            optional: true,
          },
          { exercise: 'Push-up', sets: '3', reps: '8–15' },
          { exercise: 'Band external rotation', sets: '2', reps: '12–15' },
          { exercise: 'Reverse wrist curl', sets: '2', reps: '15–20' },
          { exercise: 'Hanging knee raise', sets: '3', reps: '8–12' },
        ],
      },
      {
        weekday: 5,
        name: 'Bouldering',
        entries: [session],
      },
      {
        weekday: 6,
        name: 'Legs, push & core',
        entries: [
          { exercise: 'Goblet squat', sets: '3', reps: '8–12' },
          { exercise: 'Dumbbell Romanian deadlift', sets: '3', reps: '8–12' },
          { exercise: 'Dumbbell shoulder press', sets: '3', reps: '8–12' },
          { exercise: 'Band face pull', sets: '2', reps: '12–15' },
          { exercise: 'Side plank', sets: '2', reps: '20–40 s', notes: 'Per side' },
          { exercise: 'Dead bug', sets: '2', reps: '8–12', notes: 'Per side' },
        ],
      },
    ],
  },
  {
    id: 'climber-6-day',
    name: 'Climber, 6 days',
    description:
      'Bouldering three times, with heavy strength in short blocks around it. For after some years of climbing: max hangs, pistol squats and weighted pull-ups.',
    days: [
      {
        weekday: 1,
        name: 'Push & legs',
        entries: [
          { exercise: 'Narrow push-up', sets: '4', reps: '10–15' },
          { exercise: 'Bulgarian split squat', sets: '4', reps: '4–8', notes: 'Per leg' },
          {
            exercise: 'Light hangs',
            sets: '1',
            reps: '~10 min, 10 s on / 20 s off',
            notes: 'Easy: the fingers should feel fresh afterwards',
            optional: true,
          },
        ],
      },
      {
        weekday: 2,
        name: 'Shoulders & calves',
        entries: [
          { exercise: 'Pike push-up', sets: '4', reps: '4–8', notes: 'Alternate with the calf raises' },
          { exercise: 'Single-leg calf raise', sets: '4', reps: '8–12', notes: 'Per leg' },
          { exercise: 'Band external rotation', sets: '1–2', reps: '12–15', notes: 'Light: to warm up the shoulders, not to tire them' },
          session,
        ],
      },
      {
        weekday: 3,
        name: 'Dips & pistols',
        entries: [
          { exercise: 'Dip', sets: '4', reps: '4–8', notes: 'Alternate with the pistol squats' },
          { exercise: 'Pistol squat', sets: '4', reps: '4–8', notes: 'Per leg' },
          { exercise: 'Single-leg calf raise', sets: '3–4', reps: '8–12', notes: 'Per leg', optional: true },
          { exercise: 'Light hangs', sets: '1', reps: '~10 min, 10 s on / 20 s off', notes: 'Easy: the fingers should feel fresh afterwards' },
        ],
      },
      {
        weekday: 4,
        name: 'Core',
        entries: [
          { exercise: 'Hollow hold', sets: '4', reps: '20–40 s', notes: 'Stop 5–10 s before your form breaks' },
          { exercise: 'Side plank hip dip', sets: '4', reps: '8–15', notes: 'Per side' },
          { exercise: 'Band external rotation', sets: '1–2', reps: '12–15', notes: 'Light: to warm up the shoulders, not to tire them' },
          session,
        ],
      },
      {
        weekday: 5,
        name: 'Max hangs, pull & press',
        entries: [
          {
            exercise: 'Max hangs',
            sets: '5–6',
            reps: '10 s, 3 min rest',
            notes: 'First, after a warm-up: half crimp on a 20 mm edge, with a weight you could hold for about 13 s',
          },
          { exercise: 'Weighted pull-up', sets: '4', reps: '4–8', notes: 'Alternate with the press; 3 sets when the grip is tired' },
          { exercise: 'Overhead press', sets: '4', reps: '5–8' },
        ],
      },
      {
        weekday: 7,
        name: 'Hamstrings & rotator cuff',
        entries: [
          { exercise: 'Single-leg Romanian deadlift', sets: '4', reps: '6–8', notes: 'Per leg; alternate with the band rotations' },
          { exercise: 'Band external rotation', sets: '4', reps: '12–15' },
          session,
        ],
      },
    ],
  },
  {
    id: 'own',
    name: 'Build my own',
    description: 'Only the muscle groups: you add your exercises and days yourself.',
    days: [],
  },
])

type Template = (typeof list)[number]
type Entry = Template['days'][number]['entries'][number]
/** The texts of the templates: names, descriptions, day names and entry notes. */
export type StarterTemplateText = Template['name'] | Template['description'] | Template['days'][number]['name'] | NonNullable<Entry['notes']>
/** What the entries plan as reps ("8–12", "30–45 s", "10 s, 3 min rest"). */
export type StarterReps = Entry['reps']

export const starterTemplates: StarterTemplate[] = list

const needsOf = new Map<string, Equipment[]>(starterExercises.map(({ name, needs }) => [name, needs]))
const equipmentById = new Map(
  starterTemplates.map(({ id, days }) => {
    const needed = new Set(days.flatMap((day) => day.entries.flatMap((entry) => needsOf.get(entry.exercise)!)))
    return [id, equipment.filter((one) => needed.has(one))]
  }),
)

/** All the equipment a template's exercises need, in the list's order; the same in every language. */
export const equipmentOf = ({ id }: Pick<StarterTemplate, 'id'>): Equipment[] => equipmentById.get(id)!
