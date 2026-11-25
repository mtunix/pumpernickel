// Shapes of the API's JSON (see server/training/).
import type { SetDetail, SetValues } from '../server/training/rules.ts'

export type { SetDetail, SetValues }

export type Group = { id: number; name: string }

export type Exercise = {
  id: number
  name: string
  groupIds: number[]
  measure: 'reps' | 'seconds' // what the reps field of set details counts
  track: Track
  easier: string | null // the easier variation each set ends with ("Box pistols"), its reps noted too; null = none
  archived: boolean // hidden from plan and pickers, history kept
}

/** What Today asks for per done set: just the count, the reps (or seconds, see measure), or those and the kg. */
export type Track = 'sets' | 'amount' | 'weighted'

export type PlanEntry = {
  id: number
  weekday: number // 1 = Monday ... 7 = Sunday
  exerciseId: number
  sets: string
  reps: string
  notes: string
  optional: boolean
}

// extra: added to just this date, not part of the plan
export type DayEntry = Omit<PlanEntry, 'id' | 'weekday'> & {
  name: string
  setsDone: number
  extra: boolean
  skipped: boolean // left out on purpose on this date
  details: SetDetail[] // only the done sets that have reps or weight noted
  previous: { date: string; details: SetDetail[] } | null // the last earlier session with details
  best?: (SetValues & { date: string }) | null // the personal record before this date (missing on an extra added offline)
}

export type Day = { date: string; entries: DayEntry[]; note: string }

export type Week = {
  start: string
  end: string
  groups: (Group & { setsDone: number; setsPlanned: number })[] // setsPlanned: still to come this week
}


export type History = {
  weeks: { start: string; end: string; groups: (Group & { setsDone: number })[] }[]
  trainingDays: { date: string; setsDone: number }[]
}

export type Session = { date: string; setsDone: number; details: SetDetail[] }

/** Something reached, entered by hand: a set of an exercise (e.g. a max from before the app) or just a note. */
export type Milestone = { id: number; date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** How the record of an exercise went up: each day's best that beat everything before (the last is the record). */
export type ExerciseRecord = {
  exerciseId: number
  name: string
  steps: (SetValues & { date: string; milestoneId: number | null })[]
}
