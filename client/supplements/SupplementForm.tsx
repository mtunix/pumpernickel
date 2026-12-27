// A supplement's form on More → Supplements: in its card (SupplementCard.tsx) and in AddSupplement, the Add card
// under the list (SupplementsPage.tsx) with presets to start from.
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { api } from '../common/api.ts'
import { weekdayName } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { schedules, supplementUnits, type Schedule } from '../../shared/supplements.ts'
import { isCreatineName, parseNumber, unitText, type Slot } from './supplement-types.ts'
import { suggestedSlot, timingHints } from './supplement-hints.ts'
import { formatWeight, inputNumber, shownToKg, useUnits, weightUnit } from '../common/units.ts'
import { useOpened } from '../common/opened.ts'
import { useBusy } from '../common/use-busy.ts'
import { HintLines } from './TimingHints.tsx'

/** The presets to start from; the names are in the language shown (t.supplements.add.presets). */
const presets = [
  { key: 'creatine', dose: 5, unit: 'g' },
  { key: 'vitaminD3', dose: 1000, unit: 'IU' },
  { key: 'omega3', dose: 1, unit: 'capsule' },
  { key: 'magnesium', dose: 300, unit: 'mg' },
  { key: 'zinc', dose: 10, unit: 'mg' },
  { key: 'calcium', dose: 500, unit: 'mg' },
] as const

export type Run = (request: Promise<unknown>) => Promise<boolean>

export type Other = { name: string; slot?: string }

type Fields = {
  name: string
  dose: number
  unit: string
  waterKg: number | null
  step: number | null
  slot: string
  schedule: Schedule
  weekdays: number[] | null
}

/** Name, usual dose, unit and (creatine) the water held with full stores. */
export function SupplementForm(props: {
  initial?: Partial<Fields>
  slots: Slot[]
  others: Other[]
  isNew?: boolean // a new one named creatine holds water unless switched off
  submitLabel: string
  onSubmit: (fields: Fields) => Promise<boolean>
  onDone?: () => void
}) {
  const t = useT()
  const initial = props.initial ?? {}
  const [name, setName] = useState(initial.name ?? '')
  const [dose, setDose] = useState(initial.dose === undefined ? '' : inputNumber(initial.dose, 3))
  const [unit, setUnit] = useState(initial.unit ?? 'g')
  const units = useUnits()
  const [holdsWater, setHoldsWater] = useState(initial.waterKg != null)
  // in the unit shown; left as shown, the stored kg are kept (1 kg shows as 2.2 lb, which is 0.998 kg)
  const waterShown = formatWeight(initial.waterKg ?? 1, units, { digits: 2, unit: false })
  const [water, setWater] = useState(waterShown)
  const [step, setStep] = useState(initial.step == null ? '' : inputNumber(initial.step, 3))
  // A new one starts at the time its name suggests, until When is picked by hand.
  const [slot, setSlot] = useState(initial.slot ?? (props.isNew ? suggestedSlot(initial.name ?? '') : 'any'))
  const [slotPicked, setSlotPicked] = useState(false)
  const [schedule, setSchedule] = useState<Schedule>(initial.schedule ?? 'daily')
  const [weekdays, setWeekdays] = useState<number[]>(initial.weekdays ?? [])
  const [busy, run] = useBusy()
  const doseValue = parseNumber(dose)
  const waterValue = water === waterShown ? (initial.waterKg ?? 1) : shownToKg(parseNumber(water), units) // kg
  const stepValue = step.trim() ? parseNumber(step) : null
  const stepValid = stepValue === null || (stepValue > 0 && (!(doseValue > 0) || stepValue <= doseValue))
  const valid =
    name.trim() !== '' &&
    doseValue > 0 &&
    stepValid &&
    (!holdsWater || (waterValue >= 0 && waterValue <= 3)) &&
    (schedule !== 'weekdays' || weekdays.length > 0)

  // A new supplement named creatine holds water unless switched off; its time follows the name until picked by hand.
  function changeName(next: string) {
    if (props.isNew && !slotPicked) setSlot(suggestedSlot(next))
    if (props.isNew && isCreatineName(next) !== isCreatineName(name)) {
      setHoldsWater(isCreatineName(next))
      if (isCreatineName(next)) setUnit('g')
    }
    setName(next)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    run(async () => {
      const ok = await props.onSubmit({
        name: name.trim(),
        dose: doseValue,
        unit,
        waterKg: holdsWater ? waterValue : null,
        step: stepValue,
        slot,
        schedule,
        weekdays: schedule === 'weekdays' ? [...weekdays].sort() : null,
      })
      if (ok) props.onDone?.()
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.common.name}</span>
        <Input value={name} onChange={(e) => changeName(e.target.value)} maxLength={60} required />
      </label>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">{t.supplements.form.usualDose}</span>
          <Input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} aria-invalid={dose !== '' && !(doseValue > 0)} required />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">{t.supplements.form.unit}</span>
          <NativeSelect value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full">
            {supplementUnits.map((u) => (
              <NativeSelectOption key={u} value={u} disabled={holdsWater && u !== 'g'}>
                {unitText(u)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.when}</span>
        <NativeSelect
          value={slot}
          onChange={(e) => {
            setSlot(e.target.value)
            setSlotPicked(true)
          }}
          className="w-full"
        >
          {props.slots.map((s) => (
            <NativeSelectOption key={s.key} value={s.key}>
              {s.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {name.trim() && (
        <HintLines
          hints={timingHints([...props.others, { name: name.trim(), slot }]).filter((hint) =>
            hint.kind === 'apart' ? hint.names.includes(name.trim()) : hint.name === name.trim(),
          )}
        />
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.howOften}</span>
        <NativeSelect value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)} className="w-full">
          {schedules.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {t.supplements.schedules[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {schedule === 'weekdays' && (
        <fieldset className="flex flex-wrap gap-x-3 gap-y-2 text-sm">
          <legend className="sr-only">{t.supplements.form.weekdays}</legend>
          {[1, 2, 3, 4, 5, 6, 7].map((day) => (
            <label key={day} className="flex items-center gap-1.5">
              <Checkbox
                checked={weekdays.includes(day)}
                onCheckedChange={(on) => setWeekdays(on === true ? [...weekdays, day] : weekdays.filter((d) => d !== day))}
                aria-label={weekdayName(day)}
              />
              <span aria-hidden>{weekdayName(day, 'short')}</span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.perTap}</span>
        <Input
          inputMode="decimal"
          className="w-32"
          value={step}
          placeholder={t.supplements.form.wholeDose}
          onChange={(e) => setStep(e.target.value)}
          aria-invalid={!stepValid}
        />
      </label>
      <p className="-mt-1.5 text-xs text-muted-foreground">{t.supplements.form.hint}</p>
      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">{t.supplements.form.holdsWater}</span>
            <span className="text-xs text-muted-foreground">{t.supplements.form.holdsWaterHint}</span>
          </span>
          <Switch
            checked={holdsWater}
            onCheckedChange={(on) => {
              setHoldsWater(on)
              if (on) setUnit('g')
            }}
          />
        </label>
        {holdsWater && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{t.supplements.form.water(weightUnit(units))}</span>
            <Input
              inputMode="decimal"
              className="w-24"
              value={water}
              onChange={(e) => setWater(e.target.value)}
              aria-invalid={!(waterValue >= 0 && waterValue <= 3)}
            />
            <span className="text-xs text-muted-foreground">
              {t.supplements.form.waterHint(formatWeight(1, units), formatWeight(0.5, units, { unit: false }), formatWeight(2, units))}
            </span>
          </label>
        )}
      </div>
      <Button type="submit" className="self-start" disabled={!valid || busy}>
        {props.submitLabel}
      </Button>
    </form>
  )
}

export function AddSupplement({ run, slots, others }: { run: Run; slots: Slot[]; others: Other[] }) {
  const t = useT()
  // The form, empty or filled in from a preset (each tap on one starts it afresh: shown).
  const [form, openForm, closeForm] = useOpened<{ preset?: { name: string; dose: number; unit: string }; shown: number }>()

  if (!form)
    return (
      <Button variant="outline" className="self-start" onClick={() => openForm({ shown: 0 })}>
        <Plus /> {t.supplements.add.title}
      </Button>
    )
  const { preset } = form
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.supplements.add.title}</h2>
        <CardDescription>{t.supplements.add.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button
              key={p.key}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => openForm({ preset: { name: t.supplements.add.presets[p.key], dose: p.dose, unit: p.unit }, shown: form.shown + 1 })}
            >
              {t.supplements.add.presets[p.key]}
            </Button>
          ))}
        </div>
        <SupplementForm
          key={form.shown}
          initial={preset && { name: preset.name, dose: preset.dose, unit: preset.unit, waterKg: isCreatineName(preset.name) ? 1 : null }}
          isNew
          slots={slots}
          others={others} // the list shown with Add: the active ones
          submitLabel={t.common.add}
          onSubmit={(fields) => run(api.post('/api/supplements', fields))}
          onDone={closeForm}
        />
      </CardContent>
    </Card>
  )
}
