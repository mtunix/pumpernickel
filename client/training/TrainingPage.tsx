import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  CircleCheck,
  Library,
  Minus,
  Plus,
  Timer as TimerIcon,
  TrendingUp,
  Trophy,
  Undo2,
  X,
} from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { addDays, formatShortDay, formatWeekdayShort } from '../common/dates.ts'
import { useDayData } from '../common/day-data.ts'
import { EmptyDay } from './EmptyDay.tsx'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { HangTimer } from './HangTimer.tsx'
import { getT, useT } from '../i18n/index.ts'
import { SettingInputs } from './SettingInputs.tsx'
import { LibrarySheet } from '../setup/LibrarySheet.tsx'
import { percentOfBody, progressionHint } from './progression.ts'
import { offersTimer, timerFor } from './timer.ts'
import { weekOf } from '../../shared/dates.ts'
import { detailsWithin, isDone as setsAreDone, newRecord, setRange, withSetDetail, type SetValues } from '../../shared/training/rules.ts'
import {
  detailsLabel,
  fieldText,
  loadText,
  parseAmount,
  parseKg,
  parseLoad,
  parseSetting,
  setLabel,
  setsLabel,
  settingText,
  suggestedSet,
  weeklyZone,
} from './sets.ts'
import { formatNumber, loadStep, type UnitSystem, useUnits, weightUnit } from '../common/units.ts'
import type { Day, DayEntry, Effort, Exercise, SetDetail, Setting, Timer, Track, Week } from './types.ts'

/** The entry with this set's reps/kg, kept as the server keeps them (shared/training/rules.ts). */
const withDetail = (entry: DayEntry, detail: SetDetail): DayEntry => ({
  ...entry,
  details: withSetDetail(entry.details, entry.setsDone, detail),
})

const isDone = (entry: DayEntry) => setsAreDone(entry.setsDone, entry.sets)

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

/** The day's progress: a segment per exercise that counts, filled once it is done. */
function DaySegments({ entries }: { entries: DayEntry[] }) {
  const done = entries.filter(isDone).length
  const t = useT()
  return (
    <div
      role="progressbar"
      aria-label={t.training.progress(done, entries.length)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round((done / entries.length) * 100)}
      className="flex gap-0.5 px-3"
    >
      {entries.map((entry, i) => (
        <span key={entry.exerciseId} className={cn('h-1 flex-1 rounded-full', i < done ? 'bg-success' : 'bg-success/20')} />
      ))}
    </div>
  )
}

/** "4 × 4–8", "1 × session", "" (an extra). */
const targetOf = (entry: DayEntry) => [entry.sets, entry.reps].filter(Boolean).join(' × ')

/** Today's set that beat the record before today, at today's setting (null: none). */
function recordOf(entry: DayEntry, exercise: Exercise | undefined) {
  if ((exercise?.track ?? 'sets') === 'sets') return null
  const todaysSets = entry.details.map((detail) => ({ ...detail, setting: entry.setting?.value ?? null }))
  return newRecord(todaysSets, entry.best ?? null, exercise?.setting?.harder ?? null)
}

/** How far an exercise is: a check when done, an arc for the sets done so far, a dashed ring before the first. */
function StatusRing({ entry }: { entry: DayEntry }) {
  const t = useT()
  if (isDone(entry)) return <CircleCheck role="img" aria-label={t.training.done} className="size-5 shrink-0 fill-success text-success-foreground" />
  const { min } = setRange(entry.sets)
  const share = Math.min(entry.setsDone / Math.max(min, 1), 1)
  const length = 2 * Math.PI * 8
  return (
    <svg viewBox="0 0 20 20" className="size-5 shrink-0" aria-hidden="true">
      <circle
        cx="10"
        cy="10"
        r="8"
        fill="none"
        strokeWidth="2.5"
        className={cn(share ? 'stroke-success/20' : 'stroke-border')}
        strokeDasharray={share ? undefined : '3 2.5'}
      />
      {share > 0 && (
        <circle
          cx="10"
          cy="10"
          r="8"
          fill="none"
          strokeWidth="2.5"
          className="stroke-success"
          strokeDasharray={`${share * length} ${length}`}
          transform="rotate(-90 10 10)"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

function NameBadges({ entry, record = false }: { entry: DayEntry; record?: boolean }) {
  const t = useT()
  return (
    <>
      {entry.optional && <Badge variant="outline">{t.common.optional}</Badge>}
      {entry.extra && <Badge variant="secondary">{t.training.badges.extra}</Badge>}
      {record && (
        <Badge>
          <Trophy /> {t.training.badges.newBest}
        </Badge>
      )}
    </>
  )
}

const rowButton = 'flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:underline'

/** An exercise still to do in one line: tapping it brings it up; one without reps to note logs a set from here. */
function LaterRow({ entry, exercise, onOpen, onLogSet }: { entry: DayEntry; exercise?: Exercise; onOpen: () => void; onLogSet: () => void }) {
  const quick = (exercise?.track ?? 'sets') === 'sets'
  const t = useT()
  const setting = settingText(entry.setting?.value, exercise?.setting)
  const summary = [entry.setsDone ? setsLabel(entry.setsDone, entry.sets) : targetOf(entry), setting].filter(Boolean).join(' · ')
  return (
    <li aria-label={entry.name} className="flex items-center gap-2.5 pr-2 pl-3.5">
      <StatusRing entry={entry} />
      <button type="button" className={rowButton} onClick={onOpen}>
        <span className="truncate font-semibold">{entry.name}</span>
        <NameBadges entry={entry} />
        {summary && <span className="truncate text-muted-foreground before:mr-1 before:content-['·']">{summary}</span>}
      </button>
      {quick ? (
        <Button
          variant="outline"
          size="icon-lg"
          className="rounded-full text-primary"
          aria-label={t.training.logSetOf(entry.setsDone + 1, entry.name)}
          onClick={onLogSet}
        >
          <Plus />
        </Button>
      ) : (
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
    </li>
  )
}

/** A done exercise in one line, what was done on the right; tapping it opens it here, to correct or add a set. */
function DoneRow({ entry, exercise, onOpen }: { entry: DayEntry; exercise?: Exercise; onOpen: () => void }) {
  const measure = exercise?.measure ?? 'reps'
  const t = useT()
  const sets = detailsLabel(entry.details, measure) || setsLabel(entry.setsDone, entry.sets)
  const summary = [sets, settingText(entry.setting?.value, exercise?.setting)].filter(Boolean).join(' · ')
  return (
    <li aria-label={entry.name} className="flex items-center gap-2.5 pr-3 pl-3.5">
      <StatusRing entry={entry} />
      <button type="button" aria-expanded={false} className={rowButton} onClick={onOpen}>
        <span className="max-w-[62%] shrink-0 truncate font-semibold">{entry.name}</span>
        <NameBadges entry={entry} />
        {recordOf(entry, exercise) && <Trophy role="img" aria-label={t.training.badges.newBest} className="size-4 shrink-0 text-success" />}
        <span className="min-w-0 flex-1 truncate text-right text-muted-foreground tabular-nums">{summary}</span>
      </button>
    </li>
  )
}

function SkippedRow({ entry, onUndo }: { entry: DayEntry; onUndo: () => void }) {
  const t = useT()
  return (
    <li aria-label={entry.name} className="flex min-h-11 items-center gap-2.5 pr-2 pl-3.5 text-muted-foreground">
      <X className="size-5 shrink-0 rounded-full border-2 border-dashed p-0.5" aria-hidden="true" />
      <span className="flex-1 truncate font-semibold">{entry.name}</span>
      <Badge variant="outline">{t.training.badges.skipped}</Badge>
      <Button variant="ghost" size="sm" onClick={onUndo}>
        <Undo2 /> {t.training.undoSkip}
      </Button>
    </li>
  )
}

/** A set in a tile: "12 × 20", "4+4", "45 s", "12 in 45 s"; "" for nothing noted. */
function tileText(detail: SetDetail | undefined, measure: Exercise['measure'], units: UnitSystem) {
  if (!detail) return ''
  const t = getT().sets
  const reps = detail.reps === null ? '' : detail.easierReps === null ? String(detail.reps) : `${detail.reps}+${detail.easierReps}`
  const amount =
    detail.timedReps != null
      ? reps
        ? t.inTime(String(detail.timedReps), `${reps} ${t.secondsUnit}`)
        : String(detail.timedReps)
      : reps && measure === 'seconds'
        ? `${reps} ${t.secondsUnit}`
        : reps
  if (detail.weightKg === null) return amount
  return amount ? `${amount} × ${loadText(detail.weightKg, units)}` : `${loadText(detail.weightKg, units)} ${weightUnit(units)}`
}

/**
 * One exercise opened: its sets as tiles (today's over last time's), the next set with − and + and one Log button that
 * logs it as it stands. 'focus' is the card on top (Up next); 'inline' a done exercise opened in its row. Done sets
 * are corrected and noted under Details.
 */
function EntryCard({
  variant,
  entry,
  exercise,
  bodyKg,
  date,
  onChange,
  onSaveTimer,
  onSaveSetting,
  onAddSetting,
  onRemove,
  onSkip,
  onChangeDetail,
  onLeaveField,
  onFold,
  next,
}: {
  variant: 'focus' | 'inline'
  entry: DayEntry
  exercise?: Exercise
  bodyKg: number | null // on this date, for % of body weight
  date: string
  onChange: (setsDone: number, values?: SetValues) => void
  onSaveTimer: (timer: Timer) => void
  onSaveSetting: (value: number | null, before?: number) => void
  onAddSetting: (setting: Setting | null) => Promise<boolean>
  onRemove: () => void
  onSkip: (skipped: boolean) => void
  onChangeDetail: (detail: SetDetail) => void
  onLeaveField: () => void
  onFold?: () => void // an inline card folds back into its row
  next?: { name: string; onGo: () => void } // once done on top: the exercise to go on to
}) {
  const [showDetails, setShowDetails] = useState(false)
  const [typedNext, setTypedNext] = useState<SetText>() // unset: the suggestion
  const [timerOpen, setTimerOpen] = useState(false)
  const [addingSetting, setAddingSetting] = useState(false)
  const [hintOpen, setHintOpen] = useState(false) // the hint in full, not cut to one line
  const units = useUnits()
  const unit = weightUnit(units)
  const t = useT()
  const tt = t.training
  const fields = tt.fields

  const measure = exercise?.measure ?? 'reps'
  const track: Track = exercise?.track ?? 'sets'
  const easier = exercise?.easier ?? null
  const target = targetOf(entry)
  const { min, max } = setRange(entry.sets)
  const done = isDone(entry)
  const focus = variant === 'focus'
  const tracked = track !== 'sets'
  const weighted = track !== 'amount' // Details of untracked exercises offer both
  const countsReps = measure === 'seconds' && !!exercise?.countsReps // reps within each held set too (hip dips)
  const seconds = measure === 'seconds'
  const suggestion = suggestedSet(entry)
  const nextText = typedNext ?? {
    reps: fieldText(suggestion.reps),
    kg: loadText(suggestion.weightKg, units),
    easier: fieldText(suggestion.easierReps),
    timed: fieldText(suggestion.timedReps ?? null),
  }
  const nextValues: SetValues = {
    reps: parseAmount(nextText.reps) ?? null,
    weightKg: weighted ? (parseKg(nextText.kg, units) ?? null) : null,
    easierReps: easier ? (parseAmount(nextText.easier) ?? null) : null,
    timedReps: countsReps ? (parseAmount(nextText.timed) ?? null) : null,
  }
  const canSkip = entry.setsDone === 0 && !entry.extra
  const setting = exercise?.setting ?? null // what makes it harder without kg; its value is the day's, not per set
  // done sets to correct, or a setting to add (kept open while it is filled in: its name alone already saves it)
  const hasDetails = entry.setsDone > 0 || (tracked && !!exercise && (!setting || addingSetting))
  const withSetting = (text: string, value: number | null | undefined) => [text, settingText(value, setting)].filter(Boolean).join(' · ')
  const lastTime = tracked && entry.previous ? withSetting(detailsLabel(entry.previous.details, measure, units), entry.previous.setting) : ''
  // The personal record before today, to beat; not repeated when it was set last time (that line shows it).
  const best = tracked && entry.best && entry.best.date !== entry.previous?.date ? entry.best : null
  const record = recordOf(entry, exercise)
  const hint = done ? null : progressionHint(entry, measure, track, setting, units)
  // % of body weight, for exercises whose kg are added to it: the heaviest set last time, the record.
  const ofBody = (kg: number | null, body: number | null | undefined) => {
    const percent = exercise?.bodyweight ? percentOfBody(kg, body) : null
    return percent === null ? '' : ` · ${tt.percentOfBody(formatNumber(percent, { digits: 0 }))}`
  }
  const lastKg =
    entry.previous?.details.reduce<number | null>((max, d) => (d.weightKg !== null && (max === null || d.weightKg > max) ? d.weightKg : max), null) ?? null
  const timer = timerFor(exercise, entry.reps)
  const hasTimer = offersTimer(exercise, entry.reps)
  const nextSet = entry.setsDone + 1
  const nextLabel = tracked ? setLabel(nextValues, measure, units) : ''
  // A tile per planned set (the ones over the lower end dashed), more once more are done; an extra shows the next too.
  const tiles = Array.from({ length: entry.sets ? Math.max(max, entry.setsDone) : nextSet }, (_, i) => i + 1)

  function addSet() {
    if (!tracked) return onChange(nextSet)
    onChange(nextSet, nextValues)
    setTypedNext(undefined)
  }

  const steppers = tracked
    ? [
        <Stepper
          key="reps"
          label={seconds ? fields.seconds : fields.repsShort}
          field={fields.of(seconds ? fields.seconds : fields.reps, fields.nextSet)}
          text={nextText.reps}
          step={seconds ? 5 : 1}
          min={0}
          parse={parseAmount}
          onChange={(reps) => setTypedNext({ ...nextText, reps })}
        />,
        easier && (
          <Stepper
            key="easier"
            label={easier}
            field={fields.of(fields.easier(easier, seconds), fields.nextSet)}
            text={nextText.easier}
            step={seconds ? 5 : 1}
            min={0}
            parse={parseAmount}
            onChange={(text) => setTypedNext({ ...nextText, easier: text })}
          />
        ),
        countsReps && (
          <Stepper
            key="timed"
            label={fields.timedShort}
            field={fields.of(fields.timed, fields.nextSet)}
            text={nextText.timed}
            step={1}
            min={0}
            parse={parseAmount}
            onChange={(timed) => setTypedNext({ ...nextText, timed })}
          />
        ),
        weighted && (
          <Stepper
            key="kg"
            label={unit}
            field={fields.of(unit, fields.nextSet)}
            text={nextText.kg}
            step={loadStep(parseLoad(nextText.kg, units) ?? 0, units)}
            parse={(text) => parseLoad(text, units)}
            decimal
            onChange={(kg) => setTypedNext({ ...nextText, kg })}
          />
        ),
      ].filter(Boolean)
    : []
  // One amount (reps) sits beside Log without its label (Log names it); more get their own row, labelled.
  const beside = steppers.length === 1
  const meta = [target, entry.notes].filter(Boolean).join(' · ')

  return (
    <li aria-label={entry.name} className={cn(!focus && 'px-3.5 py-2.5')}>
      <Card
        size="sm"
        className={cn(
          'transition-colors',
          !focus && 'overflow-visible bg-transparent py-0 ring-0 [--card-spacing:0]',
          focus && (done ? 'bg-success/10 ring-success/40' : 'shadow-sm ring-primary/45'),
        )}
      >
        <CardContent className="flex flex-col gap-2.5">
          <div className="flex items-start gap-1">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1 pt-1">
              {focus && (
                <h3 className={cn('text-[11px] font-bold tracking-wider uppercase', done ? 'text-success' : 'text-primary')}>
                  {done ? tt.justDone : tt.upNext}
                </h3>
              )}
              <span className="text-base leading-snug font-semibold">{entry.name}</span>
              <NameBadges entry={entry} record={!!record} />
            </div>
            {hasTimer && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setTimerOpen(true)}>
                <TimerIcon /> {tt.timer}
              </Button>
            )}
            {canSkip && (
              <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onSkip(true)}>
                {tt.skip}
              </Button>
            )}
            {done && <CircleCheck role="img" aria-label={tt.done} className="mt-1 size-5 shrink-0 text-success" />}
            {entry.extra && (
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={tt.removeExtra} onClick={onRemove}>
                <X />
              </Button>
            )}
            {onFold && (
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={tt.fold} onClick={onFold}>
                <ChevronUp />
              </Button>
            )}
          </div>

          {(meta || setting) && (
            <div className="-mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              {meta && <span>{meta}</span>}
              {setting && (
                <SettingField
                  key={`${date} ${entry.setting?.value} ${entry.setting?.since}`}
                  setting={setting}
                  name={entry.name}
                  date={date}
                  current={entry.setting ?? null}
                  // the days logged before get no value of their own until asked once, on the day of the first one
                  askBefore={!!entry.previous && entry.previous.setting == null}
                  onSave={onSaveSetting}
                />
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground tabular-nums">{setsLabel(entry.setsDone, entry.sets)}</span>
              {lastTime && (
                <span>
                  {' · '}
                  {tt.lastTime(formatWeekdayShort(entry.previous!.date))}
                  <span className="font-medium text-foreground tabular-nums">{lastTime}</span>
                  {ofBody(lastKg, entry.previous!.bodyKg)}
                  {entry.previous!.rpe != null && ` · RPE ${entry.previous!.rpe}`}
                </span>
              )}
              {best && (
                <span>
                  {' · '}
                  {tt.best(formatShortDay(best.date))}
                  <span className="font-medium text-foreground tabular-nums">{withSetting(setLabel(best, measure, units), best.setting)}</span>
                  {ofBody(best.weightKg, best.bodyKg)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {tiles.map((n) => {
                const doneSet = n <= entry.setsDone
                const today = doneSet
                  ? tileText(
                      entry.details.find((d) => d.setNumber === n),
                      measure,
                      units,
                    ) || '✓'
                  : n === nextSet
                    ? tt.tileNext
                    : '–'
                const was = tracked
                  ? tileText(
                      entry.previous?.details.find((d) => d.setNumber === n),
                      measure,
                      units,
                    )
                  : ''
                return (
                  <div
                    key={n}
                    className={cn(
                      'flex h-10 min-w-0 flex-col items-center justify-center rounded-lg border px-1 text-center leading-tight',
                      doneSet ? 'border-success/30 bg-success/10' : n === nextSet ? 'border-primary bg-background' : 'bg-background',
                      !doneSet && n > min && 'border-dashed',
                    )}
                  >
                    <span className={cn('flex items-center gap-1 text-[13px] font-semibold tabular-nums', !doneSet && 'font-medium text-muted-foreground')}>
                      {today}
                      {doneSet && record?.setNumber === n && <Trophy role="img" aria-label={tt.badges.newBest} className="size-3 text-success" />}
                    </span>
                    {was && <span className="max-w-full truncate text-[11px] text-muted-foreground tabular-nums">{tt.tileWas(was)}</span>}
                  </div>
                )
              })}
            </div>
          </div>

          {hint && (
            <div className="flex items-center gap-2 rounded-lg bg-primary/10 py-1.5 pr-2.5 pl-2 text-[13px]" aria-label={tt.nextStep}>
              <TrendingUp className="size-3.5 shrink-0 text-primary" />
              <button
                type="button"
                className={cn('min-w-0 flex-1 text-left outline-none', !hintOpen && 'truncate')}
                aria-expanded={hintOpen}
                onClick={() => setHintOpen(!hintOpen)}
              >
                {hint.text}
                {hint.kind === 'heavier' && exercise?.bodyweight && bodyKg
                  ? ` (${tt.percentOfBody(formatNumber(percentOfBody(hint.kg, bodyKg) ?? 0, { digits: 0 }))})`
                  : ''}
              </button>
              {hint.kind === 'setting' && (
                <Button variant="link" size="sm" className="h-auto shrink-0 p-0 font-semibold" onClick={() => onSaveSetting(hint.value)}>
                  {tt.use(settingText(hint.value, setting))}
                </Button>
              )}
              {hint.kind === 'heavier' && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto shrink-0 p-0 font-semibold"
                  onClick={() => setTypedNext({ ...nextText, kg: loadText(hint.kg, units) })}
                >
                  {tt.use(`${loadText(hint.kg, units)} ${unit}`)}
                </Button>
              )}
            </div>
          )}

          {easier && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetEasier(entry.name, easier)}</div>}
          {countsReps && <div className="-mb-1 text-center text-xs text-muted-foreground">{tt.eachSetTimed}</div>}
          {!beside && steppers.length > 0 && <div className="grid grid-cols-2 gap-2">{steppers}</div>}
          <div className="flex items-center gap-2">
            {beside && <div className="[&_.stepper-label]:sr-only">{steppers}</div>}
            <Button size="lg" variant={done ? 'outline' : 'default'} className="h-11 min-w-0 flex-1 text-[15px]" onClick={addSet}>
              <Check />
              <span className="truncate">{tt.logSet(nextSet, nextLabel)}</span>
            </Button>
          </div>

          {(entry.setsDone > 0 || hasDetails) && (
            <div className="-my-1 flex justify-center gap-1">
              {entry.setsDone > 0 && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onChange(entry.setsDone - 1)}>
                  <Undo2 /> {tt.undoSet(entry.setsDone)}
                </Button>
              )}
              {hasDetails && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" aria-expanded={showDetails} onClick={() => setShowDetails(!showDetails)}>
                  {tt.details} {showDetails ? <ChevronUp /> : <ChevronDown />}
                </Button>
              )}
            </div>
          )}

          {showDetails && hasDetails && (
            <div className="flex flex-col gap-2 border-t pt-2.5">
              {Array.from({ length: entry.setsDone }, (_, i) => i + 1).map((setNumber) => (
                <DoneSetRow
                  key={setNumber}
                  setNumber={setNumber}
                  measure={measure}
                  weighted={weighted}
                  easier={easier}
                  countsReps={countsReps}
                  detail={entry.details.find((detail) => detail.setNumber === setNumber)}
                  onChange={(values) => onChangeDetail({ setNumber, ...values })}
                  onLeave={onLeaveField}
                />
              ))}
              {tracked &&
                exercise &&
                (addingSetting || !setting) &&
                // stays open while it is filled in: the name alone already saves it
                (addingSetting ? (
                  <div className="flex flex-col gap-1.5">
                    <SettingInputs setting={setting} onSave={onAddSetting} autoFocus />
                    <Button variant="ghost" size="sm" className="self-end text-muted-foreground" onClick={() => setAddingSetting(false)}>
                      {t.common.done}
                    </Button>
                  </div>
                ) : (
                  <Button variant="link" size="sm" className="h-auto self-start p-0 text-xs text-muted-foreground" onClick={() => setAddingSetting(true)}>
                    {tt.addSetting(unit)}
                  </Button>
                ))}
            </div>
          )}

          {done && next && (
            <Button variant="default" size="lg" className="h-11" onClick={next.onGo}>
              {tt.goNext(next.name)} <ChevronRight />
            </Button>
          )}
        </CardContent>
      </Card>
      {hasTimer && (
        <HangTimer
          open={timerOpen}
          onOpenChange={setTimerOpen}
          name={entry.name}
          timer={timer}
          onSaveTimer={onSaveTimer}
          setsDone={entry.setsDone}
          setsPlanned={entry.sets ? max : null}
          load={weighted && tracked && parseKg(nextText.kg, units) ? tt.withLoad(`${nextText.kg.trim()} ${unit}`) : ''}
          onSetDone={(seconds) => {
            if (!tracked) return onChange(entry.setsDone + 1)
            onChange(entry.setsDone + 1, {
              reps: seconds ?? parseAmount(nextText.reps) ?? null,
              weightKg: weighted ? (parseKg(nextText.kg, units) ?? null) : null,
              easierReps: null,
              timedReps: countsReps ? (parseAmount(nextText.timed) ?? null) : null,
            })
          }}
        />
      )}
    </li>
  )
}

/** A field of the next set between − and +: + on an empty field starts from 0; − stops at min. */
function Stepper({
  label,
  field,
  text,
  step,
  min,
  parse,
  decimal = false,
  onChange,
}: {
  label: string // above it: "Reps", "kg"
  field: string // the field's name: "Reps of next set"
  text: string
  step: number
  min?: number
  parse: (text: string) => number | null | undefined
  decimal?: boolean
  onChange: (text: string) => void
}) {
  const value = parse(text)
  const by = (delta: number) => onChange(fieldText(Math.round(((typeof value === 'number' ? value : 0) + delta) * 100) / 100))
  const t = useT().training.fields
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5">
      <span className="stepper-label max-w-full truncate text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-10 rounded-full"
          aria-label={t.less(label)}
          disabled={typeof value !== 'number' || (min !== undefined && value - step < min)}
          onClick={() => by(-step)}
        >
          <Minus />
        </Button>
        <Input
          inputMode={decimal ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          className="h-10 w-12 bg-background px-1 text-center text-base font-semibold tabular-nums"
          aria-label={field}
          aria-invalid={value === undefined}
          placeholder="–"
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button type="button" variant="outline" size="icon-lg" className="size-10 rounded-full" aria-label={t.more(label)} onClick={() => by(step)}>
          <Plus />
        </Button>
      </div>
    </div>
  )
}

/**
 * The setting of an exercise on this day (feet to hands: 55 cm): it stays from the day it was set, so it is changed
 * only on the day of a level-up. Saved when the field is left or Enter is pressed; emptied, it takes back the change
 * made on this day (the one before applies again).
 */
function SettingField({
  setting,
  name,
  date,
  current,
  askBefore,
  onSave,
}: {
  setting: NonNullable<Exercise['setting']>
  name: string
  date: string
  current: { value: number; since: string } | null
  askBefore: boolean // nothing noted before this day although it was logged before
  onSave: (value: number | null, before?: number) => void
}) {
  const [text, setText] = useState(fieldText(current?.value ?? null))
  const [beforeText, setBeforeText] = useState('')
  const before = parseSetting(beforeText)
  const parsed = parseSetting(text)
  const changedToday = current?.since === date
  const t = useT()
  const tt = t.training.setting

  function save() {
    if (parsed === undefined) return
    if (parsed === (current?.value ?? null)) return setText(fieldText(current?.value ?? null))
    if (parsed === null && !changedToday) return setText(fieldText(current?.value ?? null)) // nothing of this day to take back
    onSave(parsed)
  }

  return (
    <>
      <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="shrink-0">{setting.name}</span>
        <Input
          aria-label={tt.of(setting.name, name)}
          inputMode="decimal"
          enterKeyHint="done"
          className="h-7 w-14 bg-background text-center text-sm text-foreground tabular-nums"
          placeholder="–"
          value={text}
          aria-invalid={parsed === undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {setting.unit && <span>{setting.unit}</span>}
        <span>
          {current === null ? tt.notSet : changedToday ? tt.changedToday : tt.since(formatShortDay(current.since))}
          {' · '}
          {tt.harder(setting.harder)}
        </span>
      </label>
      {changedToday && askBefore && current && (
        <form
          className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault()
            if (typeof before === 'number') onSave(current.value, before)
          }}
        >
          <span className="shrink-0">{tt.beforeToday}</span>
          <Input
            aria-label={tt.beforeOf(setting.name, name)}
            inputMode="decimal"
            className="h-8 w-16 bg-background text-center text-sm text-foreground tabular-nums"
            placeholder="–"
            value={beforeText}
            aria-invalid={before === undefined}
            onChange={(e) => setBeforeText(e.target.value)}
          />
          {setting.unit && <span>{setting.unit}</span>}
          <Button type="submit" variant="outline" size="sm" className="h-8" disabled={typeof before !== 'number'}>
            {t.common.save}
          </Button>
          <span className="basis-full">{tt.beforeNote}</span>
        </form>
      )}
    </>
  )
}

/**
 * The end of the day: how hard it felt (session RPE 1–10), asked once sets are done: one row per exercise with its own
 * effort (bouldering), one for all the others; tapping the chosen number again clears it. And the day's note.
 */
function FinishCard({
  day,
  exercises,
  onSaveEffort,
  onSaveNote,
}: {
  day: Day
  exercises: Exercise[]
  onSaveEffort: (exerciseId: number, rpe: number | null) => void
  onSaveNote: (note: string) => void
}) {
  const efforts = day.efforts ?? []
  const t = useT().training.effort
  const own = (exerciseId: number) => exercises.find((e) => e.id === exerciseId)?.ownEffort ?? false
  const given = (exerciseId: number) => efforts.some((e) => e.exerciseId === exerciseId)
  const rows: { exerciseId: number; label: string }[] = day.entries
    .filter((entry) => own(entry.exerciseId) && (entry.setsDone > 0 || given(entry.exerciseId)))
    .map((entry) => ({ exerciseId: entry.exerciseId, label: entry.name }))
  if (day.entries.some((entry) => !own(entry.exerciseId) && entry.setsDone > 0) || given(0))
    rows.push({ exerciseId: 0, label: rows.length ? t.rest : t.training })
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2.5">
        {rows.map((row) => (
          <EffortRow
            key={row.exerciseId}
            // one row for all: just "Effort"
            label={row.label}
            shown={rows.length === 1 && row.exerciseId === 0 ? t.effort : row.label}
            effort={efforts.find((e) => e.exerciseId === row.exerciseId)}
            onSave={(rpe) => onSaveEffort(row.exerciseId, rpe)}
          />
        ))}
        <DayNote note={day.note} onSave={onSaveNote} />
      </CardContent>
    </Card>
  )
}

function EffortRow({ label, shown, effort, onSave }: { label: string; shown: string; effort: Effort | undefined; onSave: (rpe: number | null) => void }) {
  const t = useT().training.effort
  return (
    <div role="group" aria-label={t.group(label)} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">{shown}</span>
        <span className="text-xs text-muted-foreground">{effort ? t.given(effort.rpe, t.words[effort.rpe]) : t.ask}</span>
      </div>
      <div className="grid grid-cols-10 gap-0.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((rpe) => (
          <button
            key={rpe}
            type="button"
            aria-pressed={effort?.rpe === rpe}
            aria-label={`RPE ${rpe}`}
            onClick={() => onSave(effort?.rpe === rpe ? null : rpe)}
            className={cn(
              'h-8 rounded-md border text-sm font-medium tabular-nums transition-colors',
              effort?.rpe === rpe ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
            )}
          >
            {rpe}
          </button>
        ))}
      </div>
    </div>
  )
}

type SetText = { reps: string; kg: string; easier: string; timed: string } // as typed

/**
 * The reps (or seconds) and kg of one done set, both optional. Shows what is typed; passes numbers on once both fields
 * hold one (or nothing), so "22," waits for its decimal.
 */
function DoneSetRow({
  setNumber,
  detail,
  measure,
  weighted,
  easier,
  countsReps,
  onChange,
  onLeave,
}: {
  setNumber: number
  detail: SetDetail | undefined
  measure: Exercise['measure']
  weighted: boolean
  easier: Exercise['easier']
  countsReps: boolean
  onChange: (values: SetValues) => void
  onLeave: () => void
}) {
  const units = useUnits()
  const reps = detail?.reps ?? null
  const weightKg = detail?.weightKg ?? null
  const easierReps = detail?.easierReps ?? null
  const timedReps = detail?.timedReps ?? null
  const [text, setText] = useState<SetText>({
    reps: fieldText(reps),
    kg: loadText(weightKg, units),
    easier: fieldText(easierReps),
    timed: fieldText(timedReps),
  })
  const typed = useRef({ reps, weightKg, easierReps, timedReps }) // the numbers the fields hold
  const fields = useT().training.fields

  // Values that come from elsewhere (a reload, another phone) replace the fields; the user's own typing comes back
  // here as the same numbers and is left alone.
  useEffect(() => {
    if (reps !== typed.current.reps) setText((text) => ({ ...text, reps: fieldText(reps) }))
    if (weightKg !== typed.current.weightKg) setText((text) => ({ ...text, kg: loadText(weightKg, units) }))
    if (easierReps !== typed.current.easierReps) setText((text) => ({ ...text, easier: fieldText(easierReps) }))
    if (timedReps !== typed.current.timedReps) setText((text) => ({ ...text, timed: fieldText(timedReps) }))
    typed.current = { reps, weightKg, easierReps, timedReps }
  }, [reps, weightKg, easierReps, timedReps])

  function change(changed: SetText) {
    setText(changed)
    const values = {
      reps: parseAmount(changed.reps),
      weightKg: parseKg(changed.kg, units),
      easierReps: parseAmount(changed.easier),
      timedReps: parseAmount(changed.timed),
    }
    if (Object.values(values).includes(undefined)) return
    typed.current = values as SetValues
    if (values.reps !== reps || values.weightKg !== weightKg || values.easierReps !== easierReps || values.timedReps !== timedReps)
      onChange(values as SetValues)
  }

  return (
    <SetFields
      label={fields.setLabel(setNumber)}
      name={fields.set(setNumber)}
      measure={measure}
      weighted={weighted}
      easier={easier}
      countsReps={countsReps}
      text={text}
      onChange={change}
      onLeave={onLeave}
    />
  )
}

/**
 * The fields of one set: reps (or seconds), "+" the easier variation's reps for exercises with one, the reps within
 * the seconds for held exercises that count them, and, for weighted exercises, kg. Comma or point both work.
 */
function SetFields({
  label,
  name,
  measure,
  weighted,
  easier,
  countsReps,
  text,
  onChange,
  onLeave,
}: {
  label: string
  name: string // in the field names: "Reps of set 2"
  measure: Exercise['measure']
  weighted: boolean
  easier: Exercise['easier']
  countsReps: boolean
  text: SetText
  onChange: (text: SetText) => void
  onLeave?: () => void
}) {
  // Opaque, so they show on a done card's green too; narrower when a set has two amounts, so a row still fits a phone.
  const field = cn('h-9 bg-background text-center tabular-nums', easier || countsReps ? 'w-12' : 'w-16')
  const units = useUnits()
  const t = useT().training.fields
  const seconds = measure === 'seconds'
  const unit = seconds ? t.secondsUnit : t.repsUnit
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
      <Input
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        className={field}
        aria-label={t.of(seconds ? t.seconds : t.reps, name)}
        aria-invalid={parseAmount(text.reps) === undefined}
        value={text.reps}
        onChange={(e) => onChange({ ...text, reps: e.target.value })}
        onBlur={onLeave}
      />
      {easier && (
        <>
          <span className="shrink-0 text-muted-foreground">+</span>
          <Input
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(t.easier(easier, seconds), name)}
            aria-invalid={parseAmount(text.easier) === undefined}
            value={text.easier}
            onChange={(e) => onChange({ ...text, easier: e.target.value })}
            onBlur={onLeave}
          />
        </>
      )}
      <span className="w-7 shrink-0 text-xs text-muted-foreground">{unit}</span>
      {countsReps && (
        <>
          <Input
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(t.timed, name)}
            aria-invalid={parseAmount(text.timed) === undefined}
            value={text.timed}
            onChange={(e) => onChange({ ...text, timed: e.target.value })}
            onBlur={onLeave}
          />
          <span className="w-7 shrink-0 text-xs text-muted-foreground">{t.repsUnit}</span>
        </>
      )}
      {weighted && (
        <>
          <Input
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(weightUnit(units), name)}
            aria-invalid={parseKg(text.kg, units) === undefined}
            value={text.kg}
            onChange={(e) => onChange({ ...text, kg: e.target.value })}
            onBlur={onLeave}
          />
          <span className="shrink-0 text-xs text-muted-foreground">{weightUnit(units)}</span>
        </>
      )}
    </div>
  )
}

/**
 * The last line of the day's list. It opens a sheet from the bottom with the exercises not on the day yet; one tap
 * adds one for this day only. (A sheet, not a select: a select's list opens unreliably low on the page.)
 */
function AddExtraForm(props: {
  exercises: Exercise[]
  onAdd: (exerciseId: number) => void
  onOpenLibrary?: () => void // given while there are no exercises at all: the empty picker offers the library
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const wanted = query.trim().toLocaleLowerCase()
  const shown = props.exercises.filter((exercise) => exercise.name.toLocaleLowerCase().includes(wanted))
  const t = useT().training.extra

  function show(next: boolean) {
    setOpen(next)
    if (!next) setQuery('')
  }

  return (
    <div className={props.className}>
      <button
        type="button"
        className="flex min-h-11 w-full items-center gap-2.5 px-3.5 text-left text-muted-foreground outline-none focus-visible:underline"
        onClick={() => show(true)}
      >
        <Plus className="size-5 shrink-0 rounded-full border border-dashed p-0.5" aria-hidden="true" />
        {t.add}
      </button>
      <Sheet open={open} onOpenChange={show}>
        <SheetContent
          side="center"
          className="mx-auto max-h-[80dvh] max-w-xl gap-0 overflow-hidden"
          onOpenAutoFocus={(e) => {
            if (!search.current) return focusSheet(e)
            e.preventDefault()
            search.current.focus()
          }}
        >
          <div className="flex flex-col gap-2 border-b px-4 pt-4 pb-3 pr-12">
            <SheetTitle>{t.add}</SheetTitle>
            <SheetDescription className="sr-only">{t.description}</SheetDescription>
            {props.exercises.length > 0 && (
              <Input ref={search} type="search" aria-label={t.find} placeholder={t.find} value={query} onChange={(e) => setQuery(e.target.value)} />
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {shown.length > 0 ? (
              <ul className="divide-y">
                {shown.map((exercise) => (
                  <li key={exercise.id}>
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center gap-2 px-4 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                      onClick={() => {
                        props.onAdd(exercise.id)
                        show(false)
                      }}
                    >
                      {exercise.name}
                    </button>
                  </li>
                ))}
              </ul>
            ) : props.onOpenLibrary ? (
              <div className="flex flex-col items-center gap-3 px-4 py-6 text-center text-muted-foreground">
                <p>{t.noExercises}</p>
                <Button
                  variant="outline"
                  className="h-11 text-foreground"
                  onClick={() => {
                    show(false)
                    props.onOpenLibrary?.()
                  }}
                >
                  <Library /> {t.fromLibrary}
                </Button>
              </div>
            ) : (
              <p className="px-4 py-6 text-center text-muted-foreground">{props.exercises.length ? t.noMatch(query) : t.allOnDay}</p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}

function DayNote(props: { note: string; onSave: (note: string) => void }) {
  const [note, setNote] = useState(props.note)
  const t = useT().training.note
  return (
    <Textarea
      aria-label={t.label}
      placeholder={t.placeholder}
      rows={1}
      className="min-h-9 bg-background py-1.5"
      value={note}
      onChange={(e) => setNote(e.target.value)}
      onBlur={() => note !== props.note && props.onSave(note)}
    />
  )
}

/** The muscle groups furthest behind shown, all of them on demand. */
const behindShown = 3

function WeekTotals({ week }: { week: Week }) {
  const [all, setAll] = useState(false)
  const reached = week.groups.filter((group) => group.setsDone >= weeklyZone.min).length
  const behind = week.groups
    .filter((group) => group.setsDone < weeklyZone.min)
    .sort((a, b) => a.setsDone - b.setsDone)
    .slice(0, behindShown)
  const shown = all ? week.groups : behind
  const count = week.groups.length
  const t = useT().training.week
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <div>
          <div className="flex items-baseline gap-1.5">
            <h3 className="text-sm font-semibold">{t.title}</h3>
            <span className="flex-1 text-sm text-muted-foreground">{count > 0 && t.reached(reached, count, weeklyZone.min)}</span>
            {count > behind.length && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                aria-expanded={all}
                aria-label={all ? t.onlyBehind : t.allGroups(count)}
                onClick={() => setAll(!all)}
              >
                {all ? t.fewer : t.all(count)}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t.aim(`${formatShortDay(week.start)} – ${formatShortDay(week.end)}`, weeklyZone.min, weeklyZone.max)}
          </p>
        </div>
        {shown.length > 0 && (
          <table className="w-full text-[13px]">
            {all && (
              <thead aria-hidden="true">
                <tr>
                  <td />
                  <td>
                    <ZoneScale />
                  </td>
                  <td colSpan={3} />
                </tr>
              </thead>
            )}
            <tbody>
              {shown.map((group) => (
                <tr key={group.id} className={cn(group.setsDone === 0 && 'text-muted-foreground')}>
                  <td className="w-26 py-1 pr-2 leading-tight">{group.name}</td>
                  <td className="w-full py-1" aria-hidden="true">
                    <ZoneMeter setsDone={group.setsDone} setsPlanned={group.setsPlanned} />
                  </td>
                  <td className="py-1 pl-2 text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold">{group.setsDone}</span> / {weeklyZone.min}
                  </td>
                  <td className="py-1 pl-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {group.setsPlanned > 0 && t.planned(group.setsPlanned)}
                  </td>
                  <td className="w-4 py-1 pl-1">
                    <ZoneIcon setsDone={group.setsDone} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {all && (
          <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm bg-success" />
              {t.legendDone}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm" style={{ backgroundImage: plannedStripes }} />
              {t.legendPlanned}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm bg-primary/20" />
              {t.zone(weeklyZone.min, weeklyZone.max)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-0.5 rounded-full bg-foreground" />
              {t.goal(weeklyZone.min)}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The bars run from 0 to a bit above the zone, so sets over the top still show. */
const meterMax = weeklyZone.max + 2
const meterPercent = (sets: number) => `${(Math.min(sets, meterMax) / meterMax) * 100}%`
const plannedStripes = 'repeating-linear-gradient(-45deg, var(--primary) 0 2px, color-mix(in oklab, var(--primary) 25%, transparent) 2px 5px)'

/** Set numbers above the bars: 0, the goal (bold) and the top of the zone. */
function ZoneScale() {
  const ticks = [
    { sets: 0, className: 'translate-x-0' },
    { sets: weeklyZone.min, className: '-translate-x-1/2 font-semibold text-foreground' },
    { sets: weeklyZone.max, className: '-translate-x-1/2' },
  ]
  return (
    <div className="relative h-4 text-xs text-muted-foreground tabular-nums">
      {ticks.map((tick) => (
        <span key={tick.sets} className={cn('absolute top-0', tick.className)} style={{ left: meterPercent(tick.sets) }}>
          {tick.sets}
        </span>
      ))}
    </div>
  )
}

/** Track with the zone shaded and a line at the goal; done sets solid green, still planned ones striped. */
function ZoneMeter({ setsDone, setsPlanned }: { setsDone: number; setsPlanned: number }) {
  return (
    <div className="relative">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 bg-primary/20"
          style={{ left: meterPercent(weeklyZone.min), width: `calc(${meterPercent(weeklyZone.max)} - ${meterPercent(weeklyZone.min)})` }}
        />
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: meterPercent(setsDone + setsPlanned), backgroundImage: plannedStripes }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: meterPercent(setsDone) }} />
      </div>
      <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: meterPercent(weeklyZone.min) }} />
    </div>
  )
}

function ZoneIcon({ setsDone }: { setsDone: number }) {
  const t = useT().training.week
  if (setsDone > weeklyZone.max) return <ArrowUp role="img" aria-label={t.above(weeklyZone.max)} className="size-4 text-muted-foreground" />
  if (setsDone >= weeklyZone.min) return <CircleCheck role="img" aria-label={t.inZone} className="size-4 text-success" />
  return null
}
