// The parts of Profile & targets' form (ProfilePage.tsx); the setup's About you uses its fields too.
import { Input } from '@/components/ui/input'
import { useT } from '../i18n/index.ts'

/** A part of the form: a title, a line on it and its fields, two next to each other. */
export function Section(props: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b p-4">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-base font-semibold">{props.title}</h2>
        {props.description && <p className="text-sm text-muted-foreground">{props.description}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3">{props.children}</div>
    </section>
  )
}

/** A labelled field, with a line on it below. */
export function Field(props: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col gap-1 text-sm ${props.className ?? ''}`}>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{props.label}</span>
        {props.children}
      </label>
      {props.hint && <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  )
}

/** Takes a number with a decimal point or comma. */
export function NumberInput(props: {
  value: string
  onChange: React.ChangeEventHandler<HTMLInputElement>
  required?: boolean
  'aria-label'?: string
  className?: string
}) {
  return (
    <Input
      inputMode="decimal"
      pattern="\d+([.,]\d+)?"
      value={props.value}
      onChange={props.onChange}
      required={props.required ?? true}
      aria-label={props['aria-label']}
      className={props.className}
    />
  )
}

/** The height in feet and inches (imperial): two fields, "5 ft 11 in"; the inches may stay empty. */
export function HeightFields(props: {
  feet: string
  inches: string
  onFeet: React.ChangeEventHandler<HTMLInputElement>
  onInches: React.ChangeEventHandler<HTMLInputElement>
}) {
  const t = useT().profile.body
  return (
    <div role="group" aria-label={t.height} className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{t.height}</span>
      <div className="flex items-center gap-1.5">
        <NumberInput aria-label={t.heightFt} className="w-14" value={props.feet} onChange={props.onFeet} />
        <span className="text-muted-foreground">ft</span>
        <NumberInput aria-label={t.heightIn} className="w-16" value={props.inches} onChange={props.onInches} required={false} />
        <span className="text-muted-foreground">in</span>
      </div>
    </div>
  )
}
