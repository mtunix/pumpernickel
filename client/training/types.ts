// Shapes of the API's JSON (see server/training/).
import type { SetDetail, Setting, SetValues, Timer, Track } from '../../shared/training/rules.ts'
import type { ClimbedBefore, Climbs } from '../../shared/training/climbs.ts'
import type { DaySkill } from '../../shared/training/skills/standing.ts'
import type { DayStall } from '../../shared/training/stall.ts'
import type { Equipment } from '../../shared/training/starter/equipment.ts'
import type { GroupWeek, WeekSources } from '../../shared/training/week.ts'

export type { SetDetail, Setting, SetValues, Timer, Track }

export type Group = { id: number; name: string }

export type Exercise = {
  id: number
  name: string
  groupIds: number[]
  secondaryGroupIds?: number[] // those of groupIds that only help, never all (missing in a list saved on the phone before)
  measure: 'reps' | 'seconds' // what the reps field of set details counts
  track: Track // what Today asks for per done set
  assisted?: boolean // with track bands: they help, less is harder (missing in a list saved on the phone before)
  easier: string | null // the easier variation each set ends with ("Box pistols"), its reps noted too; null = none
  archived: boolean // hidden from plan and pickers, history kept
  used?: boolean // false: nothing is logged with it, so it can be deleted, not only archived (missing in a list saved on the phone before)
  bodyweight: boolean // its kg are added to body weight (pull-ups, hangs): sets also show as % of body weight
  ownEffort: boolean // its own effort (RPE) per day, apart from the rest of the day (bouldering)
  timer: Timer | null // the hang timer's settings; null = from the plan's reps
  setting: Setting | null // what makes it harder without kg (feet closer), noted per day; null = none
  restSeconds?: number | null // the rest timer's length after a set; null = the plan's, else 2 min (missing in a list saved on the phone before)
  countsReps: boolean // held exercises (measure seconds): each set also notes the reps done in that time (hip dips)
  libraryId?: string | null // the library exercise it is (starter/exercises.ts); null: your own (missing in a list saved on the phone before)
  equipment?: Equipment[] | null // all it needs; null: not said (missing in a list saved on the phone before)
}

/** A plan applies from startsOn until endsOn (the day before the next one starts; null: still going). */
export type Plan = {
  id: number
  startsOn: string
  endsOn: string | null
  note: string
}

/**
 * A holiday: a week of its own from startsOn to endsOn (both included) instead of the usual plan; its id is its plan's.
 * apart: the exercises it keeps apart from the usual progression (ids). equipment: what there is; null: your usual kit
 * (missing in one saved on the phone before).
 */
export type Holiday = { id: number; startsOn: string; endsOn: string; note: string; apart: number[]; equipment?: Equipment[] | null }

export type PlanEntry = {
  id: number
  weekday: number // 1 = Monday ... 7 = Sunday
  exerciseId: number
  sets: string
  reps: string
  notes: string
  optional: boolean
  minutes: number | null // in all, as activity; null: sets × the exercise's minutes per set
  apart: boolean // its plan, a holiday's, keeps its exercise apart (not sent with the entry: /api/holidays/:id/apart)
}

// extra: added to just this date, not part of the plan (one swapped in too)
export type DayEntry = Omit<PlanEntry, 'id' | 'weekday' | 'minutes' | 'apart'> & {
  name: string
  // a session kept apart from the usual progression (its holiday keeps its exercise apart; missing on an extra added
  // offline, and in a day saved on the phone before holidays)
  apart?: boolean
  setsDone: number
  extra: boolean
  skipped: boolean // left out on purpose on this date
  insteadOf?: number // swapped in for this exercise, skipped on this date: sets and reps are what it takes over (missing: for none)
  details: SetDetail[] // only the done sets that have reps or weight noted
  // the setting's value on this date and the day it was set (null: none yet; missing on an extra added offline)
  setting?: { value: number; since: string } | null
  // the last earlier session with details, its effort (null: none given), body weight and setting then (missing offline)
  previous: { date: string; details: SetDetail[]; rpe?: number | null; bodyKg?: number | null; setting?: number | null } | null
  // the personal record before this date (missing on an extra added offline), with the body weight and setting then
  best?: (SetValues & { date: string; bodyKg?: number | null; setting?: number | null }) | null
  climbs?: Climbs[] // the boulders of the session, by colour id (missing without any)
  // no progress in the last sessions before this date (null: none; missing on an extra added offline, and in a day saved
  // on the phone before the app looked for it)
  stall?: (Omit<DayStall, 'holding'> & Partial<Pick<DayStall, 'holding'>>) | null // (holding: missing in a day saved before the app said so)
  // the lighter week after a stall: the kg to use (null: without any), those to go back to once it is over (null: none;
  // missing as stall is)
  lighterWeek?: { kg: number | null; over: boolean } | null
  // how it stands as a step of a skill followed (missing when it is none, on an extra added offline, and in a day saved
  // on the phone before there were skills; whether its goal is reached and what is next: missing in one saved before that)
  skill?: Omit<DaySkill, 'goalReached' | 'next'> & Partial<Pick<DaySkill, 'goalReached' | 'next'>>
}

/** How hard a day felt, session RPE 1–10: exerciseId 0 is all exercises without an effort of their own. */
export type Effort = { exerciseId: number; rpe: number }

// holiday: the holiday the date lies in (null: none; missing in a day saved on the phone before holidays)
// climbedBefore: the last session's gym and the hardest colours before the date (missing: nothing climbed before it)
export type Day = {
  date: string
  entries: DayEntry[]
  note: string
  efforts: Effort[]
  bodyKg: number | null
  holiday?: Holiday | null
  climbedBefore?: ClimbedBefore
}

export type Week = {
  start: string
  end: string
  groups: GroupWeek[]
  sources?: WeekSources // what groups is counted from (missing in a week saved on the phone before it had them)
}

export type History = {
  weeks: { start: string; end: string; groups: (Group & { setsDone: number })[] }[]
  trainingDays: { date: string; setsDone: number; efforts: Effort[] }[]
}

export type Session = {
  date: string
  setsDone: number
  details: SetDetail[]
  rpe: number | null
  bodyKg: number | null
  setting: number | null
  climbs?: Climbs[] // the boulders of the session, by colour id (missing without any)
}

/** Last week's training in Monday's check-in (server/training/review.ts). */
export type TrainingReview = {
  days: { done: number; planned: number } // with sets done; planned (a required exercise, not skipped)
  groups: GroupWeek[]
  bests: (SetValues & { exerciseId: number; name: string; setting: number | null })[] // the records that went up
  stalled: { exerciseId: number; name: string; sessions: number; since: string }[]
  weaker: boolean // a best set below that of the four weeks before
}

/** Something reached, entered by hand: a set of an exercise (e.g. a max from before the app) or just a note. */
export type Milestone = { id: number; date: string; exerciseId: number | null; reps: number | null; weightKg: number | null; note: string }

/** How the record of an exercise went up: each day's best that beat everything before (the last is the record). */
export type ExerciseRecord = {
  exerciseId: number
  name: string
  steps: (SetValues & { date: string; milestoneId: number | null; setting: number | null; bodyKg: number | null })[]
}
