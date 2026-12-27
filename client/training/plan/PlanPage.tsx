// More → Plan: the plans (PlansCard.tsx), the holidays (HolidayCards.tsx: each a week of its own, shown in the same
// editor), an empty plan's starter plans (StarterCard.tsx), the volume card (VolumeCard.tsx) and a card per weekday with
// its entries (PlanEntryFields.tsx).
import { useMemo, useRef, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardAction, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import type { AppSettings } from '../../app/app-settings.ts'
import { api } from '../../common/api.ts'
import { useFocusWhenLost, useFocusWhenRowGoes } from '../../common/focus.ts'
import { useChangesInTurn } from '../../common/in-turn.ts'
import { usePageData } from '../../common/page-data.ts'
import type { Exercise, Group, Holiday, Plan, PlanEntry } from '../types.ts'
import type { TrainingActivity } from '../../energy/nutrition-types.ts'
import { localToday, weekdayName } from '../../common/dates.ts'
import { useT } from '../../i18n/index.ts'
import { NotLoaded } from '../../common/NotLoaded.tsx'
import { AddEntryForm, PlanEntryFields } from './PlanEntryFields.tsx'
import { VolumeCard, weekdays } from './VolumeCard.tsx'
import { HolidayCard, type HolidayDates, HolidaysCard } from './HolidayCards.tsx'
import { HolidayEquipment } from './HolidayEquipment.tsx'
import { holidayOn } from '../../../shared/training/holidays.ts'
import { planOn } from './plan-dates.ts'
import { PlansCard } from './PlansCard.tsx'
import { StarterCard } from './StarterCard.tsx'
import { useKeepApart } from './use-keep-apart.ts'

// Not loaded yet (or offline and never loaded): none.
const noPlans: Plan[] = []
const noHolidays: Holiday[] = []
const noExercises: Exercise[] = []
const noGroups: Group[] = []
const noActivities: TrainingActivity[] = []

/** Your exercises with those just added that they don't have yet. */
const withAdded = (exercises: Exercise[], added: Exercise[]) => [...exercises, ...added.filter(({ id }) => !exercises.some((exercise) => exercise.id === id))]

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
  const exercisesRead = usePageData<Exercise[]>('/api/exercises')
  const [added, setAdded] = useState<Exercise[]>([]) // by a swap, from the library: until they are read again
  const exercises = useMemo(() => withAdded(exercisesRead.data ?? noExercises, added), [exercisesRead.data, added])
  const groupsRead = usePageData<Group[]>('/api/groups')
  const groups = groupsRead.data ?? noGroups
  // How each exercise counts as activity: entries of those that count get "Minutes in all".
  const activitiesRead = usePageData<TrainingActivity[]>('/api/training-activities')
  const activities = activitiesRead.data ?? noActivities
  const usualKit = usePageData<Partial<AppSettings>>('/api/settings').data?.equipment ?? null // (not loaded: everything)
  // What the holiday shown keeps apart, as shown on its entries and in its list alike.
  const { apart: apartShown, keepApart } = useKeepApart(holidaysRead, shownHoliday, entries.save)

  // One after another, so a swap or a move doesn't overtake what was typed just before it.
  const { change: changeInTurn, remove } = useChangesInTurn()
  /** Sends the whole of what a url names. */
  const put = (url: string, body: unknown) => changeInTurn(url, () => api.put(url, body))

  const page = useRef<HTMLDivElement>(null)
  const whenFocusLost = useFocusWhenLost()
  const newOne = (of: 'plan' | 'holiday') => page.current?.querySelector<HTMLElement>(`[data-new="${of}"]`)
  const entryGoes = useFocusWhenRowGoes(page, () => newOne('plan'))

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

  /** Sends a change of the plans or holidays, then reads them again; a refusal is shown. The one shown stays shown. */
  async function changePlans(change: Promise<unknown>) {
    const ok = await entries.save(change)
    plansRead.reload()
    holidaysRead.reload()
    return ok
  }

  /** Adds a plan or holiday and shows it. */
  async function addPlan(url: string, plan: HolidayDates | Pick<Plan, 'startsOn' | 'note'>) {
    let added: Plan | undefined
    if (await changePlans(api.post<Plan>(url, plan).then((answer) => (added = answer)))) setPlanId(added!.id)
  }

  /** Deletes a plan or holiday; the one of today shows then, unless another was picked meanwhile. The focus goes on to "New plan" or "New holiday". */
  async function deletePlan(kind: 'plan' | 'holiday', id: number) {
    whenFocusLost(() => newOne(kind))
    if (await changePlans(remove(`/api/${kind}s/${id}`))) setPlanId((shown) => (shown === id ? null : shown))
  }

  function saveHoliday(id: number, changed: HolidayDates) {
    setPlanId((shown) => shown ?? id) // (shown as the one of today: its new dates may leave today)
    return changePlans(put(`/api/holidays/${id}`, changed))
  }

  /**
   * Shows the entries changed at once and saves, without reading them again (what is shown is what was sent). A refusal
   * says why and is read again; the entry refused (if one) shows what it had before.
   */
  async function save(shownNow: PlanEntry[], request: () => Promise<unknown>, entry?: PlanEntry) {
    const before = entry && plan?.find((e) => e.id === entry.id)
    if (entries.data) setChanged({ base: entries.data, entries: shownNow })
    const saved = await entries.save(request(), { reload: false })
    if (!saved && before) setChanged((last) => last && { ...last, entries: last.entries.map((e) => (e.id === before.id ? before : e)) })
    return saved
  }

  /** Its fields; apart is not the entry's but its holiday's (keepApart), so it is neither sent nor changed here. */
  async function saveEntry({ apart, ...fields }: PlanEntry) {
    if (!plan) return false
    return save(
      plan.map((e) => (e.id === fields.id ? { ...fields, apart: e.apart } : e)),
      () => put(`/api/plan/${fields.id}`, fields),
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
    void saveEntry({ ...entry, exerciseId: instead.id, reps: before?.measure === instead.measure ? entry.reps : '', minutes: null })
    exercisesRead.reload()
    activitiesRead.reload()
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
    void save(moved, () => put(`/api/plans/${shown.id}/days/${entry.weekday}/order`, { entryIds: order.map((e) => e.id) }))
  }

  function removeEntry(entry: PlanEntry) {
    entryGoes(entry.id)
    void entries.save(remove(`/api/plan/${entry.id}`))
  }

  const hasExercises = exercises.some((exercise) => !exercise.archived)
  const exerciseName = (id: number) => exercises.find((exercise) => exercise.id === id)?.name ?? ''

  if (failed) return <NotLoaded what={t.plan.notLoaded} onRetry={reload} />
  return (
    <div ref={page} className="flex flex-col gap-4">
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
          onSave={(changed) => changePlans(put(`/api/plans/${timeline.id}`, changed))}
          onStart={(startsOn, note) => addPlan('/api/plans', { startsOn, note })}
          onDelete={() => deletePlan('plan', timeline.id)}
        />
      )}
      {shown && holidaysRead.data && (
        <HolidaysCard holidays={holidays} shownId={shownHoliday?.id} today={today} onShow={setPlanId} onAdd={(holiday) => addPlan('/api/holidays', holiday)} />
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
          onSave={(changed) => saveHoliday(shownHoliday.id, changed)}
          onKeepApart={(exerciseId, apart) => void keepApart(exerciseId, apart)}
          onDelete={() => deletePlan('holiday', shownHoliday.id)}
        >
          {planShown && !readOnly
            ? (there, onThere) => (
                <HolidayEquipment
                  there={there}
                  plan={planShown} // (plan is a new list each time)
                  exercises={exercises}
                  groups={groups}
                  usual={usualKit}
                  onThere={onThere}
                  onSwap={swapEntry}
                />
              )
            : undefined}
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
