import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { AdaptiveSuggestion } from './AdaptiveTdeeCard.tsx'
import { api } from './api.ts'
import { estimateReason, formatKcal, formatRange, signed, type CheckIn } from './history-types.ts'
import { formatWeight, useUnits } from './units.ts'
import { goalLines } from './WeightCard.tsx'

const dismissedKey = 'check-in-dismissed' // the Monday whose check-in was closed (this device only)

function readDismissed() {
  try {
    return localStorage.getItem(dismissedKey)
  } catch {
    return null
  }
}

function writeDismissed(value: string | null) {
  try {
    if (value === null) localStorage.removeItem(dismissedKey)
    else localStorage.setItem(dismissedKey, value)
  } catch {
    // storage blocked: the card just shows again
  }
}

export const isMonday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay() === 1

/** On Today: the check-in on Mondays until it is closed. */
export function MondayCheckIn({ today }: { today: string }) {
  const [dismissed, setDismissed] = useState(() => readDismissed() === today)
  if (!isMonday(today) || dismissed) return null
  return (
    <CheckInCard
      today={today}
      onDismiss={() => {
        writeDismissed(today)
        setDismissed(true)
      }}
    />
  )
}

/** Opening it again (from History) brings it back on Today as well. */
export function reopenCheckIn() {
  writeDismissed(null)
}

/** Last week (Mon–Sun before today's week): weight vs goal, intake vs target, protein, logging, adaptive suggestion. */
export function CheckInCard({ today, onDismiss }: { today: string; onDismiss?: () => void }) {
  const [checkIn, setCheckIn] = useState<CheckIn>()
  const units = useUnits()
  const change = (kg: number) => formatWeight(kg, units, { digits: 2, fixed: true, signed: true })

  useEffect(() => {
    api.get<CheckIn>(`/api/check-in/${today}`).then(setCheckIn)
  }, [today])

  if (!checkIn) return null
  const { week, weight, goal, goalWeight, adaptive } = checkIn
  return (
    <Card role="region" aria-label="Weekly check-in">
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weekly check-in</h2>
        <CardDescription>Last week, {formatRange(week.start, week.end)}</CardDescription>
        {onDismiss && (
          <CardAction>
            <Button variant="ghost" size="icon-sm" aria-label="Close check-in" onClick={onDismiss}>
              <X />
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Weight</dt>
          <dd>
            {weight?.changeKg != null ? (
              <>
                <span className="font-medium">
                  {change(weight.changeKg)} ({signed(weight.changePct!, 2)} %)
                </span>{' '}
                in 7 days
                {weight.water && weight.water.changeKg !== null && Math.abs(weight.water.changeKg - weight.changeKg) >= 0.05 && (
                  <span className="block text-muted-foreground">
                    {change(weight.water.changeKg)} without creatine water (≈ {formatWeight(weight.water.kg, units, { fixed: true })} now)
                  </span>
                )}
              </>
            ) : (
              'Not enough weigh-ins to compare.'
            )}
            {goal && (
              <span className="block text-muted-foreground">
                Planned: {goal.goal === 'maintain' ? 'keep it' : `${change(goal.kgPerWeek)} (${signed(goal.pctPerWeek, 2)} %)`}
              </span>
            )}
            {goalWeight &&
              goalLines(goalWeight, week.end, units).map((line, i) => (
                <span key={i} className="block text-muted-foreground">
                  {line}
                </span>
              ))}
          </dd>
          <dt className="text-muted-foreground">Intake</dt>
          <dd>
            {week.eaten ? (
              <>
                <span className="font-medium">Ø {formatKcal(week.eaten.kcal)} kcal</span>
                {week.targets && <span className="text-muted-foreground"> of Ø {formatKcal(week.targets.kcal)} target</span>}
              </>
            ) : (
              'Nothing logged.'
            )}
          </dd>
          <dt className="text-muted-foreground">Protein</dt>
          <dd>
            Target hit on <span className="font-medium">{week.proteinDaysHit}</span> of {week.loggedDays} logged days
          </dd>
          <dt className="text-muted-foreground">Logging</dt>
          <dd>
            {week.loggedDays} of {week.days} days logged, {week.completeDays} marked complete
          </dd>
          {checkIn.supplements && checkIn.supplements.length > 0 && (
            <>
              <dt className="text-muted-foreground">Supplements</dt>
              <dd aria-label="Supplements last week">
                {checkIn.supplements.map((s) => (
                  <span key={s.id} className="block">
                    {s.name} <span className="font-medium tabular-nums">{s.full}/7</span>
                    {s.partial > 0 && <span className="text-muted-foreground"> + {s.partial} partial</span>}
                  </span>
                ))}
              </dd>
            </>
          )}
        </dl>
        {adaptive.differs ? (
          <div className="flex flex-col gap-2 border-t pt-3">
            <p className="text-sm font-medium">Your adaptive estimate differs from your base by more than 100 kcal.</p>
            <AdaptiveSuggestion summary={adaptive} onChange={(next) => setCheckIn({ ...checkIn, adaptive: next })} compact />
          </div>
        ) : (
          <p className="border-t pt-3 text-sm text-muted-foreground">
            Adaptive estimate:{' '}
            {adaptive.estimate.tdee === null
              ? estimateReason(adaptive.estimate)
              : `${formatKcal(adaptive.suggestedBase ?? adaptive.estimate.tdee)} kcal as your base, close to the one in use.`}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
