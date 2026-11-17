import { useEffect, useRef, useState } from 'react'
import { ArrowUp, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Minus, Plus, Undo2, X } from 'lucide-react'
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
import { addDays, formatDay, formatShortDay } from './dates.ts'
import { useOnSynced } from './offline/status.ts'
import { setRange, setsLabel, weeklyZone } from './sets.ts'
import type { Day, DayEntry, Exercise, SetDetail, Week } from './types.ts'

const isDone = (entry: DayEntry) => entry.setsDone >= setRange(entry.sets).min

/** Entries that count for the day's progress: not skipped, and optional ones only once done. */
const counts = (entry: DayEntry) => !entry.skipped && (!entry.optional || isDone(entry))

export function TodayPage({ today }: { today: string }) {
  const [date, setDate] = useState(today)
  const [day, setDay] = useState<Day>()
  const [week, setWeek] = useState<Week>()
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [error, setError] = useState('')
  // Ignore a day that is still shown (or arrives late) after switching to another date.
  const shownDay = day?.date === date ? day : undefined

  function loadDay() {
    api.get<Day>(`/api/days/${date}`).then(setDay)
  }

  function loadWeek() {
    api.get<Week>(`/api/weeks/${date}?from=${today}`).then(setWeek)
  }

  useEffect(() => {
    loadDay()
    loadWeek()
  }, [date])

  useEffect(() => {
    api.get<Exercise[]>('/api/exercises').then(setExercises)
  }, [])

  // Changes made offline reached the server: show what it has now.
  useOnSynced(() => {
    loadDay()
    loadWeek()
  })

  // Changes are sent one after another, so a quick second tap can never be overtaken by the first.
  // Without a connection api.put/delete queue them on the phone (offline/queue.ts) and answer at once, in the same order.
  const queue = useRef(Promise.resolve())

  function send(request: () => Promise<unknown>, afterwards = () => {}) {
    queue.current = queue.current.then(request).then(
      () => {
        setError('')
        afterwards()
      },
      () => {
        setError('Could not save. Showing what is saved.')
        loadDay()
        loadWeek()
      },
    )
  }

  function changeSetsDone(exerciseId: number, setsDone: number) {
    setDay(
      (day) =>
        day && {
          ...day,
          entries: day.entries.map((entry) => (entry.exerciseId === exerciseId ? { ...entry, setsDone } : entry)),
        },
    )
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}`, { setsDone }), loadWeek)
  }

  // An extra is a log entry for this date only: it never touches the plan.
  function addExtra(exerciseId: number) {
    const optimistic = { name: exercises.find((exercise) => exercise.id === exerciseId)?.name } // its name while offline
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}`, { setsDone: 0 }, { optimistic }), loadDay)
  }

  function removeExtra(exerciseId: number) {
    send(
      () => api.delete(`/api/days/${date}/exercises/${exerciseId}`),
      () => {
        loadDay()
        loadWeek()
      },
    )
  }

  function setSkipped(exerciseId: number, skipped: boolean) {
    setDay(
      (day) =>
        day && {
          ...day,
          entries: day.entries.map((entry) => (entry.exerciseId === exerciseId ? { ...entry, skipped } : entry)),
        },
    )
    const url = `/api/days/${date}/exercises/${exerciseId}/skip`
    send(() => (skipped ? api.put(url, {}) : api.delete(url)), loadWeek)
  }

  const measureOf = (exerciseId: number) => exercises.find((exercise) => exercise.id === exerciseId)?.measure ?? 'reps'

  function saveDetail(exerciseId: number, detail: SetDetail) {
    const { setNumber, ...values } = detail
    send(() => api.put(`/api/days/${date}/exercises/${exerciseId}/sets/${setNumber}`, values))
  }

  function saveNote(note: string) {
    send(() => api.put(`/api/days/${date}/note`, { note }))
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
            onChange={(setsDone) => changeSetsDone(entry.exerciseId, setsDone)}
            measure={measureOf(entry.exerciseId)}
            onRemove={() => removeExtra(entry.exerciseId)}
            onSkip={(skipped) => setSkipped(entry.exerciseId, skipped)}
            onSaveDetail={(detail) => saveDetail(entry.exerciseId, detail)}
          />
        ))}
      </ul>

      {shownDay && (
        <>
          <AddExtraForm
            exercises={exercises.filter(
              (exercise) => !exercise.archived && !shownDay.entries.some((entry) => entry.exerciseId === exercise.id),
            )}
            onAdd={addExtra}
          />
          <DayNote key={date} note={shownDay.note} onSave={saveNote} />
        </>
      )}

      {week && <WeekTotals week={week} />}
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

function EntryCard({
  entry,
  measure,
  onChange,
  onRemove,
  onSkip,
  onSaveDetail,
}: {
  entry: DayEntry
  measure: 'reps' | 'seconds'
  onChange: (setsDone: number) => void
  onRemove: () => void
  onSkip: (skipped: boolean) => void
  onSaveDetail: (detail: SetDetail) => void
}) {
  const [showDetails, setShowDetails] = useState(false)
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
              </div>
              {target && <div className="text-muted-foreground">{target}</div>}
              {entry.notes && <div className="mt-1 text-xs text-muted-foreground">{entry.notes}</div>}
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
            <Button
              size="icon-lg"
              className="size-11 rounded-full"
              aria-label="One set more"
              onClick={() => onChange(entry.setsDone + 1)}
            >
              <Plus />
            </Button>
          </div>
          {entry.setsDone > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="self-center text-muted-foreground"
              aria-expanded={showDetails}
              onClick={() => setShowDetails(!showDetails)}
            >
              Details
            </Button>
          )}
          {entry.setsDone === 0 && !entry.extra && (
            <Button variant="ghost" size="sm" className="self-center text-muted-foreground" onClick={() => onSkip(true)}>
              Skip
            </Button>
          )}
          {showDetails && (
            <div className="flex flex-col gap-2 border-t pt-3">
              {Array.from({ length: entry.setsDone }, (_, i) => i + 1).map((setNumber) => (
                <SetDetailFields
                  key={setNumber}
                  measure={measure}
                  detail={
                    entry.details.find((detail) => detail.setNumber === setNumber) ?? {
                      setNumber,
                      reps: null,
                      weightKg: null,
                    }
                  }
                  onSave={onSaveDetail}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </li>
  )
}

/** Reps and kg of one done set, both optional; saved when a field loses focus. */
function SetDetailFields({
  detail,
  measure,
  onSave,
}: {
  detail: SetDetail
  measure: 'reps' | 'seconds'
  onSave: (detail: SetDetail) => void
}) {
  const [reps, setReps] = useState(detail.reps?.toString() ?? '')
  const [weightKg, setWeightKg] = useState(detail.weightKg?.toString() ?? '')
  const toNumber = (text: string) => (text === '' ? null : Number(text))

  function saveIfChanged() {
    const changed = { setNumber: detail.setNumber, reps: toNumber(reps), weightKg: toNumber(weightKg) }
    if (changed.reps !== detail.reps || changed.weightKg !== detail.weightKg) onSave(changed)
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground">Set {detail.setNumber}</span>
      <Input
        type="number"
        inputMode="numeric"
        min={0}
        aria-label={`${measure === 'seconds' ? 'Seconds' : 'Reps'} of set ${detail.setNumber}`}
        placeholder={measure === 'seconds' ? 's' : 'reps'}
        value={reps}
        onChange={(e) => setReps(e.target.value)}
        onBlur={saveIfChanged}
      />
      <Input
        type="number"
        inputMode="decimal"
        step="0.5"
        aria-label={`kg of set ${detail.setNumber}`}
        placeholder="kg"
        value={weightKg}
        onChange={(e) => setWeightKg(e.target.value)}
        onBlur={saveIfChanged}
      />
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
