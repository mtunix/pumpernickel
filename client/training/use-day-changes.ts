import { useEffect, useRef } from 'react'
import { api } from '../common/api.ts'
import { useOnClosing } from '../common/on-closing.ts'
import { usePageData } from '../common/page-data.ts'
import { sameActivePerson } from '../common/person.ts'
import { useT } from '../i18n/index.ts'
import { pendingWrites } from '../offline/queue.ts'
import { getStatus } from '../offline/status.ts'
import { type PendingWrite, writes } from '../offline/writes.ts'
import { weekOf } from '../../shared/dates.ts'
import type { Climbs } from '../../shared/training/climbs.ts'
import type { SetValues } from '../../shared/training/rules.ts'
import { endRestOf, endRestStarted, restAfterSets, restAfterSkip, type RestDay } from './rest-changes.ts'
import { setRest, useRestTimer } from './rest-state.ts'
import { forgetSwap, rememberSwap } from './swapped.ts'
import type { Beeper } from './timer-hooks.ts'
import type { Day, DayEntry, Exercise, SetDetail, Week } from './types.ts'

/** Runs what is given when the page comes to the front again. */
function useOnVisible(run: () => void) {
  const latest = useRef(run)
  latest.current = run
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && latest.current()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])
}

/** A change and the one that takes it back. */
type TakenBack = { change: PendingWrite; back: PendingWrite }

/**
 * The day shown on the Training screen and its week, and every change of that day: what it sends, in which order, what
 * it does to the rest under way, and what is taken back when it is refused. Which card is open is the page's.
 */
export function useDayChanges({
  date,
  today,
  workoutDay,
  exerciseOf,
  beeper,
  onError,
  onBack,
}: {
  date: string
  today: string
  workoutDay: string // the day rests are for
  exerciseOf: (exerciseId: number) => Exercise | undefined
  beeper: Beeper // for the rest a set starts
  onError: (message: string) => void // '': forgets the last one
  onBack: (exerciseId: number) => void // skipping, swapping or removing it was refused: it is as it was before
}) {
  const t = useT()
  const restTimer = useRestTimer()

  // The day's changes are shown at once and sent through the queue (offline/queue.ts), one after another, so a quick
  // second tap can never be overtaken by the first; without a connection they wait on the phone, in the same order.
  // The day is read after the changes still being sent (typed reps first), so it never shows a day without them.
  const day = usePageData<Day>(`/api/days/${date}`, { beforeRead: () => flushDetails() })
  // Asked for by its Monday: another day of the same week keeps the week shown instead of loading it again.
  const week = usePageData<Week>(`/api/weeks/${weekOf(date).start}?from=${today}`)
  const shownDay = day.data
  const restDay: RestDay | undefined = shownDay && { date, workoutDay, entries: shownDay.entries, exerciseOf }

  // Back on the page: what Claude or another device logged meanwhile is loaded, since a tap on a boulder's count sends
  // the whole row. Only from the server: without a network the answer is the one saved when the day was last loaded,
  // without what was logged here since. Changes still waiting load the day themselves once they are sent.
  useOnVisible(async () => {
    const url = `/api/days/${date}`
    const waiting = () => pendingDetails.current.size > 0 || pendingWrites().some((write) => write.url.startsWith(`${url}/`))
    if (waiting()) return
    const answered = await api.get(url).then(
      () => !getStatus().stale,
      () => false,
    )
    if (!answered || waiting()) return
    day.reload()
    week.reload()
  })

  /**
   * Sends a change of the day: shown at once (a change, PendingWrite) or once the server has it (a promise, through
   * the day's reload). A refused one says so and loads the day and the week again. Answers whether it went through.
   * What an earlier one said goes when the person changes something next, not when another of the same tap goes through
   * (a set and its reps are two). typed: reps sent a while after they were typed.
   */
  function send(change: PendingWrite | Promise<unknown>, { reload = false, afterwards = () => {}, refused = () => {}, typed = false } = {}) {
    if (!typed) onError('')
    return day.save(change, { reload }).then((saved) => {
      if (saved) afterwards()
      else {
        onError(t.training.saveFailed)
        refused()
        week.reload()
      }
      return saved
    })
  }

  /** Sets done; with values, the new last set's reps/kg (or bands) too (logging a set of an exercise that tracks them). */
  function changeSetsDone(exerciseId: number, setsDone: number, values?: SetValues, byHangTimer = false) {
    const started = restDay && restAfterSets(restDay, { exerciseId, setsDone, byHangTimer }, restTimer, beeper)
    flushDetails() // typed reps of a set that is now taken back reach the server first, so they go with it
    const refused = () => endRestStarted(started) // (the set is not there any more, nor its rest)
    send(writes.sets({ date, exerciseId }, setsDone), { afterwards: week.reload, refused })
    if (values && (values.reps !== null || values.weightKg !== null || values.easierReps !== null || values.timedReps !== null || values.bands?.length))
      send(writes.setDetail({ date, exerciseId, setNumber: setsDone }, values))
  }

  // Reps and kg are saved while typing: a moment after the last key, at once when the field is left, the day changes
  // or the page closes or goes to the background. Shown right away, so closing and opening a card shows them.
  const pendingDetails = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>())

  function flushDetails() {
    for (const { timer, run } of [...pendingDetails.current.values()]) {
      clearTimeout(timer)
      run()
    }
  }

  useEffect(() => {
    onError('') // (the day before's)
    return flushDetails
  }, [date])
  useOnClosing(flushDetails)

  function changeDetail(exerciseId: number, detail: SetDetail) {
    const key = `${exerciseId}/${detail.setNumber}`
    const values = { reps: detail.reps, weightKg: detail.weightKg, easierReps: detail.easierReps, timedReps: detail.timedReps, bands: detail.bands ?? null }
    const write = writes.setDetail({ date, exerciseId, setNumber: detail.setNumber }, values)
    day.show(write)
    clearTimeout(pendingDetails.current.get(key)?.timer)
    const stillTheirs = sameActivePerson()
    const run = () => {
      pendingDetails.current.delete(key)
      if (stillTheirs()) send(write, { typed: true }) // (someone else uses the app by now: it would be sent as theirs)
    }
    pendingDetails.current.set(key, { timer: setTimeout(run, 800), run })
  }

  /** The boulders of one colour in a session; the first ones log it, which ends a rest under way, as every session does. */
  function changeClimbs(entry: DayEntry, row: Climbs) {
    if (entry.setsDone < 1 && date === workoutDay) setRest(null)
    send(writes.climbs({ date, exerciseId: entry.exerciseId }, row), { afterwards: entry.setsDone < 1 ? week.reload : undefined })
  }

  /**
   * An extra is a log entry for this date only: it never touches the plan. Online it shows once the server has it (it
   * comes with the plan's targets), offline at once, with its name.
   */
  function addExtra(exercise: Exercise) {
    send(api.send(writes.addExtra({ date, exerciseId: exercise.id }, exercise.name)), { reload: true })
  }

  /** Takes an extra off the day, with the sets its card has shown (and asked about), never with others. */
  function removeExtra({ exerciseId, setsDone }: DayEntry) {
    endRestOf(date, exerciseId)
    const at = { date, exerciseId }
    const refused = swapForgotten(exerciseId)
    send(api.send(setsDone ? writes.sets(at, null) : writes.removeExtra(at)), { reload: true, afterwards: week.reload, refused })
  }

  function setSkipped(exerciseId: number, skipped: boolean) {
    if (skipped && restDay) restAfterSkip(restDay, exerciseId)
    send(writes.skip({ date, exerciseId }, skipped), { afterwards: week.reload, refused: swapForgotten(exerciseId) })
  }

  /** Forgets the swap an exercise is part of, as it is taken back; answers what to do when that is refused. */
  function swapForgotten(exerciseId: number) {
    const swap = forgetSwap(date, exerciseId)
    return () => {
      if (swap) rememberSwap(swap)
      onBack(exerciseId)
    }
  }

  /**
   * Another exercise instead of a planned one, for this day: it is skipped and the other added as an extra, two changes
   * shown at once. Either refused, neither stays. undoSwap takes both back. The sets logged already stay.
   */
  function swap(exerciseId: number, instead: Exercise) {
    const added = { date, exerciseId: instead.id }
    const planned = { date, exerciseId }
    rememberSwap({ date, exerciseId, instead: instead.id })
    sendBoth(
      { change: writes.addExtra(added, instead.name), back: writes.removeExtra(added) },
      { change: writes.skip(planned, true), back: writes.skip(planned, false) },
      () => void forgetSwap(date, exerciseId),
    )
  }

  /** Takes a swap back: the one swapped in (without sets, swapped.ts) goes, the planned one is to do again. */
  function undoSwap(exerciseId: number, insteadId: number) {
    const planned = { date, exerciseId }
    const added = { date, exerciseId: insteadId }
    sendBoth(
      { change: writes.removeExtra(added), back: writes.addExtra(added, exerciseOf(insteadId)?.name) },
      { change: writes.skip(planned, false), back: writes.skip(planned, true) },
      swapForgotten(exerciseId),
    )
  }

  /**
   * Two changes of the day shown at once, both or neither: with one refused, the other is taken back. Both are handed to
   * the queue at once, so what is tapped next is sent after them, not in between (a swap undone while it is still sent).
   */
  function sendBoth(first: TakenBack, second: TakenBack, refused: () => void) {
    async function both() {
      const pair = [first, second]
      const answers = await Promise.allSettled(pair.map(({ change }) => api.send(change)))
      const failed = answers.find((answer) => answer.status === 'rejected')
      if (!failed) return
      for (const [i, { back }] of pair.entries()) if (answers[i].status === 'fulfilled') await api.send(back)
      throw failed.reason
    }
    day.show(first.change)
    day.show(second.change)
    send(both(), { reload: true, afterwards: week.reload, refused })
  }

  function saveNote(note: string) {
    return send(writes.dayNote({ date }, note))
  }

  /** The day's effort for an exercise with its own (or 0: the rest); null clears it. */
  function saveEffort(exerciseId: number, rpe: number | null) {
    send(writes.effort({ date, exerciseId }, rpe))
  }

  /**
   * The setting of an exercise from this date on (feet closer); null takes this date's change back. With before: what
   * it was until now, for the days logged before the first value.
   */
  function saveSetting(exerciseId: number, value: number | null, before?: number) {
    return send(writes.setting({ date, exerciseId }, value, before), { reload: true })
  }

  return {
    day: shownDay,
    failed: day.failed,
    reload: day.reload,
    week: week.data,
    changeSetsDone,
    changeDetail,
    flushDetails,
    changeClimbs,
    addExtra,
    removeExtra,
    setSkipped,
    swap,
    undoSwap,
    saveNote,
    saveEffort,
    saveSetting,
  }
}
