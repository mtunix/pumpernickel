import { useEffect, useId, useState } from 'react'
import { ArrowUp, ChevronDown, ChevronRight, ChevronUp, CircleAlert, CircleCheck, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from './api.ts'
import type { Exercise, Group, Plan, PlanEntry } from './types.ts'
import type { TrainingActivity } from './nutrition-types.ts'
import { addDays, formatShortDate, localToday, weekdayName } from './dates.ts'
import { getT, useT } from './i18n/index.ts'
import { NotLoaded } from './NotLoaded.tsx'
import { candidatesFor, planVolume, setsToAdd, type GroupVolume } from './plan-volume.ts'
import { navigate } from './router.ts'
import { StarterPlans } from './setup/StarterPlans.tsx'
import { weeklyZone } from './sets.ts'
import { formatNumber, inputNumber, parseNumber } from './units.ts'

/** The weekdays as the API numbers them: 1 = Monday … 7 = Sunday. */
const weekdays = [1, 2, 3, 4, 5, 6, 7]

/** The plan that applies on date: the last one started by then, else the first one (as on the server). */
export function planOn(plans: Plan[], date: string) {
  return [...plans].reverse().find((plan) => plan.startsOn <= date) ?? plans[0]
}

/** "7 Dec 2026" (dates.ts) */
const formatDate = formatShortDate

/** "Since 7 Dec 2026", "From 14 Dec 2026" (not started yet), "2 Nov 2026 – 6 Dec 2026"; inSentence: "since 7 Dec 2026". */
export function planRange(plan: Plan, today: string, inSentence = false) {
  if (plan.endsOn) return `${formatDate(plan.startsOn)} – ${formatDate(plan.endsOn)}`
  const range = getT().plan.range
  const upcoming = plan.startsOn > today
  const say = inSentence ? (upcoming ? range.fromInSentence : range.sinceInSentence) : upcoming ? range.from : range.since
  return say(formatDate(plan.startsOn))
}

export function PlanPage() {
  const t = useT()
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState<number | null>(null) // the plan shown; null: the one of today
  // The entries last loaded, with the plan they are of: shown only for that plan, so while another plan loads none
  // of the old one's entries can be changed under the new one's name.
  const [loaded, setLoaded] = useState<{ planId: number; entries: PlanEntry[] } | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [exercisesLoaded, setExercisesLoaded] = useState(false)
  const [groups, setGroups] = useState<Group[]>([])
  // How each exercise counts as activity: entries of those that count get "Minutes in all".
  const [activities, setActivities] = useState<TrainingActivity[]>([])
  const [failed, setFailed] = useState(false)
  const [error, setError] = useState('')
  const today = localToday()

  const shown = plans.find((p) => p.id === planId) ?? (plans.length ? planOn(plans, today) : undefined)
  // A plan that has ended is kept as it was: it is what those days were planned with.
  const readOnly = !!shown?.endsOn && shown.endsOn < today
  const plan = shown && loaded?.planId === shown.id ? loaded.entries : null

  function reload(show = planId) {
    setFailed(false)
    api.get<Plan[]>('/api/plans').then(
      (list) => {
        setPlans(list)
        const chosen = list.find((p) => p.id === show) ?? planOn(list, today)
        setPlanId(chosen.id)
        api.get<PlanEntry[]>(`/api/plan?plan=${chosen.id}`).then(
          (entries) => setLoaded({ planId: chosen.id, entries }),
          () => setFailed(true),
        )
      },
      () => setFailed(true),
    )
    api.get<Exercise[]>('/api/exercises').then((list) => {
      setExercises(list)
      setExercisesLoaded(true)
    }, () => {})
    api.get<Group[]>('/api/groups').then(setGroups, () => {})
    api.get<TrainingActivity[]>('/api/training-activities').then(setActivities, () => {})
  }

  useEffect(() => reload(), [])

  /** Runs a change of the plans, then shows the plan it gives (else the one shown); a refusal is shown. */
  async function changePlans(change: () => Promise<unknown>, show = planId) {
    setError('')
    let ok = true
    try {
      const result = await change()
      if (typeof result === 'number') show = result
    } catch (e) {
      setError((e as Error).message)
      ok = false
    }
    reload(show)
    return ok
  }

  function saveEntry(changed: PlanEntry) {
    setLoaded((last) => last && { ...last, entries: last.entries.map((entry) => (entry.id === changed.id ? changed : entry)) })
    api.put(`/api/plan/${changed.id}`, changed)
  }

  async function addEntry(weekday: number, exerciseId: number, sets = '') {
    // Reps as the exercise is planned elsewhere, if it is.
    const reps = sets ? (plan?.find((entry) => entry.exerciseId === exerciseId)?.reps ?? '') : ''
    await api.post('/api/plan', {
      weekday,
      exerciseId,
      sets,
      reps,
      notes: '',
      optional: false,
      planId: shown?.id,
    })
    reload()
  }

  /** One place up (-1) or down (+1) within its day: shown at once, then saved as the day's new order. */
  async function moveEntry(entry: PlanEntry, step: -1 | 1) {
    if (!plan || !shown) return
    const day = plan.filter((e) => e.weekday === entry.weekday)
    const from = day.indexOf(entry)
    const to = from + step
    if (from < 0 || to < 0 || to >= day.length) return
    const order = [...day]
    ;[order[from], order[to]] = [order[to], order[from]]
    const entries = plan.filter((e) => e.weekday < entry.weekday).concat(order, plan.filter((e) => e.weekday > entry.weekday))
    setLoaded({ planId: shown.id, entries })
    try {
      await api.put(`/api/plans/${shown.id}/days/${entry.weekday}/order`, { entryIds: order.map((e) => e.id) })
    } catch (e) {
      setError((e as Error).message)
      reload()
    }
  }

  async function removeEntry(entry: PlanEntry) {
    await api.delete(`/api/plan/${entry.id}`)
    reload()
  }

  const hasExercises = exercises.some((exercise) => !exercise.archived)
  const exerciseName = (id: number) => exercises.find((exercise) => exercise.id === id)?.name ?? ''

  if (failed) return <NotLoaded what={t.plan.notLoaded} onRetry={() => reload()} />
  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {shown && (
        <PlansCard
          key={shown.id}
          plans={plans}
          shown={shown}
          today={today}
          readOnly={readOnly}
          onShow={(id) => reload(id)}
          onSave={(changed) => changePlans(() => api.put(`/api/plans/${shown.id}`, changed))}
          onStart={(startsOn, note) =>
            changePlans(async () => (await api.post<Plan>('/api/plans', { startsOn, note })).id)
          }
          onDelete={() => changePlans(() => api.delete(`/api/plans/${shown.id}`), null)}
        />
      )}
      {/* An empty plan of today: a starter plan instead of seven empty days (which need exercises first). */}
      {plan?.length === 0 && shown?.id === planOn(plans, today).id && (
        <StarterCard needsExercises={exercisesLoaded && !hasExercises} onAdded={() => reload()} />
      )}
      {plan && groups.length > 0 && exercises.length > 0 && (
        <VolumeCard plan={plan} exercises={exercises} groups={groups} onAdd={readOnly ? undefined : addEntry} />
      )}
      {plan &&
        (plan.length > 0 || hasExercises || readOnly) &&
        weekdays.map((weekday) => {
          const dayName = weekdayName(weekday)
          const entries = plan.filter((entry) => entry.weekday === weekday)
          return (
            <Card key={weekday} role="region" aria-label={dayName}>
              <CardHeader>
                <h2 className="font-heading text-base font-semibold">{dayName}</h2>
                <CardAction>
                  {entries.length > 0 ? (
                    <Badge variant="secondary">{t.plan.exercises(entries.length)}</Badge>
                  ) : (
                    <Badge variant="outline">{t.plan.restDay}</Badge>
                  )}
                </CardAction>
              </CardHeader>
              {entries.length > 0 && (
                <CardContent className="flex flex-col gap-3">
                  {entries.map((entry, place) => (
                    <PlanEntryFields
                      key={entry.id}
                      entry={entry}
                      name={exerciseName(entry.exerciseId)}
                      activity={activities.find((a) => a.exerciseId === entry.exerciseId && a.activityCode !== null)}
                      readOnly={readOnly}
                      first={place === 0}
                      last={place === entries.length - 1}
                      onMove={(step) => moveEntry(entry, step)}
                      onSave={saveEntry}
                      onRemove={() => removeEntry(entry)}
                    />
                  ))}
                </CardContent>
              )}
              {!readOnly && (
                <CardFooter className="border-t bg-muted/50 py-3">
                  <AddEntryForm
                    exercises={exercises.filter((exercise) => !exercise.archived)}
                    onAdd={(exerciseId) => addEntry(weekday, exerciseId)}
                  />
                </CardFooter>
              )}
            </Card>
          )
        })}
    </div>
  )
}

/**
 * On an empty plan of today: start from a starter plan (its exercises and days go into this plan), or build your own,
 * with exercises first when there are none.
 */
function StarterCard(props: { needsExercises: boolean; onAdded: () => void }) {
  const t = useT().plan.starter
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <StarterPlans onAdded={props.onAdded} />
      </CardContent>
      {props.needsExercises && (
        <CardFooter className="flex-col items-stretch gap-1 border-t bg-muted/50 py-3">
          <p className="text-sm text-muted-foreground">{t.buildOwn}</p>
          <Button variant="outline" className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: 'exercises' })}>
            {t.addExercisesFirst} <ChevronRight />
          </Button>
        </CardFooter>
      )}
    </Card>
  )
}

/**
 * Which plan is shown (each applies from its start until the next one starts), its start date and note, and starting
 * a new plan: a copy of the last one, so only what changes needs editing. Only the last plan can be deleted.
 */
function PlansCard(props: {
  plans: Plan[]
  shown: Plan
  today: string
  readOnly: boolean
  onShow: (id: number) => void
  onSave: (changed: { startsOn: string; note: string }) => Promise<boolean> // false: refused
  onStart: (startsOn: string, note: string) => void
  onDelete: () => void
}) {
  const { plans, shown, today } = props
  const t = useT()
  const [startsOn, setStartsOn] = useState(shown.startsOn)
  const [note, setNote] = useState(shown.note)
  const current = planOn(plans, today)
  const last = plans[plans.length - 1]
  const state = shown.id === current.id ? 'current' : props.readOnly ? 'ended' : 'upcoming'

  async function saveStart(value: string) {
    setStartsOn(value)
    if (value && value !== shown.startsOn && !(await props.onSave({ startsOn: value, note: shown.note })))
      setStartsOn(shown.startsOn)
  }

  return (
    <Card role="region" aria-label={t.plan.plans.label}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{planRange(shown, today)}</h2>
        <CardDescription>
          {plans.length === 1 ? t.plan.plans.onlyOne : props.readOnly ? t.plan.plans.earlier : t.plan.plans.later}
        </CardDescription>
        <CardAction>
          <Badge variant={state === 'current' ? 'default' : 'outline'}>{t.plan.plans[state]}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {plans.length > 1 && (
          <NativeSelect
            className="w-full"
            aria-label={t.plan.plans.planToShow}
            value={shown.id}
            onChange={(e) => props.onShow(Number(e.target.value))}
          >
            {[...plans].reverse().map((plan) => (
              <NativeSelectOption key={plan.id} value={plan.id}>
                {planRange(plan, today)}
                {plan.note && ` · ${plan.note}`}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
        {props.readOnly ? (
          shown.note && <p className="text-sm">{shown.note}</p>
        ) : (
          <>
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="w-12">{t.plan.plans.starts}</span>
              <Input
                type="date"
                aria-label={t.plan.plans.startsOn}
                className="w-44"
                value={startsOn}
                onChange={(e) => saveStart(e.target.value)}
              />
            </label>
            <Input
              aria-label={t.plan.plans.note}
              placeholder={t.plan.plans.notePlaceholder}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => note.trim() !== shown.note && props.onSave({ startsOn: shown.startsOn, note })}
            />
          </>
        )}
      </CardContent>
      <CardFooter className="gap-2 border-t bg-muted/50 py-3">
        <NewPlanButton last={last} today={today} onStart={props.onStart} />
        {plans.length > 1 && shown.id === last.id && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" className="ml-auto text-muted-foreground">
                <Trash2 /> {t.plan.plans.deletePlan}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t.plan.plans.deleteTitle}</AlertDialogTitle>
                <AlertDialogDescription>
                  {t.plan.plans.deleteText(formatDate(plans[plans.length - 2].startsOn))}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={props.onDelete}>
                  {t.common.delete}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </CardFooter>
    </Card>
  )
}

function NewPlanButton(props: { last: Plan; today: string; onStart: (startsOn: string, note: string) => void }) {
  const t = useT()
  const earliest = addDays(props.last.startsOn, 1)
  const suggested = props.today >= earliest ? props.today : earliest
  const [open, setOpen] = useState(false)
  const [startsOn, setStartsOn] = useState(suggested)
  const [note, setNote] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    setOpen(false)
    props.onStart(startsOn, note.trim())
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) {
          setStartsOn(suggested)
          setNote('')
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline">
          <Plus /> {t.plan.newPlan.button}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{t.plan.newPlan.title}</AlertDialogTitle>
            <AlertDialogDescription>{t.plan.newPlan.text(planRange(props.last, props.today, true))}</AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-sm">
            <span className="w-12 text-muted-foreground">{t.plan.plans.starts}</span>
            <Input
              type="date"
              aria-label={t.plan.newPlan.startsOn}
              className="w-44"
              min={earliest}
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
              required
            />
          </label>
          <Input
            aria-label={t.plan.newPlan.note}
            placeholder={t.plan.newPlan.notePlaceholder}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">{t.common.cancel}</AlertDialogCancel>
            <Button type="submit" disabled={!startsOn || startsOn < earliest}>
              <Plus /> {t.plan.newPlan.start}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Text fields are saved when they lose focus, the switch right away. */
function PlanEntryFields(props: {
  entry: PlanEntry
  name: string
  activity?: TrainingActivity // how the exercise counts as activity; none: it doesn't (no minutes field)
  readOnly?: boolean
  onSave: (entry: PlanEntry) => void
  first?: boolean // first of its day: can't move up
  last?: boolean // last of its day: can't move down
  onMove?: (step: -1 | 1) => void
  onRemove: () => void
}) {
  const t = useT().plan.entry
  const [draft, setDraft] = useState(props.entry)
  const [minutes, setMinutes] = useState(props.entry.minutes === null ? '' : inputNumber(props.entry.minutes))
  const optionalId = useId()
  const minutesId = useId()

  /** Empty: none (sets × minutes per set); a number above 0: saved; anything else goes back to what was saved. */
  function saveMinutes() {
    const value = minutes.trim() === '' ? null : parseNumber(minutes)
    if (value !== null && !(Number.isFinite(value) && value > 0 && value <= 1440)) {
      setMinutes(draft.minutes === null ? '' : inputNumber(draft.minutes))
      return
    }
    if (value === draft.minutes) return
    const changed = { ...draft, minutes: value }
    setDraft(changed)
    props.onSave(changed)
  }

  function saveIfChanged() {
    if (JSON.stringify(draft) !== JSON.stringify(props.entry)) props.onSave(draft)
  }

  function textField(field: 'sets' | 'reps' | 'notes', label: string, className: string) {
    return (
      <Input
        aria-label={label}
        placeholder={label}
        className={className}
        value={draft[field]}
        onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
        onBlur={saveIfChanged}
      />
    )
  }

  function toggleOptional(optional: boolean) {
    const changed = { ...draft, optional }
    setDraft(changed)
    props.onSave(changed)
  }

  return (
    <fieldset aria-label={props.name} disabled={props.readOnly} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <span className="font-semibold">{props.name}</span>
        {!props.readOnly && (
          <div className="flex items-center gap-1">
            {!(props.first && props.last) && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t.moveUp(props.name)}
                  disabled={props.first}
                  onClick={() => props.onMove?.(-1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t.moveDown(props.name)}
                  disabled={props.last}
                  onClick={() => props.onMove?.(1)}
                >
                  <ChevronDown />
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t.remove} onClick={props.onRemove}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {textField('sets', t.sets, 'w-20 bg-background')}
        <span className="self-center text-muted-foreground">×</span>
        {textField('reps', t.reps, 'flex-1 bg-background')}
      </div>
      {textField('notes', t.notes, 'bg-background')}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Switch id={optionalId} checked={draft.optional} onCheckedChange={toggleOptional} />
          <label htmlFor={optionalId} className="text-sm text-muted-foreground">
            {t.optional}
          </label>
        </div>
        {/* For the activity kcal: what this takes on this day (a long session); empty: sets × minutes per set. */}
        {props.activity && (
          <div className="flex items-center gap-2">
            <label htmlFor={minutesId} className="text-sm text-muted-foreground">
              {t.minutes}
            </label>
            <Input
              id={minutesId}
              inputMode="decimal"
              className="w-32 bg-background"
              placeholder={t.minutesDefault(draft.sets.trim() || '1', formatNumber(props.activity.minutesPerSet))}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              onBlur={saveMinutes}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>
        )}
      </div>
    </fieldset>
  )
}

function AddEntryForm(props: { exercises: Exercise[]; onAdd: (exerciseId: number) => void }) {
  const t = useT()
  const [exerciseId, setExerciseId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onAdd(Number(exerciseId))
    setExerciseId('')
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <NativeSelect
        className="flex-1 bg-background"
        aria-label={t.plan.addEntry.label}
        value={exerciseId}
        onChange={(e) => setExerciseId(e.target.value)}
        required
      >
        <NativeSelectOption value="">{t.plan.addEntry.placeholder}</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> {t.common.add}
      </Button>
    </form>
  )
}

/**
 * The plan's sets per muscle group and week against the 8–12 zone (required entries at the lower end of "5–6";
 * optional ones apart). Groups below it get your exercises that train them, best first, to add on a day; groups above
 * it show where their sets come from.
 */
function VolumeCard(props: {
  plan: PlanEntry[]
  exercises: Exercise[]
  groups: Group[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void // none: an ended plan, nothing to add
}) {
  const t = useT().plan.volume
  const zone = `${weeklyZone.min}–${weeklyZone.max}`
  const volume = planVolume(props.plan, props.exercises, props.groups)
  const below = volume.filter((g) => g.planned < weeklyZone.min)
  const above = volume.filter((g) => g.planned > weeklyZone.max)
  const name = (id: number) => props.exercises.find((e) => e.id === id)?.name ?? ''
  return (
    <Card role="region" aria-label={t.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.inZone(volume.length - below.length - above.length, volume.length, zone)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {below.map((group) => (
          <GapRow key={group.id} group={group} volume={volume} {...props} />
        ))}
        {above.map((group) => (
          <div key={group.id} role="group" aria-label={group.name} className="flex flex-col gap-1 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 font-medium">{group.name}</span>
              <span className="text-sm tabular-nums">
                {group.planned} / {zone}
              </span>
              <ArrowUp role="img" aria-label={t.above(weeklyZone.max)} className="size-4 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">
              {t.from(group.from.map((f) => `${name(f.exerciseId)} ${f.sets}`).join(', '))}
            </p>
          </div>
        ))}
        {!below.length && !above.length && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-success" /> {t.allInZone}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function GapRow(props: {
  group: GroupVolume
  volume: GroupVolume[]
  plan: PlanEntry[]
  exercises: Exercise[]
  onAdd?: (weekday: number, exerciseId: number, sets: string) => void
}) {
  const t = useT().plan.volume
  const { group } = props
  const { onAdd } = props
  const candidates = candidatesFor(group, props.volume, props.exercises, props.plan).slice(0, 3)
  const sets = setsToAdd(group)
  return (
    <div role="group" aria-label={group.name} className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 font-medium">{group.name}</span>
        <span className="text-sm tabular-nums">
          <span className="font-semibold">{group.planned}</span> / {weeklyZone.min}
          {group.optional > 0 && <span className="text-xs text-muted-foreground">{t.optional(group.optional)}</span>}
        </span>
      </div>
      {!onAdd ? null : candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t.noExercise}</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t.addSets(sets)}</p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.exercise.id}
                name={candidate.exercise.name}
                note={[candidate.planned ? t.alreadyPlanned : t.newInPlan, ...candidate.over.map(t.alreadyAbove)].join(' · ')}
                onAdd={(weekday) => onAdd(weekday, candidate.exercise.id, String(sets))}
              />
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function CandidateRow(props: { name: string; note: string; onAdd: (weekday: number) => void }) {
  const all = useT()
  const t = all.plan.volume
  const [weekday, setWeekday] = useState('')
  return (
    <li className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{props.name}</div>
        <div className="text-xs text-muted-foreground">{props.note}</div>
      </div>
      <NativeSelect size="sm" aria-label={t.dayFor(props.name)} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
        <NativeSelectOption value="">{t.day}</NativeSelectOption>
        {weekdays.map((day) => (
          <NativeSelectOption key={day} value={day}>
            {weekdayName(day, 'short')}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        variant="outline"
        size="sm"
        aria-label={t.add(props.name)}
        disabled={!weekday}
        onClick={() => {
          props.onAdd(Number(weekday))
          setWeekday('')
        }}
      >
        <Plus /> {all.common.add}
      </Button>
    </li>
  )
}
