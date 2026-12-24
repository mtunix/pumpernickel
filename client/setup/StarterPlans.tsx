import { useId, useState } from 'react'
import { CircleAlert } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { weekdayName } from '../common/dates.ts'
import { getT, useT } from '../i18n/index.ts'
import { localStarter } from '../../shared/training/starter/localized.ts'
import type { StarterTemplate, TemplateId } from '../../shared/training/starter/templates.ts'
import type { StarterResult } from './setup-types.ts'

/** "Mon · Wed · Fri", or what the plan without days gives. */
export const templateWeek = (template: StarterTemplate) =>
  template.days.length ? template.days.map((day) => weekdayName(day.weekday, 'short')).join(' · ') : getT().setup.starter.noDays

/**
 * The starter plans (shared/training/starter/templates.ts) to pick one from, with a preview of the picked one's week.
 * Using it adds the muscle groups, its exercises and its days to the current plan (POST /api/setup/starter);
 * withLibrary offers the library's common exercises too (the setup). onAdded gets what was added.
 */
export function StarterPlans(props: { withLibrary?: boolean; onAdded: (result: StarterResult, template: StarterTemplate) => void; submitLabel?: string }) {
  const [picked, setPicked] = useState<TemplateId>()
  const [library, setLibrary] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const all = useT()
  const text = all.setup.starter
  const libraryId = useId()
  const starter = localStarter() // in the language shown
  const commonCount = starter.exercises.filter((exercise) => exercise.common).length
  const template = starter.templates.find((t) => t.id === picked)

  async function use() {
    if (!template) return
    setBusy(true)
    try {
      const result = await api.post<StarterResult>('/api/setup/starter', { template: template.id, library })
      setError('')
      props.onAdded(result, template)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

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
              onClick={() => setPicked(t.id)}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{t.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{templateWeek(t)}</span>
              </span>
              <span className="text-sm text-muted-foreground">{t.description}</span>
            </button>
            {picked === t.id && t.days.length > 0 && <WeekPreview template={t} />}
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
      {error && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Button className="h-11 self-stretch" disabled={!template || busy} onClick={use}>
        {props.submitLabel ?? (template?.days.length === 0 ? text.addGroups : text.use)}
      </Button>
    </div>
  )
}

/** The picked plan's days: "Mon Full body A: Back squat, Bench press, …"; a day of one exercise by its name alone. */
function WeekPreview({ template }: { template: StarterTemplate }) {
  const t = useT().setup.starter
  return (
    <ul aria-label={t.week(template.name)} className="mx-3 mb-2.5 flex flex-col gap-1 border-t pt-2 text-xs">
      {template.days.map((day) => (
        <li key={day.weekday} className="flex gap-2">
          <span className="w-8 shrink-0 font-medium">{weekdayName(day.weekday, 'short')}</span>
          <span className="text-muted-foreground">
            {day.entries.length === 1 && day.entries[0].exercise === day.name ? (
              <span className="text-foreground">{day.name}</span>
            ) : (
              <>
                <span className="text-foreground">{day.name}:</span> {day.entries.map((entry) => entry.exercise).join(', ')}
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}
