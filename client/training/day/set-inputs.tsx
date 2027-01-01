// The fields of the Training screen's exercise card (EntryCard.tsx): the next set's steppers, the day's setting of
// the exercise, and a done set's reps and kg (or bands: BandPicker.tsx) under Details.
import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { formatShortDay } from '../../common/dates.ts'
import { focusAfter } from '../../common/focus.ts'
import { useDraft } from '../../common/use-draft.ts'
import { useT } from '../../i18n/index.ts'
import { type SetValues, setValuesOf } from '../../../shared/training/rules.ts'
import type { Band } from '../../../shared/training/bands.ts'
import { BandPicker } from './BandPicker.tsx'
import { followed, sameValues, type SetFields, type TypedSet, typedOf, valuesOf } from '../set-fields.ts'
import { fieldText, loadText, parseAmount, parseKg, parseLoad, parseSetting } from '../sets.ts'
import { useUnits, weightUnit } from '../../common/units.ts'
import type { NextSet } from './use-next-set.ts'
import type { Exercise, SetDetail } from '../types.ts'

/**
 * The numbers of the next set, each between − and +. hintKg: the kg its hint says (progression.ts hintedKg), offered
 * under the field of the kg while it says something else. quiet: the label of the reps is only read out, as Log beside
 * it names them.
 */
export function SetSteppers({ next, hintKg, quiet }: { next: NextSet; hintKg: number | null | undefined; quiet: boolean }) {
  const { fields, typed, type } = next
  const { easier, seconds } = fields
  const units = useUnits()
  const unit = weightUnit(units)
  const t = useT()
  const names = t.training.fields
  const hinted = hintKg === undefined ? undefined : loadText(hintKg, units)
  return (
    <>
      <Stepper
        quiet={quiet}
        label={seconds ? names.seconds : names.repsShort}
        field={names.of(seconds ? names.seconds : names.reps, names.nextSet)}
        text={typed.reps}
        step={seconds ? 5 : 1}
        min={0}
        parse={parseAmount}
        onChange={(reps) => type({ reps })}
      />
      {easier && (
        <Stepper
          label={easier}
          field={names.of(names.easier(easier, seconds), names.nextSet)}
          text={typed.easier}
          step={seconds ? 5 : 1}
          min={0}
          parse={parseAmount}
          onChange={(easier) => type({ easier })}
        />
      )}
      {fields.timed && (
        <Stepper
          label={names.timedShort}
          field={names.of(names.timed, names.nextSet)}
          text={typed.timed}
          step={1}
          min={0}
          parse={parseAmount}
          onChange={(timed) => type({ timed })}
        />
      )}
      {fields.kg && (
        <Stepper
          label={unit}
          field={names.of(unit, names.nextSet)}
          text={typed.kg}
          step={1}
          parse={(text) => parseLoad(text, units)}
          decimal
          offer={hinted === undefined ? undefined : { text: hinted, label: hinted === '' ? t.sets.noLoad(unit) : t.training.use(`${hinted} ${unit}`) }}
          onChange={(kg) => type({ kg })}
        />
      )}
    </>
  )
}

/**
 * A field of the next set between − and +: + on an empty field starts from 0; − stops at min. offer: a text to take with
 * one tap, under the field while that holds another number.
 */
function Stepper({
  label,
  field,
  text,
  step,
  min,
  parse,
  decimal = false,
  quiet = false,
  offer,
  onChange,
}: {
  label: string // above it: "Reps", "kg"
  field: string // the field's name: "Reps of next set"
  text: string
  step: number
  min?: number
  parse: (text: string) => number | null | undefined
  decimal?: boolean
  quiet?: boolean // the label is only read out: something beside it says what the number is
  offer?: { text: string; label: string }
  onChange: (text: string) => void
}) {
  const more = useRef<HTMLButtonElement>(null)
  const value = parse(text)
  const by = (delta: number) => onChange(fieldText(Math.round(((typeof value === 'number' ? value : 0) + delta) * 100) / 100))
  const t = useT().training.fields
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5">
      <span className={cn(quiet ? 'sr-only' : 'max-w-full truncate text-[11px] font-medium text-muted-foreground')}>{label}</span>
      {/* (two side by side on the smallest phones: smaller buttons, and the field takes the rest) */}
      <div className="flex items-center gap-1 @max-[17.5rem]:w-full @max-[17.5rem]:gap-0.5">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-10 shrink-0 rounded-full @max-[17.5rem]:size-9"
          aria-label={t.less(label)}
          disabled={typeof value !== 'number' || (min !== undefined && value - step < min)}
          onClick={() => by(-step)}
        >
          <Minus />
        </Button>
        <Input
          inputMode={decimal ? 'decimal' : 'numeric'}
          enterKeyHint="done"
          autoComplete="off"
          className={cn(
            'h-10 bg-background px-0.5 text-center text-base font-semibold tabular-nums @max-[17.5rem]:min-w-0 @max-[17.5rem]:flex-1 @max-[17.5rem]:px-0',
            decimal ? 'w-14' : 'w-12', // "41.25" in full
          )}
          aria-label={field}
          aria-invalid={value === undefined}
          placeholder="–"
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button
          ref={more}
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-10 shrink-0 rounded-full @max-[17.5rem]:size-9"
          aria-label={t.more(label)}
          onClick={() => by(step)}
        >
          <Plus />
        </Button>
      </div>
      {offer && (
        // Its room stays when it goes: Log below would move up under the finger that tapped it.
        <div className="-mb-2 h-10 max-w-full">
          {parse(offer.text) !== value && (
            <Button
              type="button"
              variant="link"
              className="h-10 max-w-full min-w-24 items-start px-2 pt-1.5 text-xs font-semibold tabular-nums"
              // (the focus goes to + then: in the field it would bring up the phone's keyboard)
              onClick={() =>
                focusAfter(
                  () => onChange(offer.text),
                  () => more.current,
                )
              }
            >
              <span className="truncate">{offer.label}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * The setting of an exercise on this day (feet to hands: 55 cm): it stays from the day it was set, so it is changed
 * only on the day of a level-up. Saved when the field is left or Enter is pressed; emptied, it takes back the change
 * made on this day (the one before applies again).
 */
export function SettingField({
  setting,
  name,
  date,
  current,
  askBefore,
  onSave,
}: {
  setting: NonNullable<Exercise['setting']>
  name: string
  date: string
  current: { value: number; since: string } | null
  askBefore: boolean // nothing noted before this day although it was logged before
  onSave: (value: number | null, before?: number) => Promise<boolean> // false: refused
}) {
  const changedToday = current?.since === date
  const { values, field } = useDraft({ value: fieldText(current?.value ?? null) }, ({ value }) => onSave(parseSetting(value) ?? null), {
    valid: ({ value }) => parseSetting(value) !== undefined,
    // (emptied with nothing of this day to take back: as it is)
    tidy: ({ value }, saved) => (parseSetting(value) === null && !changedToday ? saved : { value: fieldText(parseSetting(value) ?? null) }),
  })
  const [beforeText, setBeforeText] = useState('')
  const before = parseSetting(beforeText)
  const t = useT()
  const tt = t.training.setting

  return (
    <>
      <label className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="shrink-0">{setting.name}</span>
        <Input
          aria-label={tt.of(setting.name, name)}
          inputMode="decimal"
          enterKeyHint="done"
          className="h-7 w-14 bg-background text-center text-sm text-foreground tabular-nums"
          placeholder="–"
          aria-invalid={parseSetting(values.value) === undefined}
          {...field('value')}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        {setting.unit && <span>{setting.unit}</span>}
        <span>
          {current === null ? tt.notSet : changedToday ? tt.changedToday : tt.since(formatShortDay(current.since))}
          {' · '}
          {tt.harder(setting.harder)}
        </span>
      </label>
      {changedToday && askBefore && current && (
        <form
          className="flex basis-full flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"
          onSubmit={(e) => {
            e.preventDefault()
            if (typeof before === 'number') void onSave(current.value, before)
          }}
        >
          <span className="shrink-0">{tt.beforeToday}</span>
          <Input
            aria-label={tt.beforeOf(setting.name, name)}
            inputMode="decimal"
            className="h-8 w-16 bg-background text-center text-sm text-foreground tabular-nums"
            placeholder="–"
            value={beforeText}
            aria-invalid={before === undefined}
            onChange={(e) => setBeforeText(e.target.value)}
          />
          {setting.unit && <span>{setting.unit}</span>}
          <Button type="submit" variant="outline" size="sm" className="h-8" disabled={typeof before !== 'number'}>
            {t.common.save}
          </Button>
          <span className="basis-full">{tt.beforeNote}</span>
        </form>
      )}
    </>
  )
}

/**
 * One done set to correct: its numbers, and its bands for exercises that track them. Shows what is typed and picked, and
 * passes the set's values on once every field holds a number or nothing (valuesOf), so "22," waits for its decimal. The
 * bands don't wait for the fields: a tap is whole, and would be lost when Details is closed; they go with the numbers
 * the set has.
 */
export function DoneSetRow({
  setNumber,
  detail,
  fields,
  bands,
  onChange,
  onLeave,
}: {
  setNumber: number
  detail: SetDetail | undefined
  fields: SetFields
  bands: readonly Band[]
  onChange: (values: SetValues) => void
  onLeave: () => void
}) {
  const units = useUnits()
  const stored = setValuesOf(detail ?? {}) // (days cached before reps in the time or bands lack them)
  const { reps, weightKg, easierReps, timedReps, bands: bandIds } = stored
  const [typed, setTyped] = useState(() => typedOf(stored, units))
  const held = useRef<SetValues>(stored) // the values the fields hold, or held last
  const names = useT().training.fields

  // Values that come from elsewhere (a reload, another phone) replace the fields; the user's own come back here as
  // the same and are left alone.
  useEffect(() => {
    const before = held.current
    held.current = stored
    if (!sameValues(before, stored)) setTyped((typed) => followed(typed, before, stored, units))
  }, [reps, weightKg, easierReps, timedReps, bandIds?.join()]) // (a new list with each answer: compared as text)

  function change(changed: Partial<TypedSet>) {
    const now = { ...typed, ...changed }
    setTyped(now)
    const values = valuesOf(now, fields, units, stored) ?? (changed.bands === undefined ? undefined : { ...stored, bands: changed.bands })
    if (!values) return
    held.current = values
    if (!sameValues(values, stored)) onChange(values)
  }

  const numbers = (
    <NumberFields label={names.setLabel(setNumber)} name={names.set(setNumber)} fields={fields} typed={typed} onChange={change} onLeave={onLeave} />
  )
  if (!fields.bands) return numbers
  return (
    <div className="flex flex-col gap-1.5">
      {numbers}
      <div className="pl-14">
        <BandPicker
          name={names.of(names.bands, names.set(setNumber))}
          ids={typed.bands}
          bands={bands}
          assisted={fields.assisted}
          onChange={(bands) => change({ bands: bands ?? null })} // (a done set has some or none)
        />
      </div>
    </div>
  )
}

/**
 * The number fields of one set: reps (or seconds), "+" the easier variation's reps for exercises with one, the reps
 * within the seconds for held exercises that count them, and, for weighted exercises, kg. Comma or point both work.
 */
function NumberFields({
  label,
  name,
  fields: { seconds, easier, timed, kg },
  typed,
  onChange,
  onLeave,
}: {
  label: string
  name: string // in the field names: "Reps of set 2"
  fields: SetFields
  typed: TypedSet
  onChange: (changed: Partial<TypedSet>) => void
  onLeave?: () => void
}) {
  // Opaque, so they show on a done card's green too; narrower when a set has two amounts, so a row still fits a phone.
  const field = cn('h-9 bg-background text-center tabular-nums', easier || timed ? 'w-12' : 'w-16')
  const units = useUnits()
  const t = useT().training.fields
  const unit = seconds ? t.secondsUnit : t.repsUnit
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
      <Input
        inputMode="numeric"
        enterKeyHint="done"
        autoComplete="off"
        className={field}
        aria-label={t.of(seconds ? t.seconds : t.reps, name)}
        aria-invalid={parseAmount(typed.reps) === undefined}
        value={typed.reps}
        onChange={(e) => onChange({ reps: e.target.value })}
        onBlur={onLeave}
      />
      {easier && (
        <>
          <span className="shrink-0 text-muted-foreground">+</span>
          <Input
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(t.easier(easier, seconds), name)}
            aria-invalid={parseAmount(typed.easier) === undefined}
            value={typed.easier}
            onChange={(e) => onChange({ easier: e.target.value })}
            onBlur={onLeave}
          />
        </>
      )}
      <span className="w-7 shrink-0 text-xs text-muted-foreground">{unit}</span>
      {timed && (
        <>
          <Input
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(t.timed, name)}
            aria-invalid={parseAmount(typed.timed) === undefined}
            value={typed.timed}
            onChange={(e) => onChange({ timed: e.target.value })}
            onBlur={onLeave}
          />
          <span className="w-7 shrink-0 text-xs text-muted-foreground">{t.repsUnit}</span>
        </>
      )}
      {kg && (
        <>
          <Input
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(weightUnit(units), name)}
            aria-invalid={parseKg(typed.kg, units) === undefined}
            value={typed.kg}
            onChange={(e) => onChange({ kg: e.target.value })}
            onBlur={onLeave}
          />
          <span className="shrink-0 text-xs text-muted-foreground">{weightUnit(units)}</span>
        </>
      )}
    </div>
  )
}
