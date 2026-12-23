import { CalendarDays, ChevronRight, ListChecks } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { usePageData } from '../common/page-data.ts'
import { weekdayName } from '../common/dates.ts'
import { weekdayOf } from '../../shared/dates.ts'
import { useT } from '../i18n/index.ts'
import { planOn } from './plan/plan-dates.ts'
import { navigate } from '../app/router.ts'
import type { Exercise, Holiday, Plan, PlanEntry } from './types.ts'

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
 * your own (exercises first when there are none). Else a rest day with the next planned one: on a holiday (the day's
 * holiday) of the holiday's week alone, its last day not checked (near its end it may name a day after it); a holiday
 * without entries plans nothing. While the plan is read (or offline and never read): just "Nothing planned."
 */
export function EmptyDay(props: { date: string; holiday?: Holiday | null; exercises: Exercise[] }) {
  const { holiday } = props
  const plans = usePageData<Plan[]>(holiday ? null : '/api/plans').data
  const planId = holiday ? holiday.id : plans && planOn(plans, props.date)?.id
  const plan = usePageData<PlanEntry[]>(planId !== undefined ? `/api/plan?plan=${planId}` : null).data
  const t = useT().training.empty

  if (plan?.length === 0 && !holiday) {
    const hasExercises = props.exercises.some((exercise) => !exercise.archived)
    return (
      <Card role="region" aria-label={t.noPlan}>
        <CardHeader>
          <h2 className="font-heading text-base font-semibold">{t.noPlan}</h2>
          <CardDescription>{t.noPlanText}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <Button className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: 'plan' })}>
            <span className="flex items-center gap-2">
              <CalendarDays /> {t.starter}
            </span>
            <ChevronRight />
          </Button>
          <Button variant="outline" className="h-11 justify-between" onClick={() => navigate({ tab: 'more', page: hasExercises ? 'plan' : 'exercises' })}>
            <span className="flex items-center gap-2">
              <ListChecks /> {t.own}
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
            <p className="font-medium text-foreground">{t.restDay}</p>
            <p className="text-sm">
              {t.next(
                next.weekday === weekdayOf(props.date) ? t.nextWeek(weekdayName(next.weekday)) : weekdayName(next.weekday),
                namesText(next.entries, props.exercises),
              )}
            </p>
          </>
        ) : (
          t.nothing
        )}
      </CardContent>
    </Card>
  )
}
