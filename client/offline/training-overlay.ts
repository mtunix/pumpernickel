// What the training changes waiting to be sent (writes.ts) do to the exercises of their day. A change is told once, in the
// words of OnDay, and does the same in each of the three answers it shows in: the Training day, the days its week is
// counted from, and what the energy counts "From training" from. They hold different facts: the week only the
// exercises with a set done or to come, the energy only those that count as an activity, and both say what one is
// swapped in for only where it takes something over.
import type { TrainingInputs } from '../../shared/activities/from-training.ts'
import type { ClimbSession } from '../../shared/training/climbs.ts'
import type { Asked } from '../../shared/training/instead.ts'
import { detailsWithin } from '../../shared/training/rules.ts'
import type { WeekSources } from '../../shared/training/week.ts'
import type { Day, DayEntry } from '../training/types.ts'

export const nothingAsked: Asked = { sets: '', reps: '', optional: false }

/** What each answer has of an exercise; the Training day has two of one planned twice that day. */
type Row = { exerciseId: number; setsDone: number; skipped: boolean }

type Change = (session: ClimbSession) => ClimbSession

/** An answer's exercises of one day, and how it holds what a change says of them. */
type Answer<R extends Row> = {
  rows: () => R[]
  isPlanned: (row: R) => boolean // by an entry of its own: it takes over nothing
  insteadOf: (row: R) => number | undefined
  tellsAll: boolean // insteadOf is told of every one swapped in, also of one that takes over nothing
  add: (exerciseId: number) => void // as an extra, without a set
  setSession: (row: R, change: Change) => void
  takeOver: (row: R, asked: Asked, insteadOf?: number) => void // no insteadOf: it stands in for none any more
  leave?: (exerciseId: number) => void // taken out: what else goes
}

/** What can happen to the exercises of a day, as the server does it (server/training/log.ts, swaps.ts). */
export type OnDay = ReturnType<typeof onDay>

function onDay<R extends Row>({ rows, isPlanned, insteadOf, tellsAll, add, setSession, takeOver, leave }: Answer<R>) {
  const of = (exerciseId: number) => rows().filter((row) => row.exerciseId === exerciseId)
  const put = (exerciseId: number) => of(exerciseId).length > 0 || add(exerciseId)
  /** What was swapped in for it stands in for none any more: it is to do again, or another is swapped in. */
  const endSwap = (exerciseId: number) => rows().forEach((row) => insteadOf(row) === exerciseId && takeOver(row, nothingAsked))
  return {
    put,
    endSwap,
    setsDone: (exerciseId: number) => of(exerciseId)[0]?.setsDone ?? 0,
    /** Changes its sets done, and a session's boulders with them; one not on the day is put on it when that gives it a set. */
    log(exerciseId: number, change: Change) {
      if (change({ setsDone: 0, climbs: [] }).setsDone > 0) put(exerciseId)
      for (const row of of(exerciseId)) setSession(row, change)
    },
    /** Takes what is logged of it off the day, an extra altogether. */
    takeOut(exerciseId: number) {
      for (const row of of(exerciseId)) {
        setSession(row, () => ({ setsDone: 0, climbs: [] }))
        if (!isPlanned(row)) takeOver(row, nothingAsked)
      }
      leave?.(exerciseId)
    },
    setSkipped(exerciseId: number, skipped: boolean) {
      for (const row of of(exerciseId)) row.skipped = skipped
    },
    /** Puts insteadId on the day in the place of exerciseId, and of no other: it stands in for the last it was swapped in for. */
    swapIn(exerciseId: number, insteadId: number, asked: Asked) {
      endSwap(exerciseId)
      put(insteadId)
      for (const row of of(insteadId)) if (!isPlanned(row)) takeOver(row, asked, exerciseId)
    },
    /** Whether insteadId is swapped in for exerciseId; where the answer doesn't tell: yes, as it was asked to be undone. */
    isSwappedIn(exerciseId: number, insteadId: number) {
      const [told] = of(insteadId).map(insteadOf)
      return told === undefined ? !tellsAll : told === exerciseId
    },
  }
}

/** The exercises of the Training day; name: what an extra that isn't on it as it was read is called. */
export const onTrainingDay = (day: Day, name: string) =>
  onDay<DayEntry>({
    rows: () => day.entries,
    isPlanned: (entry) => !entry.extra,
    insteadOf: (entry) => entry.insteadOf,
    tellsAll: true,
    add: (exerciseId) =>
      day.entries.push({ exerciseId, name, ...nothingAsked, notes: '', setsDone: 0, extra: true, skipped: false, details: [], previous: null }),
    // Without climbs when it has none, as the server sends it.
    setSession(entry, change) {
      const { setsDone, climbs } = change({ setsDone: entry.setsDone, climbs: entry.climbs ?? [] })
      Object.assign(entry, { setsDone, details: detailsWithin(entry.details, setsDone) })
      if (climbs.length) entry.climbs = climbs
      else delete entry.climbs
    },
    // One swapped in comes after the planned one.
    takeOver(entry, asked, insteadOf) {
      const planned = day.entries.find((other) => other.exerciseId === insteadOf)
      Object.assign(entry, asked, { insteadOf: planned && insteadOf })
      if (planned) day.entries = day.entries.filter((other) => other !== entry).flatMap((other) => (other === planned ? [other, entry] : [other]))
    },
    // Its own effort goes with it, as on the server; 0, the rest's, is no exercise's.
    leave(exerciseId) {
      day.entries = day.entries.filter((entry) => entry.exerciseId !== exerciseId || !entry.extra)
      day.efforts = (day.efforts ?? []).filter((effort) => effort.exerciseId === 0 || effort.exerciseId !== exerciseId)
    },
  })

/** The exercises of a date in what its week is counted from, which has them take over required sets only. */
export const onWeekDay = ({ days }: WeekSources, date: string) =>
  onDay({
    rows: () => days.filter((day) => day.date === date),
    isPlanned: (day) => day.planned.length > 0,
    insteadOf: (day) => day.insteadOf,
    tellsAll: false,
    add: (exerciseId) => days.push({ date, exerciseId, planned: [], setsDone: 0, skipped: false }),
    setSession: (day, change) => (day.setsDone = change({ setsDone: day.setsDone, climbs: [] }).setsDone),
    takeOver(day, { sets, optional }, insteadOf) {
      if (sets && !optional) day.insteadOf = insteadOf
      else delete day.insteadOf
    },
    leave(exerciseId) {
      const left = days.findIndex((day) => day.date === date && day.exerciseId === exerciseId && !day.planned.length)
      if (left !== -1) days.splice(left, 1)
    },
  })

/** The exercises in what the energy counts the day's training from: every one that counts as an activity, so none is added. */
export const onEnergyDay = ({ sources }: TrainingInputs) =>
  onDay({
    rows: () => sources,
    isPlanned: ({ plan }) => !!plan && plan.insteadOf === undefined,
    insteadOf: ({ plan }) => plan?.insteadOf,
    tellsAll: false,
    add: () => {},
    setSession: (source, change) => (source.setsDone = change({ setsDone: source.setsDone, climbs: [] }).setsDone),
    takeOver: (source, { sets, optional }, insteadOf) => (source.plan = sets ? { sets, minutes: null, optional, insteadOf } : null),
  })
