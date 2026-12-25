// More → Plan: the plans (which is shown, starting a new one), the holidays (HolidayCards.tsx: each a week of its own,
// shown in the same editor), an empty plan's starter plans, the volume card (VolumeCard.tsx) and a card per weekday
// with its entries (PlanEntryFields.tsx).
import { useEffect, useMemo, useRef, useState } from 'react'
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
import type { AppSettings } from '../../app/app-settings.ts'
import { api, isSavedCopy } from '../../common/api.ts'
import { usePageData } from '../../common/page-data.ts'
import type { Exercise, Group, Holiday, Plan, PlanEntry } from '../types.ts'
import type { TrainingActivity } from '../../energy/nutrition-types.ts'
import { addDays, formatShortDate, localToday, weekdayName } from '../../common/dates.ts'
import { useT } from '../../i18n/index.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { navigate } from '../../app/router.ts'
import { StarterPlans } from '../../setup/StarterPlans.tsx'
import { AddEntryForm, PlanEntryFields } from './PlanEntryFields.tsx'
import { VolumeCard, weekdays } from './VolumeCard.tsx'
import { HolidayCard, HolidaysCard } from './HolidayCards.tsx'
import { HolidayEquipment } from './HolidayEquipment.tsx'
import { holidayOn } from '../../../shared/training/holidays.ts'
import { planOn, planRange } from './plan-dates.ts'

/** "7 Dec 2026" (common/dates.ts) */
const formatDate = formatShortDate

// Not loaded yet (or offline and never loaded): none.
const noPlans: Plan[] = []
const noHolidays: Holiday[] = []
const noExercises: Exercise[] = []
const noGroups: Group[] = []
const noActivities: TrainingActivity[] = []

/** Your exercises with those just added that they don't have yet. */
const withAdded = (exercises: Exercise[], added: Exercise[]) => [...exercises, ...added.filter(({ id }) => !exercises.some((exercise) => exercise.id === id))]

/** The switches of an exercise a holiday keeps apart that the holidays may not say yet (PlanPage's switching). */
type Switching = { sent?: { apart: boolean; number: number }; done?: { apart: boolean; before: Holiday[] | undefined } }

export function PlanPage() {
  const t = useT()
  // The plan or holiday shown (a holiday's id is its plan's); null: the one of today, the holiday while one is on.
  const [planId, setPlanId] = useState<number | null>(null)
  const plansRead = usePageData<Plan[]>('/api/plans')
  const plans = plansRead.data ?? noPlans
  const holidaysRead = usePageData<Holiday[]>('/api/holidays')
  const holidays = holidaysRead.data ?? noHolidays
  const today = localToday()
  const usualToday = plans.length ? planOn(plans, today) : undefined
  const shownHoliday = holidays.find((h) => h.id === planId) ?? (planId === null ? holidayOn(holidays, today) : undefined)
  const shownPlan = shownHoliday ? undefined : (plans.find((p) => p.id === planId) ?? usualToday)
  // The one of today once the holidays are known (offline and never read: none), so the usual plan isn't shown first.
  const shown: Plan | undefined = shownHoliday ?? (planId !== null || holidaysRead.data || holidaysRead.failed ? shownPlan : undefined)
  const timeline = shownPlan ?? usualToday // the Plans card's: the plan shown, else (a holiday shown) today's, folded
  // The entries of the plan shown, only that plan's: while another plan loads none of the old one's entries can be
  // changed under the new one's name. Every change goes through its save: a refused one says why at the top.
  const entries = usePageData<PlanEntry[]>(shown ? `/api/plan?plan=${shown.id}` : null)
  // A change shown before the server has it (an entry's fields, a move): until the entries are read again.
  const [changed, setChanged] = useState<{ base: PlanEntry[]; entries: PlanEntry[] }>()
  // Per entry: its fields start again from what is saved after a refusal (the others keep what is typed in them).
  const [refused, setRefused] = useState<Record<number, number>>({})
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const [added, setAdded] = useState<Exercise[]>([]) // by a swap, from the library: until they are read again
  const exercises = useMemo(() => withAdded(exercisesRead.data ?? noExercises, added), [exercisesRead.data, added])
  const groupsRead = usePageData<Group[]>('/api/groups')
  const groups = groupsRead.data ?? noGroups
  // How each exercise counts as activity: entries of those that count get "Minutes in all".
  const activitiesRead = usePageData<TrainingActivity[]>('/api/training-activities')
  const activities = activitiesRead.data ?? noActivities
  const usualKit = usePageData<Partial<AppSettings>>('/api/settings').data?.equipment ?? null // (not loaded: everything)
  // The keep-apart switches, by holiday and exercise ("3/2"), laid over what the holidays say. sent: the latest one on
  // its way (numbered: only that one's answer ends it); refused, it goes at once. done: the last one the server has,
  // until the holidays are read after it (before: those shown when it was done).
  const [switching, setSwitching] = useState<Record<string, Switching>>({})
  const switches = useRef(0)
  const lastSwitch = useRef<Record<string, Promise<unknown>>>({}) // of each: its next one is sent after it, so the last tap counts
  const holidaysShown = useRef(holidaysRead.data)
  holidaysShown.current = holidaysRead.data
  // What the holiday shown keeps apart, as shown on its entries and in its list alike.
  const apartShown = shownHoliday && apartOf(shownHoliday)

  // A plan that has ended is kept as it was: it is what those days were planned with.
  const ended = (plan: Plan) => !!plan.endsOn && plan.endsOn < today
  const readOnly = !!shown && ended(shown)
  const planShown = entries.data ? (changed?.base === entries.data ? changed.entries : entries.data) : null
  const plan = planShown && apartShown ? planShown.map((entry) => ({ ...entry, apart: apartShown.includes(entry.exerciseId) })) : planShown
  const failed = plansRead.failed || entries.failed

  function reload() {
    plansRead.reload()
    holidaysRead.reload()
    entries.reload()
    exercisesRead.reload()
    groupsRead.reload()
    activitiesRead.reload()
  }

  /** Runs a change of the plans or holidays, then shows the plan it gives (else show); a refusal is shown. */
  async function changePlans(change: () => Promise<unknown>, show = planId) {
    let result: unknown
    const ok = await entries.save(change().then((answer) => (result = answer)))
    setPlanId(ok && typeof result === 'number' ? result : show)
    plansRead.reload()
    holidaysRead.reload()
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

  /** Its fields; apart is not the entry's but its holiday's (keepApart), so it is neither sent nor changed here. */
  function saveEntry({ apart, ...fields }: PlanEntry) {
    if (!plan) return
    void save(
      plan.map((e) => (e.id === fields.id ? { ...fields, apart: e.apart } : e)),
      () => api.put(`/api/plan/${fields.id}`, fields),
      { ...fields, apart },
    )
  }

  /**
   * Another exercise in an entry's place: its sets and notes stay, and its reps when both count the same (10–12 reps are
   * no 10–12 seconds). Its minutes in all were the old one's. One just added from the library is known here first.
   */
  function swapEntry(entry: PlanEntry, instead: Exercise) {
    if (!exercises.some(({ id }) => id === instead.id)) setAdded((last) => [...last, instead])
    const before = exercises.find(({ id }) => id === entry.exerciseId)
    saveEntry({ ...entry, exerciseId: instead.id, reps: before?.measure === instead.measure ? entry.reps : '', minutes: null })
    exercisesRead.reload()
    activitiesRead.reload()
  }

  /** What a holiday keeps apart as shown: what the holidays say, with the switches on their way laid over it. */
  function apartOf(holiday: Holiday) {
    const apart = new Set(holiday.apart)
    for (const [key, { sent, done }] of Object.entries(switching)) {
      const [holidayId, exerciseId] = key.split('/').map(Number)
      const change = sent ?? (done && notReadSince(done.before) ? done : undefined)
      if (holidayId !== holiday.id || !change) continue
      if (change.apart) apart.add(exerciseId)
      else apart.delete(exerciseId)
    }
    return [...apart]
  }

  /** Whether the server's holidays are not read since these were: the same are shown, or only the phone's saved copy. */
  function notReadSince(before: Holiday[] | undefined) {
    return before === holidaysRead.data || isSavedCopy(holidaysRead.data)
  }

  // Once read from the server a switch is done with, so what the holidays say later shows, whoever changed it.
  useEffect(() => {
    if (isSavedCopy(holidaysRead.data)) return
    setSwitching((last) => {
      const entries = Object.entries(last)
      if (!entries.some(([, { done }]) => done && done.before !== holidaysRead.data)) return last
      return Object.fromEntries(
        entries
          .map(([key, { sent, done }]) => [key, { sent, done: done?.before === holidaysRead.data ? done : undefined }] as const)
          .filter(([, { sent, done }]) => sent || done),
      )
    })
  }, [holidaysRead.data])

  /**
   * Keeps an exercise apart on the holiday shown, or no longer: one switch per exercise, shown at once on every entry
   * of it and in the holiday's list (apartOf). The holidays are read again once it and the others on their way are
   * through (their save), so what shows then is what the server ended with; a refusal says why at the top.
   */
  async function keepApart(exerciseId: number, apart: boolean) {
    if (!shownHoliday) return
    const key = `${shownHoliday.id}/${exerciseId}`
    const url = `/api/holidays/${shownHoliday.id}/apart/${exerciseId}`
    const number = ++switches.current
    setSwitching((last) => ({ ...last, [key]: { ...last[key], sent: { apart, number } } }))
    const send = () => (apart ? api.put(url, undefined) : api.delete(url))
    const request = (lastSwitch.current[key] ?? Promise.resolve()).then(send)
    lastSwitch.current[key] = request.catch(() => {}) // (refused: the next one is sent all the same)
    void holidaysRead.save(request)
    const ok = await entries.save(request, { reload: false })
    const before = holidaysShown.current // (the read after it is still on its way)
    setSwitching((last) => {
      const { sent, done } = last[key] ?? {}
      return { ...last, [key]: { sent: sent?.number === number ? undefined : sent, done: ok ? { apart, before } : done } }
    })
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
      {shown && timeline && (
        <PlansCard
          key={timeline.id}
          plans={plans}
          shown={timeline}
          today={today}
          readOnly={ended(timeline)}
          folded={!!shownHoliday}
          onShow={setPlanId}
          onSave={(changed) => changePlans(() => api.put(`/api/plans/${timeline.id}`, changed))}
          onStart={(startsOn, note) => changePlans(async () => (await api.post<Plan>('/api/plans', { startsOn, note })).id)}
          onDelete={() => changePlans(() => api.delete(`/api/plans/${timeline.id}`), null)}
        />
      )}
      {shown && holidaysRead.data && (
        <HolidaysCard
          holidays={holidays}
          shownId={shownHoliday?.id}
          today={today}
          onShow={setPlanId}
          onAdd={(holiday) => changePlans(async () => (await api.post<Holiday>('/api/holidays', holiday)).id)}
        />
      )}
      {shownHoliday && apartShown && (
        <HolidayCard
          key={shownHoliday.id}
          holiday={shownHoliday}
          apart={apartShown}
          planned={plan?.map((entry) => entry.exerciseId) ?? []}
          exercises={exercises}
          today={today}
          ended={readOnly}
          // (shown again after the change: its dates may leave today)
          onSave={(changed) => changePlans(() => api.put(`/api/holidays/${shownHoliday.id}`, changed), shownHoliday.id)}
          onKeepApart={(exerciseId, apart) => void keepApart(exerciseId, apart)}
          onDelete={() => changePlans(() => api.delete(`/api/holidays/${shownHoliday.id}`), null)}
        >
          {planShown && !readOnly && (
            <HolidayEquipment
              holiday={shownHoliday}
              plan={planShown} // (plan is a new list each time)
              exercises={exercises}
              groups={groups}
              usual={usualKit}
              onSave={(equipment) => {
                const { startsOn, endsOn, note } = shownHoliday
                return changePlans(() => api.put(`/api/holidays/${shownHoliday.id}`, { startsOn, endsOn, note, equipment }), shownHoliday.id)
              }}
              onSwap={swapEntry}
            />
          )}
        </HolidayCard>
      )}
      {/* An empty plan of today: a starter plan instead of seven empty days (which need exercises first). */}
      {plan?.length === 0 && !shownHoliday && shown?.id === usualToday?.id && (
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
                      key={`${entry.id}/${entry.exerciseId}/${refused[entry.id] ?? 0}`} // (another exercise: a draft of its own)
                      entry={entry}
                      name={exerciseName(entry.exerciseId)}
                      activity={activities.find((a) => a.exerciseId === entry.exerciseId && a.activityCode !== null)}
                      readOnly={readOnly}
                      first={place === 0}
                      last={place === entries.length - 1}
                      onMove={(step) => moveEntry(entry, step)}
                      onSave={saveEntry}
                      onRemove={() => removeEntry(entry)}
                      onKeepApart={shownHoliday ? (apart) => void keepApart(entry.exerciseId, apart) : undefined}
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
 * a new plan: a copy of the last one, so only what changes needs editing. Only the last plan can be deleted. Folded
 * (a holiday shown): the plan of today, with the way back to it.
 */
function PlansCard(props: {
  plans: Plan[]
  shown: Plan
  today: string
  readOnly: boolean
  folded: boolean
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
  const state = shown.id === current?.id ? 'current' : props.readOnly ? 'ended' : 'upcoming'

  async function saveStart(value: string) {
    setStartsOn(value)
    if (value && value !== shown.startsOn && !(await props.onSave({ startsOn: value, note: shown.note }))) setStartsOn(shown.startsOn)
  }

  const header = (description: string) => (
    <CardHeader>
      <h2 className="font-heading text-base font-semibold">{planRange(shown, today)}</h2>
      <CardDescription>{description}</CardDescription>
      <CardAction>
        <Badge variant={state === 'current' ? 'default' : 'outline'}>{t.plan.plans[state]}</Badge>
      </CardAction>
    </CardHeader>
  )

  if (props.folded)
    return (
      <Card role="region" aria-label={t.plan.plans.label}>
        {header(t.plan.holiday.usualPlan)}
        <CardFooter className="gap-2 border-t bg-muted/50 py-3">
          <Button variant="outline" onClick={() => props.onShow(shown.id)}>
            {t.plan.plans.showPlan}
          </Button>
          <NewPlanButton last={last} today={today} onStart={props.onStart} />
        </CardFooter>
      </Card>
    )
  return (
    <Card role="region" aria-label={t.plan.plans.label}>
      {header(plans.length === 1 ? t.plan.plans.onlyOne : props.readOnly ? t.plan.plans.earlier : t.plan.plans.later)}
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
