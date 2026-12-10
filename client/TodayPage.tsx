import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert, CircleCheck, Minus, Plus, Timer as TimerIcon, TrendingUp, Trophy, Undo2, X } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Progress } from '@/components/ui/progress'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { addDays, formatDay, formatShortDay, formatWeekdayShort } from './dates.ts'
import { useDayData } from './day-data.ts'
import { NotLoaded } from './NotLoaded.tsx'
import { HangTimer } from './HangTimer.tsx'
import { SettingInputs } from './SettingInputs.tsx'
import { percentOfBody, progressionHint } from './progression.ts'
import { offersTimer, timerFor } from './timer.ts'
import { weekOf } from '../server/dates.ts'
import { detailsWithin, isDone as setsAreDone, newRecord, setRange, withSetDetail, type SetValues } from '../server/training/rules.ts'
import { detailsLabel, fieldText, parseAmount, parseKg, parseSetting, setLabel, setsLabel, settingText, suggestedSet, weeklyZone } from './sets.ts'
import type { Day, DayEntry, Effort, Exercise, SetDetail, Setting, Timer, Track, Week } from './types.ts'

/** The entry with this set's reps/kg, kept as the server keeps them (server/training/rules.ts). */
const withDetail = (entry: DayEntry, detail: SetDetail): DayEntry => ({
  ...entry,
  details: withSetDetail(entry.details, entry.setsDone, detail),
})

const isDone = (entry: DayEntry) => setsAreDone(entry.setsDone, entry.sets)

/** Entries that count for the day's progress: not skipped, and optional ones only once done. */
const counts = (entry: DayEntry) => !entry.skipped && (!entry.optional || isDone(entry))

export function TodayPage({ today }: { today: string }) {
  const [date, setDate] = useState(today)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')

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

  useEffect(() => {
    api.get<Exercise[]>('/api/exercises').then(setExercises)
  }, [])

  function send(request: () => Promise<unknown>, afterwards = () => {}) {
    queue.current = queue.current.then(request).then(
      () => {
        setError('')
        afterwards()
      },
      () => {
        setError('Could not save. Showing what is saved.')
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

  // An extra is a log entry for this date only: it never touches the plan.
  function addExtra(exerciseId: number) {
    const optimistic = { name: exercises.find((exercise) => exercise.id === exerciseId)?.name } // its name while offline
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}`, { setsDone: 0 }, { optimistic }), day.reload)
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

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-lg" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <div className="flex flex-1 flex-col items-center">
          <h2 className="text-lg font-semibold">{formatDay(date)}</h2>
          {date === today ? (
            <p className="text-sm text-muted-foreground">Today</p>
          ) : (
            <Button variant="link" size="sm" className="h-5 px-0" onClick={() => setDate(today)}>
              Today
            </Button>
          )}
        </div>
        <Button variant="ghost" size="icon-lg" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
          <ChevronRight />
        </Button>
      </div>

      {day.failed && <NotLoaded what="This day's training" onRetry={day.reload} />}
      {shownDay?.entries.length === 0 && (
        <Card>
          <CardContent className="py-6 text-center text-muted-foreground">Nothing planned.</CardContent>
        </Card>
      )}

      {shownDay && shownDay.entries.some(counts) && <DayProgress entries={shownDay.entries.filter(counts)} />}

      <ul className="flex flex-col gap-3">
        {shownDay?.entries.map((entry) => (
          <EntryCard
            key={entry.exerciseId}
            entry={entry}
            onChange={(setsDone, values) => changeSetsDone(entry.exerciseId, setsDone, values)}
            measure={exerciseOf(entry.exerciseId)?.measure ?? 'reps'}
            track={exerciseOf(entry.exerciseId)?.track ?? 'sets'}
            easier={exerciseOf(entry.exerciseId)?.easier ?? null}
            exercise={exerciseOf(entry.exerciseId)}
            bodyKg={shownDay.bodyKg ?? null}
            onSaveTimer={(timer) => saveTimer(entry.exerciseId, timer)}
            date={date}
            onSaveSetting={(value, before) => saveSetting(entry.exerciseId, value, before)}
            onAddSetting={(setting) => saveExerciseSetting(entry.exerciseId, setting)}
            onRemove={() => removeExtra(entry.exerciseId)}
            onSkip={(skipped) => setSkipped(entry.exerciseId, skipped)}
            onChangeDetail={(detail) => changeDetail(entry.exerciseId, detail)}
            onLeaveField={flushDetails}
          />
        ))}
      </ul>

      {shownDay && (
        <>
          <AddExtraForm
            exercises={exercises
              .filter(
                (exercise) => !exercise.archived && !shownDay.entries.some((entry) => entry.exerciseId === exercise.id),
              )
              .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))}
            onAdd={addExtra}
          />
          <EffortCard day={shownDay} exercises={exercises} onSave={saveEffort} />
          <DayNote key={date} note={shownDay.note} onSave={saveNote} />
        </>
      )}

      {week.data && <WeekTotals week={week.data} />}
    </div>
  )
}

function DayProgress({ entries }: { entries: DayEntry[] }) {
  const done = entries.filter(isDone).length
  return (
    <div className="flex items-center gap-3 px-1">
      <Progress value={Math.round((done / entries.length) * 100)} className="h-2 bg-primary/15" />
      <span className="shrink-0 text-sm font-medium tabular-nums">
        {done} of {entries.length} done
      </span>
    </div>
  )
}

/**
 * One exercise of the day: −/+ count its sets. An exercise that tracks reps (or seconds) and maybe kg lists its done
 * sets to note them, and a next set filled in from the set before or last time, which + (or Log) logs as it stands.
 * Others can note them under Details.
 */
function EntryCard({
  entry,
  measure,
  track,
  easier,
  exercise,
  bodyKg,
  onSaveTimer,
  date,
  onSaveSetting,
  onAddSetting,
  onChange,
  onRemove,
  onSkip,
  onChangeDetail,
  onLeaveField,
}: {
  entry: DayEntry
  measure: Exercise['measure']
  track: Track
  easier: Exercise['easier']
  exercise?: Exercise
  bodyKg: number | null // on this date, for % of body weight
  onSaveTimer: (timer: Timer) => void
  date: string
  onSaveSetting: (value: number | null, before?: number) => void
  onAddSetting: (setting: Setting | null) => Promise<boolean>
  onChange: (setsDone: number, values?: SetValues) => void
  onRemove: () => void
  onSkip: (skipped: boolean) => void
  onChangeDetail: (detail: SetDetail) => void
  onLeaveField: () => void
}) {
  // Tracked sets are open while the exercise is under way and folded once it is done (on load; logging the last set
  // leaves them open). Details opens or folds them either way.
  const [showDetails, setShowDetails] = useState(track !== 'sets' && !isDone(entry))
  const [typedNext, setTypedNext] = useState<SetText>() // unset: the suggestion
  const [timerOpen, setTimerOpen] = useState(false)
  const [addingSetting, setAddingSetting] = useState(false)
  if (entry.skipped) {
    return (
      <li aria-label={entry.name}>
        <Card size="sm" className="opacity-70">
          <CardContent className="flex items-center gap-2">
            <span className="flex-1 font-semibold">{entry.name}</span>
            <Badge variant="outline">skipped</Badge>
            <Button variant="ghost" size="sm" onClick={() => onSkip(false)}>
              <Undo2 /> Undo skip
            </Button>
          </CardContent>
        </Card>
      </li>
    )
  }

  const target = [entry.sets, entry.reps].filter(Boolean).join(' × ')
  const { min, max } = setRange(entry.sets)
  const done = isDone(entry)
  const tracked = track !== 'sets'
  const weighted = track !== 'amount' // Details of untracked exercises offer both
  const countsReps = measure === 'seconds' && !!exercise?.countsReps // reps within each held set too (hip dips)
  const suggestion = suggestedSet(entry)
  const next = typedNext ?? {
    reps: fieldText(suggestion.reps),
    kg: fieldText(suggestion.weightKg),
    easier: fieldText(suggestion.easierReps),
    timed: fieldText(suggestion.timedReps ?? null),
  }
  const hasDetails = tracked || entry.setsDone > 0 // tracked: the next set even before the first
  const canSkip = entry.setsDone === 0 && !entry.extra
  const setting = exercise?.setting ?? null // what makes it harder without kg; its value is the day's, not per set
  const withSetting = (text: string, value: number | null | undefined) =>
    [text, settingText(value, setting)].filter(Boolean).join(' · ')
  const lastTime = tracked && entry.previous ? withSetting(detailsLabel(entry.previous.details, measure), entry.previous.setting) : ''
  // The personal record before today, to beat; not repeated when it was set last time (that line shows it).
  const best = tracked && entry.best && entry.best.date !== entry.previous?.date ? entry.best : null
  // Today's set that beat it, at today's setting.
  const todaysSets = entry.details.map((detail) => ({ ...detail, setting: entry.setting?.value ?? null }))
  const record = newRecord(todaysSets, entry.best ?? null, setting?.harder ?? null)
  const hint = done ? null : progressionHint(entry, measure, track, setting)
  // % of body weight, for exercises whose kg are added to it: the heaviest set last time, the record.
  const ofBody = (kg: number | null, body: number | null | undefined) => {
    const percent = exercise?.bodyweight ? percentOfBody(kg, body) : null
    return percent === null ? '' : ` · ${percent} % BW`
  }
  const lastKg = entry.previous?.details.reduce<number | null>((max, d) => (d.weightKg !== null && (max === null || d.weightKg > max) ? d.weightKg : max), null) ?? null
  const timer = timerFor(exercise, entry.reps)
  const hasTimer = offersTimer(exercise, entry.reps)

  function addSet() {
    if (!tracked) return onChange(entry.setsDone + 1)
    onChange(entry.setsDone + 1, {
      reps: parseAmount(next.reps) ?? null,
      weightKg: weighted ? (parseKg(next.kg) ?? null) : null,
      easierReps: easier ? (parseAmount(next.easier) ?? null) : null,
      timedReps: countsReps ? (parseAmount(next.timed) ?? null) : null,
    })
    setTypedNext(undefined)
  }

  return (
    <li aria-label={entry.name}>
      <Card className={cn('transition-colors', done && 'bg-primary/10 ring-primary/40')}>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-start gap-2">
            <div className="flex-1">
              <div className="flex items-center gap-2 text-base font-semibold">
                {entry.name}
                {entry.optional && <Badge variant="outline">optional</Badge>}
                {entry.extra && <Badge variant="secondary">extra</Badge>}
                {record && (
                  <Badge>
                    <Trophy /> New best
                  </Badge>
                )}
              </div>
              {target && <div className="text-muted-foreground">{target}</div>}
              {entry.notes && <div className="mt-1 text-xs text-muted-foreground">{entry.notes}</div>}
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
              {lastTime && (
                <div className="mt-1 text-xs text-muted-foreground">
                  Last time, {formatWeekdayShort(entry.previous!.date)}:{' '}
                  <span className="font-medium text-foreground tabular-nums">{lastTime}</span>
                  {ofBody(lastKg, entry.previous!.bodyKg)}
                  {entry.previous!.rpe != null && ` · RPE ${entry.previous!.rpe}`}
                </div>
              )}
              {best && (
                <div className="text-xs text-muted-foreground">
                  Best, {formatShortDay(best.date)}:{' '}
                  <span className="font-medium text-foreground tabular-nums">{withSetting(setLabel(best, measure), best.setting)}</span>
                  {ofBody(best.weightKg, best.bodyKg)}
                </div>
              )}
              {hint && (
                <div className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground" aria-label="Next step">
                  <TrendingUp className="mt-px size-3.5 shrink-0 text-primary" />
                  <span>
                    {hint.text}
                    {hint.kind === 'heavier' && exercise?.bodyweight && bodyKg ? ` (${percentOfBody(hint.kg, bodyKg)} % BW)` : ''}
                    {hint.kind === 'setting' && (
                      <Button variant="link" size="sm" className="ml-1 h-auto p-0 text-xs" onClick={() => onSaveSetting(hint.value)}>
                        Use {settingText(hint.value, setting)}
                      </Button>
                    )}
                    {hint.kind === 'heavier' && (
                      <Button
                        variant="link"
                        size="sm"
                        className="ml-1 h-auto p-0 text-xs"
                        onClick={() => {
                          setTypedNext({ ...next, kg: fieldText(hint.kg) })
                          setShowDetails(true)
                        }}
                      >
                        Use {fieldText(hint.kg)} kg
                      </Button>
                    )}
                  </span>
                </div>
              )}
            </div>
            {done && <CircleCheck role="img" aria-label="Done" className="size-6 shrink-0 text-primary" />}
            {entry.extra && (
              <Button
                variant="ghost"
                size="icon-sm"
                className="-mt-1 -mr-2 text-muted-foreground"
                aria-label="Remove extra"
                onClick={onRemove}
              >
                <X />
              </Button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="icon-lg"
              className="size-11 rounded-full"
              aria-label="One set less"
              disabled={entry.setsDone === 0}
              onClick={() => onChange(entry.setsDone - 1)}
            >
              <Minus />
            </Button>
            <div className="flex flex-1 flex-col items-center gap-1.5">
              <span className="text-sm font-medium tabular-nums">{setsLabel(entry.setsDone, entry.sets)}</span>
              <SetDots done={entry.setsDone} min={min} max={max} />
            </div>
            <Button size="icon-lg" className="size-11 rounded-full" aria-label="One set more" onClick={addSet}>
              <Plus />
            </Button>
          </div>
          {(hasDetails || canSkip || hasTimer) && (
            <div className="flex justify-center gap-2">
              {hasTimer && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setTimerOpen(true)}>
                  <TimerIcon /> Timer
                </Button>
              )}
              {hasDetails && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  aria-expanded={showDetails}
                  onClick={() => setShowDetails(!showDetails)}
                >
                  Details {showDetails ? <ChevronUp /> : <ChevronDown />}
                </Button>
              )}
              {canSkip && (
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onSkip(true)}>
                  Skip
                </Button>
              )}
            </div>
          )}
          {showDetails && hasDetails && (
            <div className="flex flex-col gap-2 border-t pt-3">
              {easier && (
                <div className="text-xs text-muted-foreground">
                  Each set: {entry.name} + {easier}
                </div>
              )}
              {countsReps && <div className="text-xs text-muted-foreground">Each set: seconds held, reps in that time</div>}
              {Array.from({ length: entry.setsDone }, (_, i) => i + 1).map((setNumber) => (
                <DoneSetRow
                  key={setNumber}
                  setNumber={setNumber}
                  measure={measure}
                  weighted={weighted}
                  easier={easier}
                  countsReps={countsReps}
                  detail={entry.details.find((detail) => detail.setNumber === setNumber)}
                  record={record?.setNumber === setNumber}
                  onChange={(values) => onChangeDetail({ setNumber, ...values })}
                  onLeave={onLeaveField}
                />
              ))}
              {tracked && exercise && (addingSetting || !setting) && (
                // stays open while it is filled in: the name alone already saves it
                addingSetting ? (
                  <div className="flex flex-col gap-1.5">
                    <SettingInputs setting={setting} onSave={onAddSetting} autoFocus />
                    <Button variant="ghost" size="sm" className="self-end text-muted-foreground" onClick={() => setAddingSetting(false)}>
                      Done
                    </Button>
                  </div>
                ) : (
                  <Button variant="link" size="sm" className="h-auto self-start p-0 text-xs text-muted-foreground" onClick={() => setAddingSetting(true)}>
                    Harder without kg (feet closer, a higher box)? Add a setting
                  </Button>
                )
              )}
              {tracked && (
                <SetFields
                  label={`Set ${entry.setsDone + 1}`}
                  name="next set"
                  measure={measure}
                  weighted={weighted}
                  easier={easier}
                  countsReps={countsReps}
                  text={next}
                  onChange={setTypedNext}
                  upcoming
                >
                  <Button size="sm" className="ml-auto" aria-label="Log next set" onClick={addSet}>
                    <Check /> Log
                  </Button>
                </SetFields>
              )}
            </div>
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
          load={weighted && tracked && parseKg(next.kg) ? `with ${next.kg.trim()} kg` : ''}
          onSetDone={(seconds) => {
            if (!tracked) return onChange(entry.setsDone + 1)
            onChange(entry.setsDone + 1, {
              reps: seconds ?? parseAmount(next.reps) ?? null,
              weightKg: weighted ? (parseKg(next.kg) ?? null) : null,
              easierReps: null,
              timedReps: countsReps ? (parseAmount(next.timed) ?? null) : null,
            })
          }}
        />
      )}
    </li>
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

  function save() {
    if (parsed === undefined) return
    if (parsed === (current?.value ?? null)) return setText(fieldText(current?.value ?? null))
    if (parsed === null && !changedToday) return setText(fieldText(current?.value ?? null)) // nothing of this day to take back
    onSave(parsed)
  }

  return (
    <>
    <label className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="shrink-0">{setting.name}</span>
      <Input
        aria-label={`${setting.name} of ${name}`}
        inputMode="decimal"
        enterKeyHint="done"
        className="h-8 w-16 bg-background text-center text-sm text-foreground tabular-nums"
        placeholder="–"
        value={text}
        aria-invalid={parsed === undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      {setting.unit && <span>{setting.unit}</span>}
      <span>
        {current === null ? 'not set yet' : changedToday ? 'changed today' : `since ${formatShortDay(current.since)}`}
        {' · '}
        {setting.harder === 'less' ? 'less' : 'more'} is harder
      </span>
    </label>
    {changedToday && askBefore && current && (
      <form
        className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
        onSubmit={(e) => {
          e.preventDefault()
          if (typeof before === 'number') onSave(current.value, before)
        }}
      >
        <span className="shrink-0">Before today it was</span>
        <Input
          aria-label={`${setting.name} of ${name} before today`}
          inputMode="decimal"
          className="h-8 w-16 bg-background text-center text-sm text-foreground tabular-nums"
          placeholder="–"
          value={beforeText}
          aria-invalid={before === undefined}
          onChange={(e) => setBeforeText(e.target.value)}
        />
        {setting.unit && <span>{setting.unit}</span>}
        <Button type="submit" variant="outline" size="sm" className="h-8" disabled={typeof before !== 'number'}>
          Save
        </Button>
        <span className="basis-full">optional: your sets logged before count at it, for last time and records</span>
      </form>
    )}
    </>
  )
}

/** CR10 words for the session RPE. */
const effortWords = ['', 'Very easy', 'Easy', 'Moderate', 'Somewhat hard', 'Hard', 'Hard', 'Very hard', 'Very hard', 'Almost max', 'Max']

/**
 * How hard the day felt (session RPE 1–10), asked once sets are done: one row per exercise with its own effort
 * (bouldering), one for all the others. Tapping the chosen number again clears it.
 */
function EffortCard({ day, exercises, onSave }: { day: Day; exercises: Exercise[]; onSave: (exerciseId: number, rpe: number | null) => void }) {
  const efforts = day.efforts ?? []
  const own = (exerciseId: number) => exercises.find((e) => e.id === exerciseId)?.ownEffort ?? false
  const given = (exerciseId: number) => efforts.some((e) => e.exerciseId === exerciseId)
  const rows: { exerciseId: number; label: string }[] = day.entries
    .filter((entry) => own(entry.exerciseId) && (entry.setsDone > 0 || given(entry.exerciseId)))
    .map((entry) => ({ exerciseId: entry.exerciseId, label: entry.name }))
  if (day.entries.some((entry) => !own(entry.exerciseId) && entry.setsDone > 0) || given(0))
    rows.push({ exerciseId: 0, label: rows.length ? 'Rest of the training' : 'Training' })
  if (!rows.length) return null
  return (
    <Card size="sm">
      <CardHeader>
        <h3 className="font-heading text-base font-medium">Effort</h3>
        <CardDescription>How hard did it feel? RPE 1 (very easy) to 10 (max).</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {rows.map((row) => (
          <EffortRow
            key={row.exerciseId}
            label={row.label}
            effort={efforts.find((e) => e.exerciseId === row.exerciseId)}
            onSave={(rpe) => onSave(row.exerciseId, rpe)}
          />
        ))}
      </CardContent>
    </Card>
  )
}

function EffortRow({ label, effort, onSave }: { label: string; effort: Effort | undefined; onSave: (rpe: number | null) => void }) {
  return (
    <div role="group" aria-label={`Effort: ${label}`} className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{effort ? `RPE ${effort.rpe}, ${effortWords[effort.rpe].toLowerCase()}` : 'not rated'}</span>
      </div>
      <div className="grid grid-cols-10 gap-1">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((rpe) => (
          <button
            key={rpe}
            type="button"
            aria-pressed={effort?.rpe === rpe}
            aria-label={`RPE ${rpe}`}
            onClick={() => onSave(effort?.rpe === rpe ? null : rpe)}
            className={cn(
              'h-9 rounded-md border text-sm font-medium tabular-nums transition-colors',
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
  record,
  onChange,
  onLeave,
}: {
  setNumber: number
  detail: SetDetail | undefined
  record: boolean // the day's new personal record
  measure: Exercise['measure']
  weighted: boolean
  easier: Exercise['easier']
  countsReps: boolean
  onChange: (values: SetValues) => void
  onLeave: () => void
}) {
  const reps = detail?.reps ?? null
  const weightKg = detail?.weightKg ?? null
  const easierReps = detail?.easierReps ?? null
  const timedReps = detail?.timedReps ?? null
  const [text, setText] = useState<SetText>({
    reps: fieldText(reps),
    kg: fieldText(weightKg),
    easier: fieldText(easierReps),
    timed: fieldText(timedReps),
  })
  const typed = useRef({ reps, weightKg, easierReps, timedReps }) // the numbers the fields hold

  // Values that come from elsewhere (a reload, another phone) replace the fields; the user's own typing comes back
  // here as the same numbers and is left alone.
  useEffect(() => {
    if (reps !== typed.current.reps) setText((text) => ({ ...text, reps: fieldText(reps) }))
    if (weightKg !== typed.current.weightKg) setText((text) => ({ ...text, kg: fieldText(weightKg) }))
    if (easierReps !== typed.current.easierReps) setText((text) => ({ ...text, easier: fieldText(easierReps) }))
    if (timedReps !== typed.current.timedReps) setText((text) => ({ ...text, timed: fieldText(timedReps) }))
    typed.current = { reps, weightKg, easierReps, timedReps }
  }, [reps, weightKg, easierReps, timedReps])

  function change(changed: SetText) {
    setText(changed)
    const values = {
      reps: parseAmount(changed.reps),
      weightKg: parseKg(changed.kg),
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
      label={`Set ${setNumber}`}
      name={`set ${setNumber}`}
      measure={measure}
      weighted={weighted}
      easier={easier}
      countsReps={countsReps}
      text={text}
      onChange={change}
      onLeave={onLeave}
    >
      {record && <Trophy role="img" aria-label="New best" className="ml-auto size-4 shrink-0 text-primary" />}
    </SetFields>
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
  upcoming = false,
  children,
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
  upcoming?: boolean // the next set, not done yet
  children?: React.ReactNode
}) {
  // Opaque, so they show on a done card's green too; narrower when a set has two amounts, so a row still fits a phone.
  const field = cn('h-9 bg-background text-center tabular-nums', easier || countsReps ? 'w-12' : 'w-16')
  const unit = measure === 'seconds' ? 's' : 'reps'
  return (
    // The next set sits in its own tinted box under the done ones, so it doesn't read as a logged line.
    <div className={cn('flex items-center gap-2 text-sm', upcoming && '-mx-2 mt-1 rounded-lg bg-muted px-2 py-2')}>
      {upcoming ? (
        <span className="flex w-12 shrink-0 flex-col leading-tight">
          <span className="text-xs font-semibold text-primary">Next</span>
          <span className="text-muted-foreground">{label}</span>
        </span>
      ) : (
        <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
      )}
      <Input
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        className={field}
        aria-label={`${measure === 'seconds' ? 'Seconds' : 'Reps'} of ${name}`}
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
            aria-label={`${easier} ${measure === 'seconds' ? 'seconds' : 'reps'} of ${name}`}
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
            aria-label={`Reps in the time of ${name}`}
            aria-invalid={parseAmount(text.timed) === undefined}
            value={text.timed}
            onChange={(e) => onChange({ ...text, timed: e.target.value })}
            onBlur={onLeave}
          />
          <span className="w-7 shrink-0 text-xs text-muted-foreground">reps</span>
        </>
      )}
      {weighted && (
        <>
          <Input
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={`kg of ${name}`}
            aria-invalid={parseKg(text.kg) === undefined}
            value={text.kg}
            onChange={(e) => onChange({ ...text, kg: e.target.value })}
            onBlur={onLeave}
          />
          <span className="shrink-0 text-xs text-muted-foreground">kg</span>
        </>
      )}
      {children}
    </div>
  )
}

/** One dot per set: filled when done, dashed for the extra sets of a range like "5–6". */
function SetDots({ done, min, max }: { done: number; min: number; max: number }) {
  const count = Math.max(max, done)
  return (
    <div className="flex gap-1.5" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className={cn(
            'size-2.5 rounded-full border-2 border-primary/40',
            i >= min && 'border-dashed',
            i < done && 'border-primary bg-primary',
          )}
        />
      ))}
    </div>
  )
}

function AddExtraForm(props: { exercises: Exercise[]; onAdd: (exerciseId: number) => void }) {
  const [exerciseId, setExerciseId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onAdd(Number(exerciseId))
    setExerciseId('')
  }

  return (
    <form className="flex gap-2" onSubmit={submit}>
      <NativeSelect
        className="flex-1 bg-background"
        aria-label="Extra exercise"
        value={exerciseId}
        onChange={(e) => setExerciseId(e.target.value)}
        required
      >
        <NativeSelectOption value="">Add an extra…</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> Add extra
      </Button>
    </form>
  )
}

function DayNote(props: { note: string; onSave: (note: string) => void }) {
  const [note, setNote] = useState(props.note)
  return (
    <Textarea
      aria-label="Note for the day"
      placeholder="Note for the day: how it felt, skin, fingers…"
      className="min-h-16 bg-background"
      value={note}
      onChange={(e) => setNote(e.target.value)}
      onBlur={() => note !== props.note && props.onSave(note)}
    />
  )
}

function WeekTotals({ week }: { week: Week }) {
  return (
    <Card>
      <CardHeader>
        <h3 className="font-heading text-base font-medium">This week</h3>
        <CardDescription>
          {formatShortDay(week.start)} – {formatShortDay(week.end)} · aim for {weeklyZone.min}–{weeklyZone.max} sets per
          muscle group
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table className="w-full">
          <thead aria-hidden="true">
            <tr>
              <td colSpan={4} className="pb-1">
                <ZoneScale />
              </td>
            </tr>
          </thead>
          {week.groups.map((group) => (
            <tbody key={group.id} className={cn(group.setsDone === 0 && 'text-muted-foreground')}>
              <tr>
                <td className="w-full pt-2.5 pr-3">{group.name}</td>
                <td className="pt-2.5 text-right whitespace-nowrap tabular-nums">
                  <span className="font-semibold">{group.setsDone}</span> / {weeklyZone.min}
                </td>
                <td className="pt-2.5 pl-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {group.setsPlanned > 0 && `+${group.setsPlanned} planned`}
                </td>
                <td className="w-5 pt-2.5 pl-1.5">
                  <ZoneIcon setsDone={group.setsDone} />
                </td>
              </tr>
              <tr aria-hidden="true">
                <td colSpan={4} className="pt-1.5 pb-1">
                  <ZoneMeter setsDone={group.setsDone} setsPlanned={group.setsPlanned} />
                </td>
              </tr>
            </tbody>
          ))}
        </table>
        <div aria-hidden="true" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm bg-primary" />
            done
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm" style={{ backgroundImage: plannedStripes }} />
            planned
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded-sm bg-primary/20" />
            {weeklyZone.min}–{weeklyZone.max} zone
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3.5 w-0.5 rounded-full bg-foreground" />
            goal {weeklyZone.min}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}

/** The bars run from 0 to a bit above the zone, so sets over the top still show. */
const meterMax = weeklyZone.max + 2
const meterPercent = (sets: number) => `${(Math.min(sets, meterMax) / meterMax) * 100}%`
const plannedStripes =
  'repeating-linear-gradient(-45deg, var(--primary) 0 2px, color-mix(in oklab, var(--primary) 25%, transparent) 2px 5px)'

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

/** Track with the zone shaded and a line at the goal; done sets solid, still planned ones striped. */
function ZoneMeter({ setsDone, setsPlanned }: { setsDone: number; setsPlanned: number }) {
  return (
    <div className="relative">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 bg-primary/20"
          style={{ left: meterPercent(weeklyZone.min), width: `calc(${meterPercent(weeklyZone.max)} - ${meterPercent(weeklyZone.min)})` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: meterPercent(setsDone + setsPlanned), backgroundImage: plannedStripes }}
        />
        <div className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: meterPercent(setsDone) }} />
      </div>
      <div
        className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground"
        style={{ left: meterPercent(weeklyZone.min) }}
      />
    </div>
  )
}

function ZoneIcon({ setsDone }: { setsDone: number }) {
  if (setsDone > weeklyZone.max)
    return <ArrowUp role="img" aria-label={`Above ${weeklyZone.max}`} className="size-4 text-muted-foreground" />
  if (setsDone >= weeklyZone.min) return <CircleCheck role="img" aria-label="In zone" className="size-4 text-primary" />
  return null
}
