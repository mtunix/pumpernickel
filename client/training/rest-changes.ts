// What a change of the day shown does to the rest under way: a set logged starts one or ends it, one taken back ends
// its own, and so on. Which sets start one is rest.ts's to say; the rest itself is kept by rest-state.ts.
import type { RestTimer } from '../../shared/training/rest.ts'
import { restFor, startsRest } from './rest.ts'
import { getRest, setRest, startRest } from './rest-state.ts'
import type { Beeper } from './timer-hooks.ts'
import type { DayEntry, Exercise } from './types.ts'

/** The day a change is made on. */
export type RestDay = {
  date: string
  workoutDay: string // the day rests are for
  entries: DayEntry[] // as before the change
  exerciseOf: (exerciseId: number) => Exercise | undefined
}

const trackOf = (day: RestDay, exerciseId: number) => day.exerciseOf(exerciseId)?.track ?? 'sets' // (not loaded: as its card shows it)

/** After a change of the sets done: a set logged on the workout's day starts a rest or ends the one before, one taken back ends its own. */
export function restAfterSets(day: RestDay, set: { exerciseId: number; setsDone: number; byHangTimer: boolean }, timer: RestTimer, beeper: Beeper) {
  const { date, workoutDay, entries } = day
  const { exerciseId, setsDone } = set
  const entry = entries.find((entry) => entry.exerciseId === exerciseId)
  if (!entry) return
  if (setsDone < entry.setsDone) endRestOf(date, exerciseId)
  else if (timer !== 'off' && startsRest({ ...set, track: trackOf(day, exerciseId) }, { date, entries }, workoutDay)) {
    if (timer === 'sound') beeper.unlock()
    const seconds = restFor(day.exerciseOf(exerciseId), entry.reps)
    startRest({ exerciseId, date, seconds, usual: seconds })
    return getRest() // the one started, for endRestStarted
  } else if (date === workoutDay) setRest(null)
}

/** The set that started this rest was refused: it ends, unless a later set started another. */
export function endRestStarted(started: ReturnType<typeof restAfterSets>) {
  if (started && getRest()?.startedAt === started.startedAt) setRest(null)
}

/** Ends the rest under way if it is this exercise's, of this date. */
export function endRestOf(date: string, exerciseId: number) {
  const rest = getRest()
  if (rest?.exerciseId === exerciseId && rest.date === date) setRest(null)
}

/** Skipping an exercise ends the rest under way when nothing is left to rest for, as startsRest says. */
export function restAfterSkip(day: RestDay, skippedId: number) {
  const { date, workoutDay } = day
  const rest = getRest()
  if (rest?.date !== date) return
  const entries = day.entries.map((entry) => (entry.exerciseId === skippedId ? { ...entry, skipped: true } : entry))
  const { exerciseId } = rest
  const setsDone = entries.find((entry) => entry.exerciseId === exerciseId)?.setsDone ?? 0
  if (!startsRest({ exerciseId, setsDone, track: trackOf(day, exerciseId), byHangTimer: false }, { date, entries }, workoutDay)) setRest(null)
}
