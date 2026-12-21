// The fields of the Training screen's exercise card (EntryCard.tsx): the next set's steppers, the day's setting of
// the exercise, and a done set's reps and kg (or bands: BandPicker.tsx) under Details.
import { useEffect, useRef, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { formatShortDay } from '../../common/dates.ts'
import { useT } from '../../i18n/index.ts'
import type { SetValues } from '../../../shared/training/rules.ts'
import type { Band } from '../../../shared/training/bands.ts'
import { BandPicker } from './BandPicker.tsx'
import { fieldText, loadText, parseAmount, parseKg, parseSetting } from '../sets.ts'
import { useUnits, weightUnit } from '../../common/units.ts'
import type { Exercise, SetDetail } from '../types.ts'

/** A field of the next set between − and +: + on an empty field starts from 0; − stops at min. */
export function Stepper({
  label,
  field,
  text,
  step,
  min,
  parse,
  decimal = false,
  onChange,
}: {
  label: string // above it: "Reps", "kg"
  field: string // the field's name: "Reps of next set"
  text: string
  step: number
  min?: number
  parse: (text: string) => number | null | undefined
  decimal?: boolean
  onChange: (text: string) => void
}) {
  const value = parse(text)
  const by = (delta: number) => onChange(fieldText(Math.round(((typeof value === 'number' ? value : 0) + delta) * 100) / 100))
  const t = useT().training.fields
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5">
      <span className="stepper-label max-w-full truncate text-[11px] font-medium text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-lg"
          className="size-10 rounded-full"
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
          className="h-10 w-12 bg-background px-1 text-center text-base font-semibold tabular-nums"
          aria-label={field}
          aria-invalid={value === undefined}
          placeholder="–"
          value={text}
          onChange={(e) => onChange(e.target.value)}
        />
        <Button type="button" variant="outline" size="icon-lg" className="size-10 rounded-full" aria-label={t.more(label)} onClick={() => by(step)}>
          <Plus />
        </Button>
      </div>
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
  onSave: (value: number | null, before?: number) => void
}) {
  const [text, setText] = useState(fieldText(current?.value ?? null))
  const [beforeText, setBeforeText] = useState('')
  const before = parseSetting(beforeText)
  const parsed = parseSetting(text)
  const changedToday = current?.since === date
  const t = useT()
  const tt = t.training.setting

  function save() {
    if (parsed === undefined) return
    if (parsed === (current?.value ?? null)) return setText(fieldText(current?.value ?? null))
    if (parsed === null && !changedToday) return setText(fieldText(current?.value ?? null)) // nothing of this day to take back
    onSave(parsed)
  }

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
          value={text}
          aria-invalid={parsed === undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={save}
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
            if (typeof before === 'number') onSave(current.value, before)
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

export type SetText = { reps: string; kg: string; easier: string; timed: string } // as typed

/**
 * The reps (or seconds) and kg of one done set, both optional; for exercises that track bands, its bands instead of kg.
 * Shows what is typed; passes numbers on once both fields hold one (or nothing), so "22," waits for its decimal. A
 * band tapped is passed on at once, with the numbers the fields held last.
 */
export function DoneSetRow({
  setNumber,
  detail,
  measure,
  weighted,
  banded,
  bands,
  easier,
  countsReps,
  onChange,
  onLeave,
}: {
  setNumber: number
  detail: SetDetail | undefined
  measure: Exercise['measure']
  weighted: boolean
  banded: boolean
  bands: readonly Band[]
  easier: Exercise['easier']
  countsReps: boolean
  onChange: (values: SetValues) => void
  onLeave: () => void
}) {
  const units = useUnits()
  const reps = detail?.reps ?? null
  const weightKg = detail?.weightKg ?? null
  const easierReps = detail?.easierReps ?? null
  const timedReps = detail?.timedReps ?? null
  const bandIds = detail?.bands ?? null
  const bandsKey = bandIds?.join(',') ?? '' // (a new list with each answer: compared as text)
  const [text, setText] = useState<SetText>({
    reps: fieldText(reps),
    kg: loadText(weightKg, units),
    easier: fieldText(easierReps),
    timed: fieldText(timedReps),
  })
  const typed = useRef<SetValues>({ reps, weightKg, easierReps, timedReps, bands: bandIds }) // the values the fields hold
  const fields = useT().training.fields

  // Values that come from elsewhere (a reload, another phone) replace the fields; the user's own typing comes back
  // here as the same numbers and is left alone.
  useEffect(() => {
    if (reps !== typed.current.reps) setText((text) => ({ ...text, reps: fieldText(reps) }))
    if (weightKg !== typed.current.weightKg) setText((text) => ({ ...text, kg: loadText(weightKg, units) }))
    if (easierReps !== typed.current.easierReps) setText((text) => ({ ...text, easier: fieldText(easierReps) }))
    if (timedReps !== typed.current.timedReps) setText((text) => ({ ...text, timed: fieldText(timedReps) }))
    typed.current = { reps, weightKg, easierReps, timedReps, bands: bandIds }
  }, [reps, weightKg, easierReps, timedReps, bandsKey]) // (bandIds by its text)

  /** Passes the set's values on when they differ from what it has. */
  function save(values: SetValues) {
    typed.current = values
    const changed =
      values.reps !== reps ||
      values.weightKg !== weightKg ||
      values.easierReps !== easierReps ||
      values.timedReps !== timedReps ||
      (values.bands?.join(',') ?? '') !== bandsKey
    if (changed) onChange(values)
  }

  function change(changed: SetText) {
    setText(changed)
    const values = {
      reps: parseAmount(changed.reps),
      weightKg: parseKg(changed.kg, units),
      easierReps: parseAmount(changed.easier),
      timedReps: parseAmount(changed.timed),
    }
    if (Object.values(values).includes(undefined)) return
    save({ ...(values as Omit<SetValues, 'bands'>), bands: typed.current.bands ?? null })
  }

  const setFields = (
    <SetFields
      label={fields.setLabel(setNumber)}
      name={fields.set(setNumber)}
      measure={measure}
      weighted={weighted}
      easier={easier}
      countsReps={countsReps}
      text={text}
      onChange={change}
      onLeave={onLeave}
    />
  )
  if (!banded) return setFields
  return (
    <div className="flex flex-col gap-1.5">
      {setFields}
      <div className="pl-14">
        <BandPicker
          name={fields.of(fields.bands, fields.set(setNumber))}
          ids={bandIds}
          bands={bands}
          onChange={(ids) => save({ ...typed.current, bands: ids })}
        />
      </div>
    </div>
  )
}

/**
 * The fields of one set: reps (or seconds), "+" the easier variation's reps for exercises with one, the reps within
 * the seconds for held exercises that count them, and, for weighted exercises, kg. Comma or point both work.
 */
function SetFields({
  label,
  name,
  measure,
  weighted,
  easier,
  countsReps,
  text,
  onChange,
  onLeave,
}: {
  label: string
  name: string // in the field names: "Reps of set 2"
  measure: Exercise['measure']
  weighted: boolean
  easier: Exercise['easier']
  countsReps: boolean
  text: SetText
  onChange: (text: SetText) => void
  onLeave?: () => void
}) {
  // Opaque, so they show on a done card's green too; narrower when a set has two amounts, so a row still fits a phone.
  const field = cn('h-9 bg-background text-center tabular-nums', easier || countsReps ? 'w-12' : 'w-16')
  const units = useUnits()
  const t = useT().training.fields
  const seconds = measure === 'seconds'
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
        aria-invalid={parseAmount(text.reps) === undefined}
        value={text.reps}
        onChange={(e) => onChange({ ...text, reps: e.target.value })}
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
            aria-invalid={parseAmount(text.easier) === undefined}
            value={text.easier}
            onChange={(e) => onChange({ ...text, easier: e.target.value })}
            onBlur={onLeave}
          />
        </>
      )}
      <span className="w-7 shrink-0 text-xs text-muted-foreground">{unit}</span>
      {countsReps && (
        <>
          <Input
            inputMode="numeric"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(t.timed, name)}
            aria-invalid={parseAmount(text.timed) === undefined}
            value={text.timed}
            onChange={(e) => onChange({ ...text, timed: e.target.value })}
            onBlur={onLeave}
          />
          <span className="w-7 shrink-0 text-xs text-muted-foreground">{t.repsUnit}</span>
        </>
      )}
      {weighted && (
        <>
          <Input
            inputMode="decimal"
            enterKeyHint="done"
            autoComplete="off"
            className={field}
            aria-label={t.of(weightUnit(units), name)}
            aria-invalid={parseKg(text.kg, units) === undefined}
            value={text.kg}
            onChange={(e) => onChange({ ...text, kg: e.target.value })}
            onBlur={onLeave}
          />
          <span className="shrink-0 text-xs text-muted-foreground">{weightUnit(units)}</span>
        </>
      )}
    </div>
  )
}
