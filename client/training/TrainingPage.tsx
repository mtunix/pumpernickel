// The Training screen: the day's state (the exercise on top, the rows opened, the reps being typed) and its
// layout. Its parts are in day/: the exercise card (EntryCard.tsx) with its fields (set-inputs.tsx), the lines
// (rows.tsx), the add-an-exercise sheet (AddExtraForm.tsx), the end of the day (FinishCard.tsx, DayNote.tsx), the
// week's sets per muscle group (WeekTotals.tsx) and the rest timer's bar (RestBar.tsx).
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AppSettings } from '../app/app-settings.ts'
import { api } from '../common/api.ts'
import { addDays, formatWeekdayShort } from '../common/dates.ts'
import { useFocusWhenLost } from '../common/focus.ts'
import { useOnClosing } from '../common/on-closing.ts'
import { usePageData } from '../common/page-data.ts'
import { sameActivePerson } from '../common/person.ts'
import { pendingWrites } from '../offline/queue.ts'
import { getStatus } from '../offline/status.ts'
import { writes, type PendingWrite } from '../offline/writes.ts'
import { EmptyDay } from './EmptyDay.tsx'
import { planRange } from './plan/plan-dates.ts'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { harderName } from './exercises/library.ts'
import { useT } from '../i18n/index.ts'
import { SwapSheet } from './SwapSheet.tsx'
import { stillToDo } from './sets.ts'
import { forgetSwap, rememberSwap, swappedIn } from './swapped.ts'
import { AddExtraForm } from './day/AddExtraForm.tsx'
import { EntryCard } from './day/EntryCard.tsx'
import { FinishCard } from './day/FinishCard.tsx'
import { RestBar } from './day/RestBar.tsx'
import { DaySegments, DoneRow, LaterRow, SkippedRow, isDone } from './day/rows.tsx'
import { WeekTotals } from './day/WeekTotals.tsx'
import { restFor, startsRest } from './rest.ts'
import { changeRest, getRest, setRest, startRest, useRest, useRestTimer } from './rest-state.ts'
import { useBeeper } from './timer-hooks.ts'
import { LibrarySheet } from '../setup/LibrarySheet.tsx'
import { weekOf } from '../../shared/dates.ts'
import { isDone as setsAreDone, type SetValues } from '../../shared/training/rules.ts'
import type { Band } from '../../shared/training/bands.ts'
import type { Climbs, Gym } from '../../shared/training/climbs.ts'
import type { Day, DayEntry, Exercise, Group, SetDetail, Setting, Timer, Week } from './types.ts'

/** No bands or groups (yet): the same list each time, so nothing that depends on it changes. */
const noBands: Band[] = []
const noGroups: Group[] = []

/** Entries that count for the day's progress: not skipped, and optional ones only once done. */
const counts = (entry: DayEntry) => !entry.skipped && (!entry.optional || isDone(entry))

/**
 * What a change of an exercise always sends. What is left out stays as the server has it: a change made from an older
 * list (saved on the phone, changed elsewhere since) takes back nothing beyond these.
 */
const always = ({ name, groupIds, measure, archived }: Exercise) => ({ name, groupIds, measure, archived })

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

/** The Training tab. The day shown is `date` with `onDateChange` (the app keeps it in the URL), else its own, starting at today. */
export function TrainingPage({ today, ...props }: { today: string; date?: string; onDateChange?: (date: string) => void }) {
  const [ownDate, setOwnDate] = useState(today)
  const date = props.date ?? ownDate
  const setDate = props.onDateChange ?? setOwnDate
  // The day rests are for: today, and for a workout past midnight the day before, which the page stays on (app/today.ts).
  const [openedOn] = useState(today)
  const workoutDay = date === openedOn ? openedOn : today
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  const [focusId, setFocusId] = useState<number | null>(null) // picked, or being logged; null: the first still to do
  const [expanded, setExpanded] = useState<number[]>([]) // done exercises opened in their row
  const rest = useRest()
  const restTimer = useRestTimer()
  const beeper = useBeeper()
  const tapped = useRef<Element | null>(null) // the button tapped last (RestBar keeps it in view)
  const page = useRef<HTMLDivElement>(null)
  const whenFocusLost = useFocusWhenLost()
  const t = useT()

  // The day's changes are shown at once and sent through the queue (offline/queue.ts), one after another, so a quick
  // second tap can never be overtaken by the first; without a connection they wait on the phone, in the same order.
  // The day is read after the changes still being sent (typed reps first), so it never shows a day without them.
  const day = usePageData<Day>(`/api/days/${date}`, { beforeRead: () => flushDetails() })
  // Asked for by its Monday: another day of the same week keeps the week shown instead of loading it again.
  const week = usePageData<Week>(`/api/weeks/${weekOf(date).start}?from=${today}`)
  const shownDay = day.data

  const [libraryOpen, setLibraryOpen] = useState(false)
  const exercisesRead = usePageData<Exercise[]>('/api/exercises') // offline and never loaded: none to pick
  useEffect(() => {
    if (exercisesRead.data) setExercises(exercisesRead.data) // changed here too (a setting, a timer)
  }, [exercisesRead.data])
  // Until it is known what a set of an exercise notes, none is logged: it would be one without its reps.
  const loading = exercises.length === 0 && !exercisesRead.failed
  // All of them, archived ones too: the sets done with one name it. Offline and never loaded: none ("Band 3").
  const bands = usePageData<Band[]>('/api/bands').data ?? noBands
  const gyms = usePageData<Gym[]>('/api/gyms').data // undefined: offline and never loaded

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
  // For a swap: the muscle groups, and what you usually have (a holiday says what there is; not loaded: everything).
  const groups = usePageData<Group[]>('/api/groups').data ?? noGroups
  const usualKit = usePageData<Partial<AppSettings>>('/api/settings').data?.equipment ?? null
  const [swapping, setSwapping] = useState<number>() // the exercise to swap: its sheet is open
  const onDay = useMemo(() => shownDay?.entries.map((entry) => entry.exerciseId) ?? [], [shownDay])

  /**
   * Sends a change of the day: shown at once (a change, PendingWrite) or once the server has it (a promise, through
   * the day's reload). A refused one says so and loads the day and the week again. Answers whether it went through.
   * What an earlier one said goes when the person changes something next, not when another of the same tap goes through
   * (a set and its reps are two). typed: reps sent a while after they were typed.
   */
  function send(change: PendingWrite | Promise<unknown>, { reload = false, afterwards = () => {}, refused = () => {}, typed = false } = {}) {
    if (!typed) setError('')
    return day.save(change, { reload }).then((saved) => {
      if (saved) afterwards()
      else {
        setError(t.training.saveFailed)
        refused()
        week.reload()
      }
      return saved
    })
  }

  /** Sets done; with values, the new last set's reps/kg (or bands) too (logging a set of an exercise that tracks them). */
  function changeSetsDone(exerciseId: number, setsDone: number, values?: SetValues, byHangTimer = false) {
    if (!byHangTimer) focusStaysWith(exerciseId) // (Undo set 1 goes with the set, a line's + with the last one)
    const started = restAfter(exerciseId, setsDone, byHangTimer)
    flushDetails() // typed reps of a set that is now taken back reach the server first, so they go with it
    // Refused, the set is not there any more, nor its rest (unless a later set started another).
    const refused = () => started && getRest()?.startedAt === started.startedAt && setRest(null)
    send(writes.sets({ date, exerciseId }, setsDone), { afterwards: week.reload, refused })
    if (values && (values.reps !== null || values.weightKg !== null || values.easierReps !== null || values.timedReps !== null || values.bands?.length))
      send(writes.setDetail({ date, exerciseId, setNumber: setsDone }, values))
  }

  /**
   * The rest timer after a change of the sets done: a set logged today starts it (answered) or ends it, one taken back
   * ends its rest.
   */
  function restAfter(exerciseId: number, setsDone: number, byHangTimer: boolean) {
    const entry = shownDay?.entries.find((entry) => entry.exerciseId === exerciseId)
    if (!shownDay || !entry) return
    if (setsDone < entry.setsDone) endRestOf(exerciseId)
    else if (restTimer !== 'off' && startsRest({ exerciseId, setsDone, track: trackOf(exerciseId), byHangTimer }, shownDay, workoutDay)) {
      if (restTimer === 'sound') beeper.unlock()
      const seconds = restFor(exerciseOf(exerciseId), entry.reps)
      startRest({ exerciseId, date, seconds, usual: seconds })
      return getRest()
    } else if (date === workoutDay) setRest(null)
  }

  /** Ends the rest under way if it is this exercise's, of the date shown. */
  function endRestOf(exerciseId: number) {
    const rest = getRest()
    if (rest?.exerciseId === exerciseId && rest.date === date) setRest(null)
  }

  /** Skipping an exercise ends the rest under way when nothing is left to rest for, as startsRest says. */
  function restAfterSkip(skippedId: number) {
    const rest = getRest()
    if (!shownDay || rest?.date !== date) return
    const entries = shownDay.entries.map((entry) => (entry.exerciseId === skippedId ? { ...entry, skipped: true } : entry))
    const { exerciseId } = rest
    const setsDone = entries.find((entry) => entry.exerciseId === exerciseId)?.setsDone ?? 0
    if (!startsRest({ exerciseId, setsDone, track: trackOf(exerciseId), byHangTimer: false }, { date, entries }, workoutDay)) setRest(null)
  }

  /**
   * After the bar's Skip: the focus goes to the Log button of the exercise rested from, else (its card closed) to the
   * one on top. After a tap the page stays where it is.
   */
  function focusLog(exerciseId: number, byKey: boolean) {
    const log = (of: string) => page.current?.querySelector<HTMLElement>(`[data-log${of}]:not(:disabled)`)
    ;(log(`="${exerciseId}"`) ?? log(''))?.focus({ preventScroll: !byKey })
  }

  /**
   * A change that takes the button tapped away (Undo skip, Undo swap, Remove extra, Undo set, Skip) hands the focus on: to the
   * exercise's line or its Log button, wherever it is then, else to the Log button on top, else to "Add an extra".
   */
  function focusStaysWith(exerciseId: number) {
    whenFocusLost(() => {
      const places = [`[data-row="${exerciseId}"]`, `[data-log="${exerciseId}"]:not(:disabled)`, '[data-log]:not(:disabled)', '[data-add-extra]']
      return places.map((place) => page.current?.querySelector<HTMLElement>(place)).find(Boolean)
    })
  }

  /**
   * An exercise brought up on top from its line or by Next, which go: the focus goes to its Log button, or while that is
   * off (the bands that help not picked yet) to the first button of its card, never to a field, which would open the keyboard.
   */
  function bringUp(exerciseId: number) {
    whenFocusLost(() => {
      const log = page.current?.querySelector<HTMLButtonElement>(`[data-log="${exerciseId}"]`)
      return log?.disabled ? log.closest('li')?.querySelector<HTMLElement>('button:not(:disabled)') : log
    })
    open(exerciseId)
  }

  /** A done exercise's line opened in place, or folded again: the focus goes from the one button to the other. */
  function setOpened(exerciseId: number, opened: boolean) {
    whenFocusLost(() => page.current?.querySelector<HTMLElement>(`[data-${opened ? 'fold' : 'row'}="${exerciseId}"]`))
    setExpanded((ids) => (opened ? [...ids, exerciseId] : ids.filter((id) => id !== exerciseId)))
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
    setError('') // (the day before's)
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

  // An extra is a log entry for this date only: it never touches the plan. It comes up on top: added to be done now.
  // Online the extra shows once the server has it (it comes with the plan's targets); offline at once, with its name.
  function addExtra(exercise: Exercise) {
    const known = exerciseOf(exercise.id)
    if (!known) setExercises((list) => [...list, exercise]) // just added from the library
    if (!known || known.archived) exercisesRead.reload() // (or restored)
    send(api.send(writes.addExtra({ date, exerciseId: exercise.id }, exercise.name)), { reload: true })
    open(exercise.id)
  }

  /** Takes an extra off the day, with the sets its card has shown (and asked about), never with others. */
  function removeExtra({ exerciseId, setsDone }: DayEntry) {
    focusStaysWith(exerciseId)
    endRestOf(exerciseId)
    const at = { date, exerciseId }
    const refused = swapForgotten(exerciseId)
    send(api.send(setsDone ? writes.sets(at, null) : writes.removeExtra(at)), { reload: true, afterwards: week.reload, refused })
  }

  function setSkipped(exerciseId: number, skipped: boolean) {
    focusStaysWith(exerciseId)
    if (skipped) restAfterSkip(exerciseId)
    send(writes.skip({ date, exerciseId }, skipped), { afterwards: week.reload, refused: swapForgotten(exerciseId) })
  }

  /** Forgets the swap an exercise is part of, as it is taken back; answers what to do when that is refused. */
  function swapForgotten(exerciseId: number) {
    const swap = forgetSwap(date, exerciseId)
    return () => {
      if (swap) rememberSwap(swap)
      focusStaysWith(exerciseId)
    }
  }

  /**
   * Another exercise instead of a planned one, for this day: it is skipped and the other added as an extra, two changes
   * shown at once. Either refused, neither stays. undoSwap takes both back. The sets logged already stay.
   */
  function swap(exerciseId: number, instead: Exercise) {
    if (!exerciseOf(instead.id)) setExercises((list) => [...list, instead]) // just added from the library
    exercisesRead.reload()
    const added = { date, exerciseId: instead.id }
    const planned = { date, exerciseId }
    rememberSwap({ date, exerciseId, instead: instead.id })
    sendBoth(
      { change: writes.addExtra(added, instead.name), back: writes.removeExtra(added) },
      { change: writes.skip(planned, true), back: writes.skip(planned, false) },
      () => void forgetSwap(date, exerciseId),
    )
    open(instead.id)
  }

  /** Takes a swap back: the one swapped in (without sets, swapped.ts) goes, the planned one is to do again and comes up. */
  function undoSwap(exerciseId: number, insteadId: number) {
    focusStaysWith(exerciseId)
    const planned = { date, exerciseId }
    const added = { date, exerciseId: insteadId }
    sendBoth(
      { change: writes.removeExtra(added), back: writes.addExtra(added, exerciseOf(insteadId)?.name) },
      { change: writes.skip(planned, false), back: writes.skip(planned, true) },
      swapForgotten(exerciseId),
    )
    open(exerciseId)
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

  const exerciseOf = (exerciseId: number) => exercises.find((exercise) => exercise.id === exerciseId)
  const trackOf = (exerciseId: number) => exerciseOf(exerciseId)?.track ?? 'sets' // (not loaded: as its card shows it)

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

  /** What makes an exercise harder without kg, added from its card. */
  const saveExerciseSetting = (exerciseId: number, setting: Setting | null) => saveExercise(exerciseId, { setting })

  /** The rest under way becomes the exercise's own ("Keep 3:00"). */
  async function keepRest(exerciseId: number, restSeconds: number) {
    if (!(await saveExercise(exerciseId, { restSeconds }))) return
    const now = getRest()
    if (now?.exerciseId === exerciseId) changeRest(now, { ...now, usual: restSeconds })
  }

  /** Changes an exercise itself (needs a connection, like on More → Exercises). */
  async function saveExercise(exerciseId: number, change: Partial<Exercise>) {
    const exercise = exerciseOf(exerciseId)
    if (!exercise) return false
    setError('')
    // Through the exercises' save: no read answered before it then replaces it.
    let saved: Exercise | undefined
    let refusal = ''
    const request = api.put<Exercise>(`/api/exercises/${exerciseId}`, { ...always(exercise), ...change })
    await exercisesRead.save(
      request.then(
        (answer) => void (saved = answer),
        (e: Error) => void (refusal = e.message),
      ),
      { reload: false },
    )
    if (!saved) {
      setError(refusal)
      return false
    }
    setExercises((list) => list.map((e) => (e.id === exerciseId ? saved! : e)))
    return true
  }

  /** The hang timer's settings of an exercise (needs a connection; kept on this screen either way). */
  function saveTimer(exerciseId: number, timer: Timer) {
    setExercises((list) => list.map((exercise) => (exercise.id === exerciseId ? { ...exercise, timer } : exercise)))
    const exercise = exerciseOf(exerciseId)
    if (exercise)
      void exercisesRead.save(
        api.put(`/api/exercises/${exerciseId}`, { ...always(exercise), timer }).catch((e: Error) => setError(e.message)),
        { reload: false },
      )
  }

  const entries = shownDay?.entries ?? []
  const toDo = stillToDo(entries)
  // The exercise to log now: the one picked or being logged (it stays once done, to correct its last set or go on to
  // the next), else the first one still to do, optional ones last.
  const firstToDo = toDo.find((entry) => !entry.optional) ?? toDo[0]
  const focus = entries.find((entry) => entry.exerciseId === focusId && !entry.skipped) ?? firstToDo
  const later = toDo.filter((entry) => entry !== focus)
  const finished = entries.filter((entry) => entry !== focus && (entry.skipped || isDone(entry)))
  const after = focus && isDone(focus) ? firstToDo : undefined

  function goTo(next: string) {
    setDate(next)
    setFocusId(null)
    setExpanded([])
  }

  function open(exerciseId: number) {
    setFocusId(exerciseId)
    window.scrollTo?.({ top: 0, behavior: 'smooth' })
  }

  function card(entry: DayEntry, variant: 'focus' | 'inline') {
    return (
      <EntryCard
        key={entry.exerciseId}
        variant={variant}
        entry={entry}
        exercise={exerciseOf(entry.exerciseId)}
        exercises={exercises}
        loading={loading}
        harder={harderName(exerciseOf(entry.exerciseId)?.libraryId, exercises)}
        bands={bands}
        gyms={gyms}
        climbedBefore={shownDay?.climbedBefore}
        bodyKg={shownDay?.bodyKg ?? null}
        date={date}
        onChange={(setsDone, values, byHangTimer) => {
          // Logged on top, it stays there once done; a done one opened under Done and taken back below done comes up.
          if (variant === 'focus' || !setsAreDone(setsDone, entry.sets)) setFocusId(entry.exerciseId)
          changeSetsDone(entry.exerciseId, setsDone, values, byHangTimer)
        }}
        onStartTimer={() => setRest(null)} // it has a rest of its own
        onSaveTimer={(timer) => saveTimer(entry.exerciseId, timer)}
        onSaveSetting={(value, before) => saveSetting(entry.exerciseId, value, before)}
        onAddSetting={(setting) => saveExerciseSetting(entry.exerciseId, setting)}
        onRemove={() => removeExtra(entry)}
        onSkip={(skipped) => setSkipped(entry.exerciseId, skipped)}
        onExerciseAdded={exercisesRead.reload}
        onSwap={exerciseOf(entry.exerciseId) && (() => setSwapping(entry.exerciseId))}
        onChangeDetail={(detail) => changeDetail(entry.exerciseId, detail)}
        onChangeClimbs={(row) => {
          if (variant === 'focus') setFocusId(entry.exerciseId) // logged on top, it stays there
          changeClimbs(entry, row)
        }}
        onLeaveField={flushDetails}
        onFold={variant === 'inline' ? () => setOpened(entry.exerciseId, false) : undefined}
        next={variant === 'focus' && after ? { name: after.name, onGo: () => bringUp(after.exerciseId) } : undefined}
      />
    )
  }

  const counted = entries.filter(counts)
  const listed = later.length + finished.length

  function onTap(event: React.MouseEvent) {
    tapped.current = (event.target as Element).closest('button')
    whenFocusLost() // what an earlier tap waits for no longer counts
    if (rest && restTimer === 'sound') beeper.unlock() // (after a reload there was no tap yet to allow the sound)
  }

  return (
    <div ref={page} className="flex flex-col gap-3" onClickCapture={onTap}>
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-lg" aria-label={t.common.previousDay} onClick={() => goTo(addDays(date, -1))}>
            <ChevronLeft />
          </Button>
          <div className="flex flex-1 items-baseline justify-center gap-1.5">
            <h2 className="text-base font-semibold">{formatWeekdayShort(date)}</h2>
            {date === today ? (
              <span className="text-sm text-muted-foreground">· {t.common.today}</span>
            ) : (
              <Button variant="link" size="sm" className="h-auto px-0" onClick={() => goTo(today)}>
                {t.common.today}
              </Button>
            )}
          </div>
          {counted.length > 0 && (
            <span className="text-sm font-semibold tabular-nums" aria-hidden="true">
              {counted.filter(isDone).length} / {counted.length}
            </span>
          )}
          <Button variant="ghost" size="icon-lg" aria-label={t.common.nextDay} onClick={() => goTo(addDays(date, 1))}>
            <ChevronRight />
          </Button>
        </div>
        {shownDay?.holiday && (
          // Its dates as text (no title only a mouse reaches), written as the Plan page writes them.
          <Badge variant="outline" className="self-center text-muted-foreground">
            {t.plan.holiday.title(planRange(shownDay.holiday, today))}
          </Badge>
        )}
        {counted.length > 0 && <DaySegments entries={counted} />}
      </div>

      {day.failed && <NotLoaded what={t.training.thisDay} onRetry={day.reload} />}
      {shownDay?.entries.length === 0 && <EmptyDay date={date} holiday={shownDay.holiday} exercises={exercises} />}

      {focus && <ul>{card(focus, 'focus')}</ul>}

      {shownDay && (
        <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
          {later.length > 0 && (
            <section>
              <SectionTitle>{date === today ? t.training.laterToday : t.training.stillToDo}</SectionTitle>
              <ul className="divide-y">
                {later.map((entry) => (
                  <LaterRow
                    key={entry.exerciseId}
                    entry={entry}
                    exercise={exerciseOf(entry.exerciseId)}
                    loading={loading}
                    onOpen={() => bringUp(entry.exerciseId)}
                    onLogSet={() => changeSetsDone(entry.exerciseId, entry.setsDone + 1)}
                  />
                ))}
              </ul>
            </section>
          )}
          {finished.length > 0 && (
            <section className={cn(later.length > 0 && 'border-t')}>
              <SectionTitle>{t.training.doneSection(finished.length)}</SectionTitle>
              <ul className="divide-y">
                {finished.map((entry) => {
                  const instead = swappedIn(date, entry, entries)
                  return entry.skipped ? (
                    <SkippedRow
                      key={entry.exerciseId}
                      entry={entry}
                      swapped={instead !== undefined}
                      onUndo={() => (instead === undefined ? setSkipped(entry.exerciseId, false) : undoSwap(entry.exerciseId, instead))}
                    />
                  ) : expanded.includes(entry.exerciseId) ? (
                    card(entry, 'inline')
                  ) : (
                    <DoneRow
                      key={entry.exerciseId}
                      entry={entry}
                      exercise={exerciseOf(entry.exerciseId)}
                      bands={bands}
                      gyms={gyms ?? []}
                      climbedBefore={shownDay.climbedBefore}
                      onOpen={() => setOpened(entry.exerciseId, true)}
                    />
                  )
                })}
              </ul>
            </section>
          )}
          <AddExtraForm
            className={cn(listed > 0 && 'border-t')}
            exercises={exercises
              .filter((exercise) => !exercise.archived && !shownDay.entries.some((entry) => entry.exerciseId === exercise.id))
              .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))}
            have={exercises}
            onAdd={addExtra}
            onReload={exercisesRead.reload}
            onOpenLibrary={exercises.some((exercise) => !exercise.archived) ? undefined : () => setLibraryOpen(true)}
          />
        </div>
      )}
      <LibrarySheet open={libraryOpen} onOpenChange={setLibraryOpen} have={exercises} onAdded={exercisesRead.reload} />

      {shownDay && (
        <SwapSheet
          exercise={swapping === undefined ? undefined : exerciseOf(swapping)}
          text={t.training.swap.forDay(entries.find((entry) => entry.exerciseId === swapping)?.setsDone ?? 0)}
          exercises={exercises}
          groups={groups}
          have={shownDay.holiday?.equipment ?? usualKit}
          onDay={onDay}
          onPick={(instead) => swap(swapping!, instead)}
          onClose={() => setSwapping(undefined)}
          focusAfter={() => focusLog(focusId ?? 0, false)}
        />
      )}

      {shownDay && <FinishCard key={date} day={shownDay} exercises={exercises} onSaveEffort={saveEffort} onSaveNote={saveNote} />}

      {week.data && <WeekTotals week={week.data} />}

      {rest && restTimer !== 'off' && (
        <RestBar
          rest={rest}
          name={exerciseOf(rest.exerciseId)?.name}
          sound={restTimer === 'sound'}
          beeper={beeper}
          tapped={tapped}
          onKeep={exerciseOf(rest.exerciseId) && ((seconds) => void keepRest(rest.exerciseId, seconds))}
          onSkip={(byKey) => focusLog(rest.exerciseId, byKey)}
        />
      )}
    </div>
  )
}

/** A small heading inside a card: "UP NEXT", "DONE · 4". */
function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn('px-3.5 pt-2.5 pb-0.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase', className)}>{children}</h3>
}
