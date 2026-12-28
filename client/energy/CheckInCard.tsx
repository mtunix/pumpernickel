import { useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AdaptiveSuggestion } from './AdaptiveTdeeCard.tsx'
import { usePageData } from '../common/page-data.ts'
import { estimateReason, formatKcal, formatRange, signed, type CheckIn } from './history-types.ts'
import { useT } from '../i18n/index.ts'
import { getPersonal, setPersonal } from '../common/person.ts'
import { formatWeight, useUnits } from '../common/units.ts'
import { goalLines } from '../body/WeightCard.tsx'
import { WeekReview } from '../training/WeekReview.tsx'
import { weekdayOf } from '../../shared/dates.ts'

const dismissedKey = 'check-in-dismissed' // the Monday whose check-in was closed (this device only; the person's own)

const readDismissed = () => getPersonal(dismissedKey)
const writeDismissed = (value: string | null) => setPersonal(dismissedKey, value)

/** On Today: the check-in on Mondays until it is closed, unless its week has nothing in it (the first one with the app). onChange: a base was accepted there, so the day's target is another. */
export function MondayCheckIn({ today, onChange }: { today: string; onChange: () => void }) {
  const [dismissed, setDismissed] = useState(readDismissed) // (the app may stay open until the next Monday)
  if (weekdayOf(today) !== 1 || dismissed === today) return null
  return (
    <CheckInCard
      today={today}
      unlessEmpty
      onChange={onChange}
      onDismiss={() => {
        writeDismissed(today)
        setDismissed(today)
      }}
    />
  )
}

/** Opening it again (from History) brings it back on Today as well. */
export function reopenCheckIn() {
  writeDismissed(null)
}

/** Nothing was logged, trained or taken in its week, and there is no weight change nor another estimate to tell. */
const saysNothing = ({ week, weight, training, supplements, adaptive }: CheckIn) =>
  !week.loggedDays &&
  !week.completeDays &&
  !training &&
  !supplements?.some(({ full, partial }) => full + partial > 0) &&
  weight?.changeKg == null &&
  !adaptive.differs

/** Last week (Mon–Sun before today's week): weight vs goal, intake vs target, protein, logging, training, adaptive suggestion. */
export function CheckInCard(props: { today: string; unlessEmpty?: boolean; onChange?: () => void; onDismiss?: () => void }) {
  const { today, onChange, onDismiss } = props
  const read = usePageData<CheckIn>(`/api/check-in/${today}`)
  // The suggestion as the server answered a tap on it, until the check-in is read again.
  const [answered, setAnswered] = useState<{ base: CheckIn; adaptive: CheckIn['adaptive'] }>()
  const checkIn = read.data && answered?.base === read.data ? { ...read.data, adaptive: answered.adaptive } : read.data
  const t = useT()
  const c = t.today.checkIn
  const units = useUnits()
  const change = (kg: number) => formatWeight(kg, units, { digits: 2, fixed: true, signed: true })

  if (!checkIn || (props.unlessEmpty && saysNothing(checkIn))) return null
  const { week, weight, goal, goalWeight, adaptive } = checkIn
  return (
    <Card role="region" aria-label={c.title}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{c.title}</h2>
        <CardDescription>{c.lastWeek(formatRange(week.start, week.end))}</CardDescription>
        {onDismiss && (
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label={c.close} onClick={onDismiss}>
              <X />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{c.weight}</dt>
          <dd>
            {weight?.changeKg != null ? (
              <>
                <span className="font-medium">
                  {change(weight.changeKg)} ({signed(weight.changePct!, 2)} %)
                </span>{' '}
                {c.in7Days}
                {weight.water && weight.water.changeKg !== null && Math.abs(weight.water.changeKg - weight.changeKg) >= 0.05 && (
                  <span className="block text-muted-foreground">
                    {c.withoutWater(change(weight.water.changeKg), formatWeight(weight.water.kg, units, { fixed: true }))}
                  </span>
                )}
              </>
            ) : (
              c.notEnoughWeighIns
            )}
            {goal && (
              <span className="block text-muted-foreground">
                {c.planned(goal.goal === 'maintain' ? c.keepIt : `${change(goal.kgPerWeek)} (${signed(goal.pctPerWeek, 2)} %)`)}
              </span>
            )}
            {goalWeight &&
              goalLines(goalWeight, week.end, units).map((line, i) => (
                <span key={i} className="block text-muted-foreground">
                  {line}
                </span>
              ))}
          </dd>
          <dt className="text-muted-foreground">{c.intake}</dt>
          <dd>
            {week.eaten ? (
              <>
                <span className="font-medium">{c.average(formatKcal(week.eaten.kcal))}</span>
                {week.targets && <span className="text-muted-foreground">{c.ofTarget(formatKcal(week.targets.kcal))}</span>}
              </>
            ) : (
              c.nothingLogged
            )}
          </dd>
          <dt className="text-muted-foreground">{t.common.nutrients.protein}</dt>
          <dd>
            {c.proteinHit(
              <span key="hit" className="font-medium">
                {week.proteinDaysHit}
              </span>,
              week.loggedDays,
            )}
          </dd>
          <dt className="text-muted-foreground">{c.logging}</dt>
          <dd>{c.loggedDays(week.loggedDays, week.days, week.completeDays)}</dd>
          {checkIn.training && <WeekReview review={checkIn.training} losing={goal?.goal === 'cut'} />}
          {checkIn.supplements && checkIn.supplements.length > 0 && (
            <>
              <dt className="text-muted-foreground">{c.supplements}</dt>
              <dd aria-label={c.supplementsLastWeek}>
                {checkIn.supplements.map((s) => (
                  <span key={s.id} className="block">
                    {s.name} <span className="font-medium tabular-nums">{s.due === null ? c.days(s.full + s.partial) : `${s.full}/${s.due ?? 7}`}</span>
                    {s.partial > 0 && s.due !== null && <span className="text-muted-foreground">{c.partial(s.partial)}</span>}
                  </span>
                ))}
              </dd>
            </>
          )}
        </dl>
        {adaptive.differs ? (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-sm font-medium">{c.differs}</p>
            <AdaptiveSuggestion summary={adaptive} onChange={(next) => (setAnswered({ base: read.data!, adaptive: next }), onChange?.())} compact />
          </div>
        ) : (
          <p className="border-t pt-3 text-sm text-muted-foreground">
            {c.adaptive}{' '}
            {adaptive.estimate.tdee === null ? estimateReason(adaptive.estimate) : c.closeToBase(formatKcal(adaptive.suggestedBase ?? adaptive.estimate.tdee))}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
