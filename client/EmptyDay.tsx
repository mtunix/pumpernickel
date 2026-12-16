import { useEffect, useState } from 'react'
import { CalendarDays, ChevronRight, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { weekdayOf } from '../server/dates.ts'
import { planOn } from './PlanPage.tsx'
import { navigate } from './router.ts'
import type { Exercise, Plan, PlanEntry } from './types.ts'

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The next planned day after weekday (1 = Monday) within a week, with its entries; undefined when nothing is planned. */
export function nextPlannedDay(entries: PlanEntry[], weekday: number) {
  for (let step = 1; step <= 7; step++) {
    const day = ((weekday - 1 + step) % 7) + 1
    const planned = entries.filter((entry) => entry.weekday === day)
    if (planned.length) return { weekday: day, entries: planned }
  }
  return undefined
}

/** "Squat, Bench press +3" */
function namesText(entries: PlanEntry[], exercises: Exercise[]) {
  const names = entries.map((entry) => exercises.find((e) => e.id === entry.exerciseId)?.name).filter(Boolean)
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')
}

/**
 * Training on a day with nothing on it. A plan without any entries: "No plan yet", with the way to a starter plan or
 * your own (exercises first when there are none). Else a rest day with the next planned one. While the plan is read
 * (or offline and never read): just "Nothing planned."
 */
export function EmptyDay(props: { date: string; exercises: Exercise[] }) {
  const [plan, setPlan] = useState<PlanEntry[]>()

  useEffect(() => {
    let current = true
    api
      .get<Plan[]>('/api/plans')
      .then((plans) => api.get<PlanEntry[]>(`/api/plan?plan=${planOn(plans, props.date).id}`))
      .then((entries) => current && setPlan(entries))
      .catch(() => current && setPlan(undefined))
    return () => {
      current = false
    }
  }, [props.date])

  if (plan?.length === 0) {
    const hasExercises = props.exercises.some((exercise) => !exercise.archived)
    return (
      <Card role="region" aria-label="No plan yet">
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">No plan yet</h2>
          <CardDescription>
            A weekly plan says what to do on which day; Training then lists it here, ready to log set by set.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: 'plan' })}>
            <span className="flex items-center gap-2">
              <CalendarDays /> Pick a starter plan
            </span>
            <ChevronRight />
          </Button>
          <Button
            variant="outline"
            className="h-11 justify-between"
            onClick={() => navigate({ tab: 'more', page: hasExercises ? 'plan' : 'exercises' })}
          >
            <span className="flex items-center gap-2">
              <ListChecks /> Build your own
            </span>
            <ChevronRight />
          </Button>
        </CardContent>
      </Card>
    )
  }

  const next = plan && nextPlannedDay(plan, weekdayOf(props.date))
  return (
    <Card>
      <CardContent className="py-6 text-center text-muted-foreground">
        {next ? (
          <>
            <p className="font-medium text-foreground">Rest day</p>
            <p className="text-sm">
              Next: {next.weekday === weekdayOf(props.date) ? `next ${weekdays[next.weekday - 1]}` : weekdays[next.weekday - 1]},{' '}
              {namesText(next.entries, props.exercises)}
            </p>
          </>
        ) : (
          'Nothing planned.'
        )}
      </CardContent>
    </Card>
  )
}
