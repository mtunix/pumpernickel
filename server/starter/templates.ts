// Starter plans: weekly plans for a new user, by exercise name (exercises.ts). Conservative, mainstream programming:
// mostly 2–3 sets in a range of reps, so most groups land near the low end of the 8–12 sets a week zone. Plain data,
// also imported by the client (the template cards of the wizard and of an empty Plan); in other languages through
// localStarter() (localized.ts).
import type { StarterExerciseName } from './exercises.ts'

export type StarterEntry = { exercise: string; sets: string; reps: string; notes?: string; optional?: boolean }

/** One training day: weekday 1 = Monday, a name for the preview ("Upper A"), its entries in order. */
export type StarterDay = { weekday: number; name: string; entries: StarterEntry[] }

export type StarterTemplate = {
  id: TemplateId
  name: string
  /** One line for the card: what it needs and who it suits. */
  description: string
  /** No days: only the groups (and, if wanted, the library), the plan stays empty. */
  days: StarterDay[]
}

export const templateIds = ['full-body', 'upper-lower', 'bodyweight', 'climber', 'own'] as const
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
      entries: { exercise: StarterExerciseName; sets: string; reps: Reps; notes?: Note; optional?: boolean }[]
    }[]
  }[],
) {
  return list
}

const list = templates([
  {
    id: 'full-body',
    name: 'Full body',
    description: '3 days a week in a gym. A good start: every group twice or three times a week.',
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
          { exercise: 'Hip thrust', sets: '2', reps: '8–12' },
          { exercise: 'Triceps pushdown', sets: '2', reps: '10–15' },
          { exercise: 'Standing calf raise', sets: '2', reps: '10–15', optional: true },
        ],
      },
    ],
  },
  {
    id: 'upper-lower',
    name: 'Upper / lower',
    description: '4 days a week in a gym: upper body and legs on their own days, each twice a week.',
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
    description: '3 days a week, only a pull-up bar. Too hard? Finish each set with the easier variation.',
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
          { exercise: 'Dead bug', sets: '2', reps: '8–12', notes: 'Per side' },
          { exercise: 'Dead hang', sets: '2', reps: '20–40 s', optional: true },
        ],
      },
    ],
  },
  {
    id: 'climber',
    name: 'Climber',
    description: 'Bouldering twice a week, finger strength once, and the muscles climbing leaves out.',
    days: [
      {
        weekday: 1,
        name: 'Bouldering',
        entries: [{ exercise: 'Bouldering', sets: '1', reps: '60–90 min', notes: 'Warm up on easy problems first' }],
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
        entries: [{ exercise: 'Bouldering', sets: '1', reps: '60–90 min', notes: 'Warm up on easy problems first' }],
      },
      {
        weekday: 6,
        name: 'Legs, push & core',
        entries: [
          { exercise: 'Goblet squat', sets: '3', reps: '8–12' },
          { exercise: 'Dumbbell shoulder press', sets: '3', reps: '8–12' },
          { exercise: 'Face pull', sets: '2', reps: '12–15' },
          { exercise: 'Side plank', sets: '2', reps: '20–40 s', notes: 'Per side' },
          { exercise: 'Dead bug', sets: '2', reps: '8–12', notes: 'Per side' },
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
