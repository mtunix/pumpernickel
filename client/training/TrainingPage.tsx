// The Training screen: the day's state (the queue of changes sent, the exercise on top, the rows opened) and its
// layout. Its parts are in day/: the exercise card (EntryCard.tsx) with its fields (set-inputs.tsx), the lines
// (rows.tsx), the add-an-exercise sheet (AddExtraForm.tsx), the end of the day (FinishCard.tsx, DayNote.tsx) and the
// week's sets per muscle group (WeekTotals.tsx).
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { addDays, formatWeekdayShort } from '../common/dates.ts'
import { useDayData } from '../common/day-data.ts'
import { EmptyDay } from './EmptyDay.tsx'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { useT } from '../i18n/index.ts'
import { AddExtraForm } from './day/AddExtraForm.tsx'
import { EntryCard } from './day/EntryCard.tsx'
import { FinishCard } from './day/FinishCard.tsx'
import { DaySegments, DoneRow, LaterRow, SkippedRow, isDone } from './day/rows.tsx'
import { WeekTotals } from './day/WeekTotals.tsx'
import { LibrarySheet } from '../setup/LibrarySheet.tsx'
import { weekOf } from '../../shared/dates.ts'
import { detailsWithin, isDone as setsAreDone, withSetDetail, type SetValues } from '../../shared/training/rules.ts'
import type { Day, DayEntry, Exercise, SetDetail, Setting, Timer, Week } from './types.ts'

/** The entry with this set's reps/kg, kept as the server keeps them (shared/training/rules.ts). */
const withDetail = (entry: DayEntry, detail: SetDetail): DayEntry => ({
  ...entry,
  details: withSetDetail(entry.details, entry.setsDone, detail),
})

/** Entries that count for the day's progress: not skipped, and optional ones only once done. */
const counts = (entry: DayEntry) => !entry.skipped && (!entry.optional || isDone(entry))

/** The Training tab. The day shown is `date` with `onDateChange` (the app keeps it in the URL), else its own, starting at today. */
export function TrainingPage({ today, ...props }: { today: string; date?: string; onDateChange?: (date: string) => void }) {
  const [ownDate, setOwnDate] = useState(today)
  const date = props.date ?? ownDate
  const setDate = props.onDateChange ?? setOwnDate
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  const [focusId, setFocusId] = useState<number | null>(null) // picked, or being logged; null: the first still to do
  const [expanded, setExpanded] = useState<number[]>([]) // done exercises opened in their row
  const t = useT()

  // Changes are sent one after another, so a quick second tap can never be overtaken by the first.
  // Without a connection api.put/delete queue them on the phone (offline/queue.ts) and answer at once, in the same order.
  const queue = useRef(Promise.resolve())

  // The day is read after the changes still being sent (typed reps first), so it never shows a day without them.
  const day = useDayData<Day>(`/api/days/${date}`, {
    after: () => {
      flushDetails()
      return queue.current
    },
  })
  // Asked for by its Monday: another day of the same week keeps the week shown instead of loading it again.
  const week = useDayData<Week>(`/api/weeks/${weekOf(date).start}?from=${today}`)
  const shownDay = day.data

  const [libraryOpen, setLibraryOpen] = useState(false)
  const loadExercises = () => api.get<Exercise[]>('/api/exercises').then(setExercises, () => {}) // offline: none to pick

  useEffect(() => {
    loadExercises()
  }, [])

  function send(request: () => Promise<unknown>, afterwards = () => {}) {
    queue.current = queue.current.then(request).then(
      () => {
        setError('')
        afterwards()
      },
      () => {
        setError(t.training.saveFailed)
        day.reload()
        week.reload()
      },
    )
  }

  function changeEntry(exerciseId: number, change: (entry: DayEntry) => DayEntry) {
    day.update((shown) => ({ ...shown, entries: shown.entries.map((entry) => (entry.exerciseId === exerciseId ? change(entry) : entry)) }))
  }

  /** Sets done; with values, the new last set's reps/kg too (logging a set of an exercise that tracks them). */
  function changeSetsDone(exerciseId: number, setsDone: number, values?: SetValues) {
    flushDetails() // typed reps of a set that is now taken back reach the server first, so they go with it
    changeEntry(exerciseId, (entry) => {
      const changed = { ...entry, setsDone, details: detailsWithin(entry.details, setsDone) }
      return values ? withDetail(changed, { setNumber: setsDone, ...values }) : changed
    })
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}`, { setsDone }), week.reload)
    if (values && (values.reps !== null || values.weightKg !== null || values.easierReps !== null || values.timedReps !== null))
      send(() => api.put(`/api/days/${date}/exercises/${exerciseId}/sets/${setsDone}`, values))
  }

  // Reps and kg are saved while typing: a moment after the last key, at once when the field is left, the day changes
  // or the page closes. Shown right away, so closing and opening a card shows them.
  const pendingDetails = useRef(new Map<string, { timer: ReturnType<typeof setTimeout>; run: () => void }>())

  function flushDetails() {
    for (const { timer, run } of [...pendingDetails.current.values()]) {
      clearTimeout(timer)
      run()
    }
  }

  useEffect(() => flushDetails, [date])

  function changeDetail(exerciseId: number, detail: SetDetail) {
    changeEntry(exerciseId, (entry) => withDetail(entry, detail))
    const key = `${exerciseId}/${detail.setNumber}`
    const url = `/api/days/${date}/exercises/${exerciseId}/sets/${detail.setNumber}`
    const values = { reps: detail.reps, weightKg: detail.weightKg, easierReps: detail.easierReps, timedReps: detail.timedReps }
    clearTimeout(pendingDetails.current.get(key)?.timer)
    const run = () => {
      pendingDetails.current.delete(key)
      send(() => api.put(url, values))
    }
    pendingDetails.current.set(key, { timer: setTimeout(run, 800), run })
  }

  // An extra is a log entry for this date only: it never touches the plan. It comes up on top: added to be done now.
  function addExtra(exerciseId: number) {
    const optimistic = { name: exercises.find((exercise) => exercise.id === exerciseId)?.name } // its name while offline
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}`, { setsDone: 0 }, { optimistic }), day.reload)
    open(exerciseId)
  }

  function removeExtra(exerciseId: number) {
    send(
      () => api.delete(`/api/days/${date}/exercises/${exerciseId}`),
      () => {
        day.reload()
        week.reload()
      },
    )
  }

  function setSkipped(exerciseId: number, skipped: boolean) {
    changeEntry(exerciseId, (entry) => ({ ...entry, skipped }))
    const url = `/api/days/${date}/exercises/${exerciseId}/skip`
    send(() => (skipped ? api.put(url, {}) : api.delete(url)), week.reload)
  }

  const exerciseOf = (exerciseId: number) => exercises.find((exercise) => exercise.id === exerciseId)

  function saveNote(note: string) {
    send(() => api.put(`/api/days/${date}/note`, { note }))
  }

  /** The day's effort for an exercise with its own (or 0: the rest); null clears it. */
  function saveEffort(exerciseId: number, rpe: number | null) {
    day.update((shown) => ({
      ...shown,
      efforts: [...(shown.efforts ?? []).filter((e) => e.exerciseId !== exerciseId), ...(rpe === null ? [] : [{ exerciseId, rpe }])],
    }))
    const url = `/api/days/${date}/efforts/${exerciseId}`
    send(() => (rpe === null ? api.delete(url) : api.put(url, { rpe })))
  }

  /**
   * The setting of an exercise from this date on (feet closer); null takes this date's change back. With before: what
   * it was until now, for the days logged before the first value.
   */
  function saveSetting(exerciseId: number, value: number | null, before?: number) {
    if (value !== null) changeEntry(exerciseId, (entry) => ({ ...entry, setting: { value, since: date } }))
    const body = before === undefined ? { value } : { value, before }
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}/setting`, body), day.reload)
  }

  /** What makes an exercise harder without kg, added from its card (needs a connection, like on More → Exercises). */
  async function saveExerciseSetting(exerciseId: number, setting: Setting | null) {
    const exercise = exerciseOf(exerciseId)
    if (!exercise) return false
    try {
      const saved = await api.put<Exercise>(`/api/exercises/${exerciseId}`, { ...exercise, setting })
      setExercises((list) => list.map((e) => (e.id === exerciseId ? saved : e)))
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    }
  }

  /** The hang timer's settings of an exercise (needs a connection; kept on this screen either way). */
  function saveTimer(exerciseId: number, timer: Timer) {
    setExercises((list) => list.map((exercise) => (exercise.id === exerciseId ? { ...exercise, timer } : exercise)))
    const exercise = exerciseOf(exerciseId)
    if (exercise) api.put(`/api/exercises/${exerciseId}`, { ...exercise, timer }).catch((e: Error) => setError(e.message))
  }

  const entries = shownDay?.entries ?? []
  const toDo = entries.filter((entry) => !entry.skipped && !isDone(entry))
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
        bodyKg={shownDay?.bodyKg ?? null}
        date={date}
        onChange={(setsDone, values) => {
          // Logged on top, it stays there once done; a done one opened under Done and taken back below done comes up.
          if (variant === 'focus' || !setsAreDone(setsDone, entry.sets)) setFocusId(entry.exerciseId)
          changeSetsDone(entry.exerciseId, setsDone, values)
        }}
        onSaveTimer={(timer) => saveTimer(entry.exerciseId, timer)}
        onSaveSetting={(value, before) => saveSetting(entry.exerciseId, value, before)}
        onAddSetting={(setting) => saveExerciseSetting(entry.exerciseId, setting)}
        onRemove={() => removeExtra(entry.exerciseId)}
        onSkip={(skipped) => setSkipped(entry.exerciseId, skipped)}
        onChangeDetail={(detail) => changeDetail(entry.exerciseId, detail)}
        onLeaveField={flushDetails}
        onFold={variant === 'inline' ? () => setExpanded((ids) => ids.filter((id) => id !== entry.exerciseId)) : undefined}
        next={variant === 'focus' && after ? { name: after.name, onGo: () => open(after.exerciseId) } : undefined}
      />
    )
  }

  const counted = entries.filter(counts)
  const listed = later.length + finished.length

  return (
    <div className="flex flex-col gap-3">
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
        {counted.length > 0 && <DaySegments entries={counted} />}
      </div>

      {day.failed && <NotLoaded what={t.training.thisDay} onRetry={day.reload} />}
      {shownDay?.entries.length === 0 && <EmptyDay date={date} exercises={exercises} />}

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
                    onOpen={() => open(entry.exerciseId)}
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
                {finished.map((entry) =>
                  entry.skipped ? (
                    <SkippedRow key={entry.exerciseId} entry={entry} onUndo={() => setSkipped(entry.exerciseId, false)} />
                  ) : expanded.includes(entry.exerciseId) ? (
                    card(entry, 'inline')
                  ) : (
                    <DoneRow
                      key={entry.exerciseId}
                      entry={entry}
                      exercise={exerciseOf(entry.exerciseId)}
                      onOpen={() => setExpanded((ids) => [...ids, entry.exerciseId])}
                    />
                  ),
                )}
              </ul>
            </section>
          )}
          <AddExtraForm
            className={cn(listed > 0 && 'border-t')}
            exercises={exercises
              .filter((exercise) => !exercise.archived && !shownDay.entries.some((entry) => entry.exerciseId === exercise.id))
              .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))}
            onAdd={addExtra}
            onOpenLibrary={exercises.some((exercise) => !exercise.archived) ? undefined : () => setLibraryOpen(true)}
          />
        </div>
      )}
      <LibrarySheet open={libraryOpen} onOpenChange={setLibraryOpen} have={exercises.map((exercise) => exercise.name)} onAdded={loadExercises} />

      {shownDay && <FinishCard key={date} day={shownDay} exercises={exercises} onSaveEffort={saveEffort} onSaveNote={saveNote} />}

      {week.data && <WeekTotals week={week.data} />}
    </div>
  )
}

/** A small heading inside a card: "UP NEXT", "DONE · 4". */
function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn('px-3.5 pt-2.5 pb-0.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase', className)}>{children}</h3>
}
