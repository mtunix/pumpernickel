// More → Plan: the plans (which is shown, starting a new one), an empty plan's starter plans, the volume card
// (VolumeCard.tsx) and a card per weekday with its entries (PlanEntryFields.tsx).
import { useState } from 'react'
import { ChevronRight, CircleAlert, Plus, Trash2 } from 'lucide-react'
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
import { api } from '../../common/api.ts'
import { usePageData } from '../../common/page-data.ts'
import type { Exercise, Group, Plan, PlanEntry } from '../types.ts'
import type { TrainingActivity } from '../../energy/nutrition-types.ts'
import { addDays, formatShortDate, localToday, weekdayName } from '../../common/dates.ts'
import { getT, useT } from '../../i18n/index.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { navigate } from '../../app/router.ts'
import { StarterPlans } from '../../setup/StarterPlans.tsx'
import { AddEntryForm, PlanEntryFields } from './PlanEntryFields.tsx'
import { VolumeCard, weekdays } from './VolumeCard.tsx'

/** The plan that applies on date: the last one started by then, else the first one (as on the server). */
export function planOn(plans: Plan[], date: string) {
  return [...plans].reverse().find((plan) => plan.startsOn <= date) ?? plans[0]
}

/** "7 Dec 2026" (common/dates.ts) */
const formatDate = formatShortDate

/** "Since 7 Dec 2026", "From 14 Dec 2026" (not started yet), "2 Nov 2026 – 6 Dec 2026"; inSentence: "since 7 Dec 2026". */
export function planRange(plan: Plan, today: string, inSentence = false) {
  if (plan.endsOn) return `${formatDate(plan.startsOn)} – ${formatDate(plan.endsOn)}`
  const range = getT().plan.range
  const upcoming = plan.startsOn > today
  const say = inSentence ? (upcoming ? range.fromInSentence : range.sinceInSentence) : upcoming ? range.from : range.since
  return say(formatDate(plan.startsOn))
}

// Not loaded yet (or offline and never loaded): none.
const noPlans: Plan[] = []
const noExercises: Exercise[] = []
const noGroups: Group[] = []
const noActivities: TrainingActivity[] = []

export function PlanPage() {
  const t = useT()
  const [planId, setPlanId] = useState<number | null>(null) // the plan shown; null: the one of today
  const plansRead = usePageData<Plan[]>('/api/plans')
  const plans = plansRead.data ?? noPlans
  const today = localToday()
  const shown = plans.find((p) => p.id === planId) ?? (plans.length ? planOn(plans, today) : undefined)
  // The entries of the plan shown, only that plan's: while another plan loads none of the old one's entries can be
  // changed under the new one's name. Every change goes through its save: a refused one says why at the top.
  const entries = usePageData<PlanEntry[]>(shown ? `/api/plan?plan=${shown.id}` : null)
  // A change shown before the server has it (an entry's fields, a move): until the entries are read again.
  const [changed, setChanged] = useState<{ base: PlanEntry[]; entries: PlanEntry[] }>()
  // Per entry: its fields start again from what is saved after a refusal (the others keep what is typed in them).
  const [refused, setRefused] = useState<Record<number, number>>({})
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const exercises = exercisesRead.data ?? noExercises
  const groupsRead = usePageData<Group[]>('/api/groups')
  const groups = groupsRead.data ?? noGroups
  // How each exercise counts as activity: entries of those that count get "Minutes in all".
  const activitiesRead = usePageData<TrainingActivity[]>('/api/training-activities')
  const activities = activitiesRead.data ?? noActivities

  // A plan that has ended is kept as it was: it is what those days were planned with.
  const readOnly = !!shown?.endsOn && shown.endsOn < today
  const plan = entries.data ? (changed?.base === entries.data ? changed.entries : entries.data) : null
  const failed = plansRead.failed || entries.failed

  function reload() {
    plansRead.reload()
    entries.reload()
    exercisesRead.reload()
    groupsRead.reload()
    activitiesRead.reload()
  }

  /** Runs a change of the plans, then shows the plan it gives (else the one shown); a refusal is shown. */
  async function changePlans(change: () => Promise<unknown>, show = planId) {
    let result: unknown
    const ok = await entries.save(change().then((answer) => (result = answer)))
    setPlanId(ok && typeof result === 'number' ? result : show)
    plansRead.reload()
    return ok
  }

  /**
   * Shows the entries changed at once and saves, without reading them again (what is shown is what was sent). A refusal
   * says why and is read again; the entry refused (if one) shows what it had before.
   */
  async function save(shownNow: PlanEntry[], request: () => Promise<unknown>, entry?: PlanEntry) {
    const before = entry && plan?.find((e) => e.id === entry.id)
    if (entries.data) setChanged({ base: entries.data, entries: shownNow })
    if ((await entries.save(request(), { reload: false })) || !before) return
    setChanged((last) => last && { ...last, entries: last.entries.map((e) => (e.id === before.id ? before : e)) })
    setRefused((last) => ({ ...last, [before.id]: (last[before.id] ?? 0) + 1 }))
  }

  function saveEntry(entry: PlanEntry) {
    if (!plan) return
    void save(
      plan.map((e) => (e.id === entry.id ? entry : e)),
      () => api.put(`/api/plan/${entry.id}`, entry),
      entry,
    )
  }

  function addEntry(weekday: number, exerciseId: number, sets = '') {
    // Reps as the exercise is planned elsewhere, if it is.
    const reps = sets ? (plan?.find((entry) => entry.exerciseId === exerciseId)?.reps ?? '') : ''
    void entries.save(api.post('/api/plan', { weekday, exerciseId, sets, reps, notes: '', optional: false, planId: shown?.id }))
  }

  /** One place up (-1) or down (+1) within its day: shown at once, then saved as the day's new order. */
  function moveEntry(entry: PlanEntry, step: -1 | 1) {
    if (!plan || !shown) return
    const day = plan.filter((e) => e.weekday === entry.weekday)
    const from = day.indexOf(entry)
    const to = from + step
    if (from < 0 || to < 0 || to >= day.length) return
    const order = [...day]
    ;[order[from], order[to]] = [order[to], order[from]]
    const moved = plan
      .filter((e) => e.weekday < entry.weekday)
      .concat(
        order,
        plan.filter((e) => e.weekday > entry.weekday),
      )
    void save(moved, () => api.put(`/api/plans/${shown.id}/days/${entry.weekday}/order`, { entryIds: order.map((e) => e.id) }))
  }

  function removeEntry(entry: PlanEntry) {
    void entries.save(api.delete(`/api/plan/${entry.id}`))
  }

  const hasExercises = exercises.some((exercise) => !exercise.archived)
  const exerciseName = (id: number) => exercises.find((exercise) => exercise.id === id)?.name ?? ''

  if (failed) return <NotLoaded what={t.plan.notLoaded} onRetry={reload} />
  return (
    <div className="flex flex-col gap-4">
      {entries.error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{entries.error}</AlertDescription>
        </Alert>
      )}
      {shown && (
        <PlansCard
          key={shown.id}
          plans={plans}
          shown={shown}
          today={today}
          readOnly={readOnly}
          onShow={setPlanId}
          onSave={(changed) => changePlans(() => api.put(`/api/plans/${shown.id}`, changed))}
          onStart={(startsOn, note) => changePlans(async () => (await api.post<Plan>('/api/plans', { startsOn, note })).id)}
          onDelete={() => changePlans(() => api.delete(`/api/plans/${shown.id}`), null)}
        />
      )}
      {/* An empty plan of today: a starter plan instead of seven empty days (which need exercises first). */}
      {plan?.length === 0 && shown?.id === planOn(plans, today).id && (
        <StarterCard needsExercises={exercisesRead.data !== undefined && !hasExercises} onAdded={reload} />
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
                      key={`${entry.id}/${refused[entry.id] ?? 0}`}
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
                  <AddEntryForm exercises={exercises.filter((exercise) => !exercise.archived)} onAdd={(exerciseId) => addEntry(weekday, exerciseId)} />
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
    if (value && value !== shown.startsOn && !(await props.onSave({ startsOn: value, note: shown.note }))) setStartsOn(shown.startsOn)
  }

  return (
    <Card role="region" aria-label={t.plan.plans.label}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{planRange(shown, today)}</h2>
        <CardDescription>{plans.length === 1 ? t.plan.plans.onlyOne : props.readOnly ? t.plan.plans.earlier : t.plan.plans.later}</CardDescription>
        <CardAction>
          <Badge variant={state === 'current' ? 'default' : 'outline'}>{t.plan.plans[state]}</Badge>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {plans.length > 1 && (
          <NativeSelect className="w-full" aria-label={t.plan.plans.planToShow} value={shown.id} onChange={(e) => props.onShow(Number(e.target.value))}>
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
              <Input type="date" aria-label={t.plan.plans.startsOn} className="w-44" value={startsOn} onChange={(e) => saveStart(e.target.value)} />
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
                <AlertDialogDescription>{t.plan.plans.deleteText(formatDate(plans[plans.length - 2].startsOn))}</AlertDialogDescription>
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
          <Input aria-label={t.plan.newPlan.note} placeholder={t.plan.newPlan.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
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
