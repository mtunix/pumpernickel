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
import { addDays, localToday } from './dates.ts'
import { NotLoaded } from './NotLoaded.tsx'
import { candidatesFor, planVolume, setsToAdd, type GroupVolume } from './plan-volume.ts'
import { navigate } from './router.ts'
import { StarterPlans } from './setup/StarterPlans.tsx'
import { weeklyZone } from './sets.ts'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The plan that applies on date: the last one started by then, else the first one (as on the server). */
export function planOn(plans: Plan[], date: string) {
  return [...plans].reverse().find((plan) => plan.startsOn <= date) ?? plans[0]
}

/** "7 Dec 2026" */
const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

/** "Since 7 Dec 2026", "From 14 Dec 2026" (not started yet), "2 Nov 2026 – 6 Dec 2026" */
export function planRange(plan: Plan, today: string) {
  if (plan.endsOn) return `${formatDate(plan.startsOn)} – ${formatDate(plan.endsOn)}`
  return `${plan.startsOn > today ? 'From' : 'Since'} ${formatDate(plan.startsOn)}`
}

export function PlanPage() {
  const [plans, setPlans] = useState<Plan[]>([])
  const [planId, setPlanId] = useState<number | null>(null) // the plan shown; null: the one of today
  // The entries last loaded, with the plan they are of: shown only for that plan, so while another plan loads none
  // of the old one's entries can be changed under the new one's name.
  const [loaded, setLoaded] = useState<{ planId: number; entries: PlanEntry[] } | null>(null)
  const [exercises, setExercises] = useState<Exercise[]>([])
  const [exercisesLoaded, setExercisesLoaded] = useState(false)
  const [groups, setGroups] = useState<Group[]>([])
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

  if (failed) return <NotLoaded what="The plan" onRetry={() => reload()} />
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
        weekdays.map((dayName, index) => {
          const entries = plan.filter((entry) => entry.weekday === index + 1)
          return (
            <Card key={dayName} role="region" aria-label={dayName}>
              <CardHeader>
                <h2 className="font-heading text-base font-semibold">{dayName}</h2>
                <CardAction>
                  {entries.length > 0 ? (
                    <Badge variant="secondary">
                      {entries.length} {entries.length === 1 ? 'exercise' : 'exercises'}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Rest day</Badge>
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
                    onAdd={(exerciseId) => addEntry(index + 1, exerciseId)}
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
  return (
    <Card role="region" aria-label="Start from a template">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Start from a template</h2>
        <CardDescription>
          A week of exercises with sets and reps, to change as you like. Its exercises and muscle groups are added too.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <StarterPlans onAdded={props.onAdded} />
      </CardContent>
      {props.needsExercises && (
        <CardFooter className="flex-col items-stretch gap-1 border-t bg-muted/50 py-3">
          <p className="text-sm text-muted-foreground">Or build your own: the days need exercises first.</p>
          <Button variant="outline" className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: 'exercises' })}>
            Add exercises first <ChevronRight />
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
  const [startsOn, setStartsOn] = useState(shown.startsOn)
  const [note, setNote] = useState(shown.note)
  const current = planOn(plans, today)
  const last = plans[plans.length - 1]
  const state = shown.id === current.id ? 'Current' : props.readOnly ? 'Ended' : 'Upcoming'

  async function saveStart(value: string) {
    setStartsOn(value)
    if (value && value !== shown.startsOn && !(await props.onSave({ startsOn: value, note: shown.note })))
      setStartsOn(shown.startsOn)
  }

  return (
    <Card role="region" aria-label="Plans">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{planRange(shown, today)}</h2>
        <CardDescription>
          {plans.length === 1
            ? 'Your plan. Start a new one when it changes: the days before keep this one.'
            : props.readOnly
              ? 'An earlier plan, kept as it was for the days it applied to.'
              : 'Days before it keep the plan they had.'}
        </CardDescription>
        <CardAction>
          <Badge variant={state === 'Current' ? 'default' : 'outline'}>{state}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {plans.length > 1 && (
          <NativeSelect
            className="w-full"
            aria-label="Plan to show"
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
              <span className="w-12">Starts</span>
              <Input
                type="date"
                aria-label="Starts on"
                className="w-44"
                value={startsOn}
                onChange={(e) => saveStart(e.target.value)}
              />
            </label>
            <Input
              aria-label="Plan note"
              placeholder="Note (optional), e.g. why it changed"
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
                <Trash2 /> Delete plan
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this plan?</AlertDialogTitle>
                <AlertDialogDescription>
                  Its entries go with it, and the plan before it applies again from{' '}
                  {formatDate(plans[plans.length - 2].startsOn)} on. Logged sets stay.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={props.onDelete}>
                  Delete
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
          <Plus /> New plan
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={submit} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>New plan</AlertDialogTitle>
            <AlertDialogDescription>
              A copy of the plan {planRange(props.last, props.today).replace(/^\w/, (c) => c.toLowerCase())}, to change what is different. That
              plan ends the day before; the days before keep it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-2 text-sm">
            <span className="w-12 text-muted-foreground">Starts</span>
            <Input
              type="date"
              aria-label="New plan starts on"
              className="w-44"
              min={earliest}
              value={startsOn}
              onChange={(e) => setStartsOn(e.target.value)}
              required
            />
          </label>
          <Input
            aria-label="New plan note"
            placeholder="Note (optional), e.g. why it changes"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Cancel</AlertDialogCancel>
            <Button type="submit" disabled={!startsOn || startsOn < earliest}>
              <Plus /> Start plan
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
  readOnly?: boolean
  onSave: (entry: PlanEntry) => void
  first?: boolean // first of its day: can't move up
  last?: boolean // last of its day: can't move down
  onMove?: (step: -1 | 1) => void
  onRemove: () => void
}) {
  const [draft, setDraft] = useState(props.entry)
  const optionalId = useId()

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
                  aria-label={`Move ${props.name} up`}
                  disabled={props.first}
                  onClick={() => props.onMove?.(-1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={`Move ${props.name} down`}
                  disabled={props.last}
                  onClick={() => props.onMove?.(1)}
                >
                  <ChevronDown />
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="Remove" onClick={props.onRemove}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {textField('sets', 'Sets', 'w-20 bg-background')}
        <span className="self-center text-muted-foreground">×</span>
        {textField('reps', 'Reps', 'flex-1 bg-background')}
      </div>
      {textField('notes', 'Notes', 'bg-background')}
      <div className="flex items-center gap-2">
        <Switch id={optionalId} checked={draft.optional} onCheckedChange={toggleOptional} />
        <label htmlFor={optionalId} className="text-sm text-muted-foreground">
          Optional
        </label>
      </div>
    </fieldset>
  )
}

function AddEntryForm(props: { exercises: Exercise[]; onAdd: (exerciseId: number) => void }) {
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
        aria-label="Exercise to add"
        value={exerciseId}
        onChange={(e) => setExerciseId(e.target.value)}
        required
      >
        <NativeSelectOption value="">Add exercise…</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> Add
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
  const volume = planVolume(props.plan, props.exercises, props.groups)
  const below = volume.filter((g) => g.planned < weeklyZone.min)
  const above = volume.filter((g) => g.planned > weeklyZone.max)
  const name = (id: number) => props.exercises.find((e) => e.id === id)?.name ?? ''
  return (
    <Card role="region" aria-label="Weekly volume">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weekly volume</h2>
        <CardDescription>
          Planned sets per muscle group: {volume.length - below.length - above.length} of {volume.length} in the{' '}
          {weeklyZone.min}–{weeklyZone.max} zone.
        </CardDescription>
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
                {group.planned} / {weeklyZone.min}–{weeklyZone.max}
              </span>
              <ArrowUp role="img" aria-label={`Above ${weeklyZone.max}`} className="size-4 text-muted-foreground" />
            </div>
            <p className="text-xs text-muted-foreground">
              From {group.from.map((f) => `${name(f.exerciseId)} ${f.sets}`).join(', ')}.
            </p>
          </div>
        ))}
        {!below.length && !above.length && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-primary" /> Every group is in the zone.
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
          {group.optional > 0 && <span className="text-xs text-muted-foreground"> (+{group.optional} optional)</span>}
        </span>
      </div>
      {!onAdd ? null : candidates.length === 0 ? (
        <p className="text-xs text-muted-foreground">No exercise trains it yet (More → Exercises).</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            Add {sets} {sets === 1 ? 'set' : 'sets'}, e.g.:
          </p>
          <ul className="flex flex-col gap-2">
            {candidates.map((candidate) => (
              <CandidateRow
                key={candidate.exercise.id}
                name={candidate.exercise.name}
                note={[candidate.planned ? 'already planned' : 'new in the plan', ...candidate.over.map((g) => `${g} already above`)].join(' · ')}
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
  const [weekday, setWeekday] = useState('')
  return (
    <li className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm">{props.name}</div>
        <div className="text-xs text-muted-foreground">{props.note}</div>
      </div>
      <NativeSelect size="sm" aria-label={`Day for ${props.name}`} value={weekday} onChange={(e) => setWeekday(e.target.value)}>
        <NativeSelectOption value="">Day…</NativeSelectOption>
        {weekdays.map((day, index) => (
          <NativeSelectOption key={day} value={index + 1}>
            {day.slice(0, 3)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Add ${props.name}`}
        disabled={!weekday}
        onClick={() => {
          props.onAdd(Number(weekday))
          setWeekday('')
        }}
      >
        <Plus /> Add
      </Button>
    </li>
  )
}
