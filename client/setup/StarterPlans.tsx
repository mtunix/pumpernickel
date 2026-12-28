import { useId, useState } from 'react'
import { ChevronRight, CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import type { StarterTemplate, TemplateId } from '../../shared/training/starter/templates.ts'
import { weekOf, type StarterWeek } from '../../shared/training/starter/week.ts'
import type { StarterResult } from './setup-types.ts'
import { StarterWeekStep, WeekPreview } from './StarterWeek.tsx'

/**
 * The starter plans (shared/training/starter/templates.ts) to pick one from, with a preview of the picked one's week,
 * then the days it goes on (StarterWeek.tsx; not for a plan without days). Using it adds the muscle groups, its exercises and its days to the current plan (POST /api/setup/starter);
 * withLibrary offers the library's common exercises too (the setup). onAdded gets what was added,
 * onPickingDays whether the second step shows.
 */
export function StarterPlans(props: {
  withLibrary?: boolean
  onPickingDays?: (picking: boolean) => void
  onAdded: (result: StarterResult, template: StarterTemplate) => void
}) {
  const [picked, setPicked] = useState<TemplateId>()
  const [week, setWeek] = useState<StarterWeek>()
  const [step, setStepOnly] = useState<'plan' | 'days'>('plan')
  const [library, setLibrary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const all = useT()
  const text = all.setup.starter
  const libraryId = useId()
  const starter = localStarter() // in the language shown
  const commonCount = starter.exercises.filter((exercise) => exercise.common).length
  const template = starter.templates.find((t) => t.id === picked)

  function setStep(next: 'plan' | 'days') {
    setStepOnly(next)
    props.onPickingDays?.(next === 'days')
  }

  async function use() {
    if (!template) return
    setBusy(true)
    try {
      const result = await api.post<StarterResult>('/api/setup/starter', { template: template.id, week, library })
      setError('')
      props.onAdded(result, template)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const failed = error && (
    <Alert variant="destructive">
      <CircleAlert />
      <AlertDescription>{error}</AlertDescription>
    </Alert>
  )

  if (step === 'days' && template && week)
    return (
      <StarterWeekStep template={template} week={week} onChange={setWeek} onBack={() => (setError(''), setStep('plan'))} busy={busy} onUse={use}>
        {failed}
      </StarterWeekStep>
    )

  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label={text.label} className="flex flex-col gap-2">
        {starter.templates.map((t) => (
          <div
            key={t.id}
            className={cn(
              'overflow-hidden rounded-lg border bg-background has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
              picked === t.id && 'border-primary ring-1 ring-primary',
            )}
          >
            <button
              type="button"
              role="radio"
              aria-checked={picked === t.id}
              className="flex w-full flex-col gap-0.5 px-3 py-2.5 text-left outline-none"
              onClick={() => {
                if (picked !== t.id) setWeek(weekOf(t))
                setPicked(t.id)
              }}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{t.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{t.days.length ? text.days(t.days.length) : text.noDays}</span>
              </span>
              <span className="text-sm text-muted-foreground">{t.description}</span>
            </button>
            {picked === t.id && t.days.length > 0 && (
              <div className="mx-3 mb-2.5 border-t pt-2">
                <WeekPreview template={t} />
              </div>
            )}
          </div>
        ))}
      </div>
      {props.withLibrary && (
        <div className="flex items-start gap-2">
          <Switch id={libraryId} checked={library} onCheckedChange={setLibrary} className="mt-0.5" />
          <label htmlFor={libraryId} className="flex flex-col text-sm">
            {text.library(commonCount)}
            <span className="text-xs text-muted-foreground">{text.libraryHint}</span>
          </label>
        </div>
      )}
      {failed}
      {template?.days.length === 0 ? (
        <Button className="h-11 self-stretch" disabled={busy} onClick={use}>
          {text.addGroups}
        </Button>
      ) : (
        <Button className="h-11 self-stretch" disabled={!template} onClick={() => setStep('days')}>
          {text.yourDays} <ChevronRight />
        </Button>
      )}
    </div>
  )
}
