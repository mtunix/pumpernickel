import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { estimateReason, formatKcal, type AdaptiveSummary } from './history-types.ts'
import { formatWeight, useUnits, weightUnit } from './units.ts'

/**
 * The adaptive TDEE estimate of the 28 days before today next to the base in use, with "Use this estimate" and
 * "Back to formula" (each a new profile version from today). Worked out each time it is shown.
 */
export function AdaptiveTdeeCard({ today, onChange }: { today: string; onChange?: () => void }) {
  const [summary, setSummary] = useState<AdaptiveSummary>()

  useEffect(() => {
    api.get<AdaptiveSummary>(`/api/adaptive-tdee/${today}`).then(setSummary)
  }, [today])

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Adaptive estimate</h2>
        <CardDescription>
          Your real daily energy use (TDEE) from the last 28 days (until yesterday): the intake of the days marked complete
          and the trend of your 7-day weight. It already holds your usual activity, so your share of that comes off your
          base, while each day's activities are added on top. It never changes your target on its own.
        </CardDescription>
      </CardHeader>
      <CardContent>{summary && <AdaptiveSuggestion summary={summary} onChange={(next) => (setSummary(next), onChange?.())} />}</CardContent>
    </Card>
  )
}

/** The estimate (or why there is none), the base in use and the two buttons. Also used by the weekly check-in. */
export function AdaptiveSuggestion(props: { summary: AdaptiveSummary; onChange: (summary: AdaptiveSummary) => void; compact?: boolean }) {
  const { estimate, suggestedBase, current, date } = props.summary
  const units = useUnits()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function send(action: 'accept' | 'formula') {
    try {
      const next = await api.post<AdaptiveSummary>(`/api/adaptive-tdee/${date}/${action}`, {})
      setError('')
      setMessage(action === 'accept' ? `From today your base is ${formatKcal(next.current!.base)} kcal.` : 'From today your base is BMR × PAL again.')
      props.onChange(next)
    } catch (e) {
      setMessage('')
      setError((e as Error).message)
    }
  }

  const inUse =
    current?.tdeeMode === 'adaptive' &&
    current.adaptiveBaseKcal === estimate.tdee &&
    (current.adaptiveActivityKcal ?? 0) === estimate.meanActivityKcal
  return (
    <div className="flex flex-col gap-3">
      {estimate.tdee === null ? (
        <p className="text-sm text-muted-foreground">No estimate yet. {estimateReason(estimate)}</p>
      ) : (
        <div>
          <p className="text-2xl font-semibold">
            {formatKcal(estimate.tdee)} kcal <span className="text-sm font-normal text-muted-foreground">estimated TDEE</span>
          </p>
          {suggestedBase !== null && current && (
            <p className="text-sm">
              As your base: <span className="font-medium">{formatKcal(suggestedBase)} kcal</span>
              {current.activityShare > 0 && estimate.meanActivityKcal! > 0 && (
                <span className="text-muted-foreground">
                  {' '}
                  (− {Math.round(current.activityShare * 100)} % of Ø {formatKcal(estimate.meanActivityKcal!)} kcal activity)
                </span>
              )}
            </p>
          )}
          {!props.compact && (
            <p className="text-sm text-muted-foreground">
              Ø {formatKcal(estimate.meanIntake!)} kcal eaten, weight {formatWeight(estimate.kgPerWeek!, units, { digits: 2, fixed: true, signed: true, unit: false })} {weightUnit(units)} / week ·{' '}
              {estimate.completeDays} of {estimate.days} days complete
            </p>
          )}
        </div>
      )}
      {current && (
        <p className="text-sm">
          Your base now: <span className="font-medium">{formatKcal(current.base)} kcal</span>{' '}
          <span className="text-muted-foreground">
            ({current.tdeeMode === 'adaptive' ? 'accepted estimate' : 'BMR × PAL'}
            {current.tdeeMode === 'adaptive' && `; formula ${formatKcal(current.formulaBase)}`})
          </span>
        </p>
      )}
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <p role="status" className="flex items-center gap-1.5 text-sm text-primary">
          <CircleCheck className="size-4" aria-hidden /> {message}
        </p>
      )}
      {current && (
        <div className="flex flex-wrap gap-2">
          {estimate.tdee !== null && !inUse && (
            <Button type="button" onClick={() => send('accept')}>
              Use this estimate
            </Button>
          )}
          {current.tdeeMode === 'adaptive' && (
            <Button type="button" variant="outline" onClick={() => send('formula')}>
              Back to formula
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
