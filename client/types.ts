// Shapes of the API's JSON (see server/app.ts).

export type Group = { id: number; name: string }

export type Exercise = {
  id: number
  name: string
  groupIds: number[]
  measure: 'reps' | 'seconds' // what the reps field of set details counts
  archived: boolean // hidden from plan and pickers, history kept
}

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
}

export type Day = { date: string; entries: DayEntry[]; note: string }

export type Week = {
  start: string
  end: string
  groups: (Group & { setsDone: number; setsPlanned: number })[] // setsPlanned: still to come this week
}

export type SetDetail = { setNumber: number; reps: number | null; weightKg: number | null }

export type History = {
  weeks: { start: string; end: string; groups: (Group & { setsDone: number })[] }[]
  trainingDays: { date: string; setsDone: number }[]
}

export type Session = { date: string; setsDone: number; details: SetDetail[] }
