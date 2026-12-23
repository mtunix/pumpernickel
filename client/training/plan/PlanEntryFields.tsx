// An entry of More → Plan (PlanPage.tsx): its fields, and the form that adds an exercise to a day.
import { useId, useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import type { Exercise, PlanEntry } from '../types.ts'
import type { TrainingActivity } from '../../energy/nutrition-types.ts'
import { useT } from '../../i18n/index.ts'
import { formatNumber, inputNumber, parseNumber } from '../../common/units.ts'

/**
 * Text fields are saved when they lose focus, the switches right away. A holiday's entry (onKeepApart) also has "Done
 * differently here": its exercise kept apart there, one value for all its entries (the page's, not the entry's draft).
 */
export function PlanEntryFields(props: {
  entry: PlanEntry
  name: string
  activity?: TrainingActivity // how the exercise counts as activity; none: it doesn't (no minutes field)
  readOnly?: boolean
  onSave: (entry: PlanEntry) => void
  first?: boolean // first of its day: can't move up
  last?: boolean // last of its day: can't move down
  onMove?: (step: -1 | 1) => void
  onRemove: () => void
  onKeepApart?: (apart: boolean) => void // a holiday's entry: keeps its exercise apart there, or no longer
}) {
  const { entry: t, holiday: th } = useT().plan
  const [draft, setDraft] = useState(props.entry)
  const [minutes, setMinutes] = useState(props.entry.minutes === null ? '' : inputNumber(props.entry.minutes))
  const optionalId = useId()
  const minutesId = useId()
  const apartId = useId()

  /** Empty: none (sets × minutes per set); a number above 0: saved; anything else goes back to what was saved. */
  function saveMinutes() {
    const value = minutes.trim() === '' ? null : parseNumber(minutes)
    if (value !== null && !(Number.isFinite(value) && value > 0 && value <= 1440)) {
      setMinutes(draft.minutes === null ? '' : inputNumber(draft.minutes))
      return
    }
    if (value === draft.minutes) return
    const changed = { ...draft, minutes: value }
    setDraft(changed)
    props.onSave(changed)
  }

  function saveIfChanged() {
    if (JSON.stringify({ ...draft, apart: props.entry.apart }) !== JSON.stringify(props.entry)) props.onSave(draft)
  }

  function textField(field: 'sets' | 'reps' | 'notes', label: string, className: string) {
    return (
      <Input
        aria-label={label}
        placeholder={label}
        className={className}
        value={draft[field]}
        onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
        onBlur={saveIfChanged}
      />
    )
  }

  function toggleOptional(optional: boolean) {
    const changed = { ...draft, optional }
    setDraft(changed)
    props.onSave(changed)
  }

  return (
    <fieldset aria-label={props.name} disabled={props.readOnly} className="flex flex-col gap-2 rounded-lg border bg-muted/40 p-3">
      <div className="flex min-h-7 items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span className="font-semibold">{props.name}</span>
          {props.entry.apart && <Badge variant="secondary">{th.apartTag}</Badge>}
        </span>
        {!props.readOnly && (
          <div className="flex items-center gap-1">
            {!(props.first && props.last) && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t.moveUp(props.name)}
                  disabled={props.first}
                  onClick={() => props.onMove?.(-1)}
                >
                  <ChevronUp />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground"
                  aria-label={t.moveDown(props.name)}
                  disabled={props.last}
                  onClick={() => props.onMove?.(1)}
                >
                  <ChevronDown />
                </Button>
              </>
            )}
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={t.remove} onClick={props.onRemove}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
      <div className="flex gap-2">
        {textField('sets', t.sets, 'w-20 bg-background')}
        <span className="self-center text-muted-foreground">×</span>
        {textField('reps', t.reps, 'flex-1 bg-background')}
      </div>
      {textField('notes', t.notes, 'bg-background')}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Switch id={optionalId} checked={draft.optional} onCheckedChange={toggleOptional} />
          <label htmlFor={optionalId} className="text-sm text-muted-foreground">
            {t.optional}
          </label>
        </div>
        {/* For the activity kcal: what this takes on this day (a long session); empty: sets × minutes per set. */}
        {props.activity && (
          <div className="flex items-center gap-2">
            <label htmlFor={minutesId} className="text-sm text-muted-foreground">
              {t.minutes}
            </label>
            <Input
              id={minutesId}
              inputMode="decimal"
              className="w-32 bg-background"
              placeholder={t.minutesDefault(draft.sets.trim() || '1', formatNumber(props.activity.minutesPerSet))}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              onBlur={saveMinutes}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>
        )}
      </div>
      {props.onKeepApart && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <Switch id={apartId} aria-describedby={`${apartId}-note`} checked={props.entry.apart} onCheckedChange={props.onKeepApart} />
            <label htmlFor={apartId} className="text-sm text-muted-foreground">
              {th.apart}
            </label>
          </div>
          <p id={`${apartId}-note`} className="text-xs text-muted-foreground">
            {th.apartNote}
          </p>
        </div>
      )}
    </fieldset>
  )
}

export function AddEntryForm(props: { exercises: Exercise[]; onAdd: (exerciseId: number) => void }) {
  const t = useT()
  const [exerciseId, setExerciseId] = useState('')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    props.onAdd(Number(exerciseId))
    setExerciseId('')
  }

  return (
    <form className="flex w-full gap-2" onSubmit={submit}>
      <NativeSelect
        className="flex-1 bg-background"
        aria-label={t.plan.addEntry.label}
        value={exerciseId}
        onChange={(e) => setExerciseId(e.target.value)}
        required
      >
        <NativeSelectOption value="">{t.plan.addEntry.placeholder}</NativeSelectOption>
        {props.exercises.map((exercise) => (
          <NativeSelectOption key={exercise.id} value={exercise.id}>
            {exercise.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline">
        <Plus /> {t.common.add}
      </Button>
    </form>
  )
}
