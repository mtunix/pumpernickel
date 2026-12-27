import { useState } from 'react'
import { CircleAlert, CircleCheck } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { estimateReason, formatKcal, type AdaptiveSummary } from './history-types.ts'
import { useT } from '../i18n/index.ts'
import { formatNumber, formatWeight, useUnits, weightUnit } from '../common/units.ts'

/**
 * The adaptive TDEE estimate of the 28 days before today next to the base in use, with "Use this estimate" and
 * "Back to formula" (each a new profile version from today). Worked out each time it is shown.
 */
export function AdaptiveTdeeCard({ today, onChange }: { today: string; onChange?: () => void }) {
  const read = usePageData<AdaptiveSummary>(`/api/adaptive-tdee/${today}`)
  // As the server answered a tap on it, until it is read again.
  const [answered, setAnswered] = useState<{ base: AdaptiveSummary; summary: AdaptiveSummary }>()
  const summary = read.data && answered?.base === read.data ? answered.summary : read.data
  const t = useT().profile.adaptive

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {summary && <AdaptiveSuggestion summary={summary} onChange={(next) => (setAnswered({ base: read.data!, summary: next }), onChange?.())} />}
        <details className="text-sm text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">{t.howTitle}</summary>
          <p className="mt-2">{t.how}</p>
        </details>
      </CardContent>
    </Card>
  )
}

/** The estimate (or why there is none), the base in use and the two buttons. Also used by the weekly check-in. */
export function AdaptiveSuggestion(props: { summary: AdaptiveSummary; onChange: (summary: AdaptiveSummary) => void; compact?: boolean }) {
  const { estimate, suggestedBase, current, date } = props.summary
  const units = useUnits()
  const t = useT().profile.adaptive
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function send(action: 'accept' | 'formula') {
    try {
      const next = await api.post<AdaptiveSummary>(`/api/adaptive-tdee/${date}/${action}`, {})
      setError('')
      setMessage(action === 'accept' ? t.accepted(formatKcal(next.current!.base)) : t.backToFormula)
      props.onChange(next)
    } catch (e) {
      setMessage('')
      setError((e as Error).message)
    }
  }

  const inUse =
    current?.tdeeMode === 'adaptive' && current.adaptiveBaseKcal === estimate.tdee && (current.adaptiveActivityKcal ?? 0) === estimate.meanActivityKcal
  return (
    <div className="flex flex-col gap-3">
      {estimate.tdee === null ? (
        <p className="text-sm text-muted-foreground">
          {t.noEstimate} {estimateReason(estimate)}
        </p>
      ) : (
        <div>
          <p className="text-2xl font-semibold">
            {formatKcal(estimate.tdee)} kcal <span className="text-sm font-normal text-muted-foreground">{t.estimated}</span>
          </p>
          {suggestedBase !== null && current && (
            <p className="text-sm">
              {t.asBase} <span className="font-medium">{formatKcal(suggestedBase)} kcal</span>
              {current.activityShare > 0 && estimate.meanActivityKcal! > 0 && (
                <span className="text-muted-foreground">
                  {' '}
                  {t.activityOff(formatNumber(current.activityShare * 100, { digits: 0 }), formatKcal(estimate.meanActivityKcal!))}
                </span>
              )}
            </p>
          )}
          {!props.compact && (
            <p className="text-sm text-muted-foreground">
              {t.eaten(
                formatKcal(estimate.meanIntake!),
                formatWeight(estimate.kgPerWeek!, units, { digits: 2, fixed: true, signed: true, unit: false }),
                weightUnit(units),
                estimate.completeDays,
                estimate.days,
              )}
            </p>
          )}
        </div>
      )}
      {current && (
        <p className="text-sm">
          {t.baseNow} <span className="font-medium">{formatKcal(current.base)} kcal</span>{' '}
          <span className="text-muted-foreground">
            ({current.tdeeMode === 'adaptive' ? t.inUseAdaptive : t.inUseFormula}
            {current.tdeeMode === 'adaptive' && t.formulaBase(formatKcal(current.formulaBase))})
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
        <p role="status" className="flex items-center gap-1.5 text-sm text-success">
          <CircleCheck className="size-4" aria-hidden /> {message}
        </p>
      )}
      {current && (
        <div className="flex flex-wrap items-center gap-2">
          {estimate.tdee !== null && !inUse && (
            <Button type="button" onClick={() => send('accept')}>
              {t.useEstimate}
            </Button>
          )}
          {current.tdeeMode === 'adaptive' && (
            <Button type="button" variant="outline" onClick={() => send('formula')}>
              {t.useFormula}
            </Button>
          )}
          {!props.compact && (current.tdeeMode === 'adaptive' || (estimate.tdee !== null && !inUse)) && (
            <span className="text-xs text-muted-foreground">{t.atOnce}</span>
          )}
        </div>
      )}
    </div>
  )
}
