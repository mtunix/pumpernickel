// The fields and buttons of an exercise on Exercises (ExerciseCard.tsx); a muscle group's row has the first two as well.
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '../../common/ConfirmDialog.tsx'
import { useDraft } from '../../common/use-draft.ts'
import { useT } from '../../i18n/index.ts'
import { isRestSeconds, restLimits } from '../../../shared/training/rest.ts'

/** A name, saved when its field is left: with a caption a field like the others, without one it looks like text. */
export function NameInput(props: { label: string; caption?: string; name: string; maxLength?: number; onSave: (name: string) => Promise<boolean> }) {
  const { field } = useDraft({ name: props.name }, ({ name }) => props.onSave(name))
  const input = { 'aria-label': props.label, maxLength: props.maxLength, ...field('name') }
  if (props.caption)
    return (
      <label className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground">
        <span className="shrink-0">{props.caption}</span>
        <Input className="h-8 min-w-0 flex-1 text-sm text-foreground" {...input} />
      </label>
    )
  return (
    <Input
      className="-ml-2.5 flex-1 border-transparent bg-transparent font-medium shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent"
      {...input}
    />
  )
}

/** An icon button that asks before it acts. */
export function ConfirmButton({
  icon,
  label,
  goes,
  ...asked
}: { icon: React.ReactNode; label: string; goes?: number } & Omit<React.ComponentProps<typeof ConfirmDialog>, 'children'>) {
  return (
    <ConfirmDialog {...asked}>
      {/* goes: the id of the row that goes with it, unless another of its buttons has it (useFocusWhenRowGoes) */}
      <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={label} data-goes={goes}>
        {icon}
      </Button>
    </ConfirmDialog>
  )
}

/**
 * The easier variation each set ends with (pistols, then box pistols): Today then asks for its reps too, as "4 + 4".
 * Saved when the field is left; empty is none.
 */
export function EasierInput(props: { easier: string | null; onSave: (easier: string | null) => Promise<boolean> }) {
  const t = useT().exercises.easier
  const { field } = useDraft({ easier: props.easier ?? '' }, ({ easier }) => props.onSave(easier || null), {
    tidy: ({ easier }) => ({ easier: easier.trim() }),
  })
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">{t.then}</span>
      <Input aria-label={t.label} placeholder={t.placeholder} className="h-8 flex-1 text-sm" {...field('easier')} />
    </label>
  )
}

/** How long the rest timer runs after a set, in seconds; empty: as planned. Saved when the field is left, if it is a rest. */
export function RestInput(props: { rest: number | null; onSave: (rest: number | null) => Promise<boolean> }) {
  const t = useT().exercises.rest
  const seconds = (text: string) => (text.trim() === '' ? null : Number(text))
  const isRest = (rest: number | null) => rest === null || isRestSeconds(rest)
  const { values, field } = useDraft({ rest: String(props.rest ?? '') }, ({ rest }) => props.onSave(seconds(rest)), {
    valid: ({ rest }) => isRest(seconds(rest)),
    tidy: ({ rest }) => ({ rest: String(seconds(rest) ?? '') }),
  })
  const ok = isRest(seconds(values.rest))
  return (
    <label className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className="shrink-0">{t.label}</span>
      <Input
        aria-label={t.seconds}
        inputMode="numeric"
        placeholder={t.placeholder}
        className="h-8 w-40 text-sm text-foreground tabular-nums"
        aria-invalid={!ok}
        {...field('rest')}
      />
      s{!ok && <span className="text-destructive">{t.limits(restLimits.min, restLimits.max)}</span>}
    </label>
  )
}

/** A small switch with its label, saved right away. */
export function Toggle(props: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId()
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <Switch id={id} size="sm" checked={props.checked} onCheckedChange={props.onChange} />
      <label htmlFor={id}>{props.label}</label>
    </div>
  )
}
