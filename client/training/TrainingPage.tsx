// The Training screen: the exercise on top, the rows opened, where the focus goes, and the layout. The day and its
// changes are use-day-changes.ts, the changes of an exercise itself use-your-exercises.ts. Its parts are in day/: the
// exercise card (EntryCard.tsx), the lines (rows.tsx), the add-an-exercise sheet (AddExtraForm.tsx), the end of the day
// (FinishCard.tsx, DayNote.tsx), the week's sets per muscle group (WeekTotals.tsx) and the rest timer's bar (RestBar.tsx).
import { useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { AppSettings } from '../app/app-settings.ts'
import { addDays, formatWeekdayShort } from '../common/dates.ts'
import { useFocusWhenLost } from '../common/focus.ts'
import { usePageData } from '../common/page-data.ts'
import { EmptyDay } from './EmptyDay.tsx'
import { planRange } from './plan/plan-dates.ts'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { useT } from '../i18n/index.ts'
import { type StepMove, StepSheet } from './skills/StepSheet.tsx'
import { SwapSheet } from './SwapSheet.tsx'
import { stillToDo, swappedIn } from './sets.ts'
import { AddExtraForm } from './day/AddExtraForm.tsx'
import { EntryCard } from './day/EntryCard.tsx'
import { FinishCard } from './day/FinishCard.tsx'
import { RestBar } from './day/RestBar.tsx'
import { DaySegments, DoneRow, LaterRow, SkippedRow, isDone } from './day/rows.tsx'
import { WeekTotals } from './day/WeekTotals.tsx'
import { setRest, useRest, useRestTimer } from './rest-state.ts'
import { useBeeper } from './timer-hooks.ts'
import { useDayChanges } from './use-day-changes.ts'
import { useYourExercises } from './use-your-exercises.ts'
import { LibrarySheet } from '../setup/LibrarySheet.tsx'
import { isDone as setsAreDone, type SetValues } from '../../shared/training/rules.ts'
import type { Band } from '../../shared/training/bands.ts'
import type { Gym } from '../../shared/training/climbs.ts'
import type { DayEntry, Exercise, Group } from './types.ts'

/** No bands or groups (yet): the same list each time, so nothing that depends on it changes. */
const noBands: Band[] = []
const noGroups: Group[] = []

/** Entries that count for the day's progress: not skipped, and optional ones only once done. */
const counts = (entry: DayEntry) => !entry.skipped && (!entry.optional || isDone(entry))

/**
 * The Training tab. The day shown is `date` with `onDateChange` (the app keeps it in the URL), else its own, starting at
 * today. opened: the day the app last went to by itself (app/today.ts).
 */
export function TrainingPage({ today, opened = today, ...props }: { today: string; opened?: string; date?: string; onDateChange?: (date: string) => void }) {
  const [ownDate, setOwnDate] = useState(today)
  const date = props.date ?? ownDate
  const setDate = props.onDateChange ?? setOwnDate
  // The day rests are for: today, and for a workout past midnight the day before, which the app stays on.
  const workoutDay = date === opened ? opened : today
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

  const yours = useYourExercises(setError)
  const { exercises, exerciseOf, loading } = yours
  const changes = useDayChanges({ date, today, workoutDay, exerciseOf, beeper, onError: setError, onBack: focusStaysWith })
  const shownDay = changes.day
  const [libraryOpen, setLibraryOpen] = useState(false)

  // All of them, archived ones too: the sets done with one name it. Offline and never loaded: none ("Band 3").
  const bands = usePageData<Band[]>('/api/bands').data ?? noBands
  const gyms = usePageData<Gym[]>('/api/gyms').data // undefined: offline and never loaded

  // For a swap: the muscle groups, and what you usually have (a holiday says what there is; not loaded: everything).
  const groups = usePageData<Group[]>('/api/groups').data ?? noGroups
  const usualKit = usePageData<Partial<AppSettings>>('/api/settings').data?.equipment ?? null
  const [swapping, setSwapping] = useState<number>() // the exercise to swap: its sheet is open
  const [moving, setMoving] = useState<StepMove>() // to another step of a skill: its sheet is open
  const onDay = useMemo(() => shownDay?.entries.map((entry) => entry.exerciseId) ?? [], [shownDay])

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

  // The changes that take the button tapped away, or bring an exercise up on top (the others go to `changes` as they are).

  function changeSetsDone(exerciseId: number, setsDone: number, values?: SetValues, byHangTimer = false) {
    if (!byHangTimer) focusStaysWith(exerciseId) // (Undo set 1 goes with the set, a line's + with the last one)
    changes.changeSetsDone(exerciseId, setsDone, values, byHangTimer)
  }

  function setSkipped(exerciseId: number, skipped: boolean) {
    focusStaysWith(exerciseId)
    changes.setSkipped(exerciseId, skipped)
  }

  /** An extra comes up on top: added to be done now. */
  function addExtra(exercise: Exercise) {
    const known = exerciseOf(exercise.id)
    yours.add(exercise)
    if (!known || known.archived) yours.reload() // (just added from the library, or restored)
    changes.addExtra(exercise)
    open(exercise.id)
  }

  function removeExtra(entry: DayEntry) {
    focusStaysWith(entry.exerciseId)
    changes.removeExtra(entry)
  }

  function swap(planned: DayEntry, instead: Exercise) {
    yours.add(instead)
    yours.reload()
    changes.swap(planned, instead)
    open(instead.id)
  }

  function undoSwap(exerciseId: number, insteadId: number) {
    focusStaysWith(exerciseId)
    changes.undoSwap(exerciseId, insteadId)
    open(exerciseId)
  }

  /** After the step sheet: the day follows the plan, and a step may be a new exercise. */
  function readPlanAgain() {
    changes.reload()
    yours.reload()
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
    const { exerciseId } = entry
    return (
      <EntryCard
        key={exerciseId}
        variant={variant}
        entry={entry}
        exercise={exerciseOf(exerciseId)}
        day={{ date, exercises, loading, bands, gyms, climbedBefore: shownDay?.climbedBefore, bodyKg: shownDay?.bodyKg ?? null }}
        actions={{
          changeSetsDone(setsDone, values, byHangTimer) {
            // Logged on top, it stays there once done; a done one opened under Done and taken back below done comes up.
            if (variant === 'focus' || !setsAreDone(setsDone, entry.sets)) setFocusId(exerciseId)
            changeSetsDone(exerciseId, setsDone, values, byHangTimer)
          },
          changeDetail: (detail) => changes.changeDetail(exerciseId, detail),
          leaveField: changes.flushDetails,
          changeClimbs(row) {
            if (variant === 'focus') setFocusId(exerciseId) // logged on top, it stays there
            changes.changeClimbs(entry, row)
          },
          skip: (skipped) => setSkipped(exerciseId, skipped),
          swap: exerciseOf(exerciseId) && (() => setSwapping(exerciseId)),
          remove: () => removeExtra(entry),
          saveSetting: (value, before) => changes.saveSetting(exerciseId, value, before),
          goToStep: date === today ? (skill, to) => setMoving({ skill, to, from: exerciseOf(exerciseId)?.libraryId ?? undefined }) : undefined,
          startTimer: () => setRest(null),
          saveTimer: (timer) => yours.saveTimer(exerciseId, timer),
          addSetting: (setting) => yours.save(exerciseId, { setting }),
          reloadExercises: yours.reload,
        }}
        onFold={variant === 'inline' ? () => setOpened(exerciseId, false) : undefined}
        goOn={variant === 'focus' && after ? { name: after.name, onGo: () => bringUp(after.exerciseId) } : undefined}
      />
    )
  }

  const toSwap = entries.find((entry) => entry.exerciseId === swapping)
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

      {changes.failed && <NotLoaded what={t.training.thisDay} onRetry={changes.reload} />}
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
                  const instead = swappedIn(entry, entries)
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
            onReload={yours.reload}
            onOpenLibrary={exercises.some((exercise) => !exercise.archived) ? undefined : () => setLibraryOpen(true)}
          />
        </div>
      )}
      <LibrarySheet open={libraryOpen} onOpenChange={setLibraryOpen} have={exercises} onAdded={yours.reload} />

      {shownDay && (
        <SwapSheet
          exercise={swapping === undefined ? undefined : exerciseOf(swapping)}
          text={t.training.swap.forDay(toSwap?.setsDone ?? 0)}
          clearsReps={!!toSwap?.reps}
          clearsSets
          exercises={exercises}
          groups={groups}
          have={shownDay.holiday?.equipment ?? usualKit}
          onDay={onDay}
          onPick={(instead) => toSwap && swap(toSwap, instead)}
          onClose={() => setSwapping(undefined)}
          focusAfter={() => focusLog(focusId ?? 0, false)}
        />
      )}

      <StepSheet
        move={moving}
        today={today}
        onRefused={readPlanAgain}
        onMoved={({ exerciseId, startsOn, holidayUntil }) => {
          readPlanAgain()
          if (startsOn === today && !holidayUntil) setFocusId(exerciseId) // (the new step is on the day in place of the old one)
        }}
        onClose={() => setMoving(undefined)}
        focusAfter={() => focusLog(focusId ?? 0, false)}
      />

      {shownDay && <FinishCard key={date} day={shownDay} exercises={exercises} onSaveEffort={changes.saveEffort} onSaveNote={changes.saveNote} />}

      {changes.week && <WeekTotals week={changes.week} />}

      {rest && restTimer !== 'off' && (
        <RestBar
          rest={rest}
          name={exerciseOf(rest.exerciseId)?.name}
          sound={restTimer === 'sound'}
          beeper={beeper}
          tapped={tapped}
          onKeep={exerciseOf(rest.exerciseId) && ((seconds) => void yours.keepRest(rest.exerciseId, seconds))}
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
