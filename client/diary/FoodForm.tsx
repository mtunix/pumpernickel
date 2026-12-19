import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { ScanBarcodeButton } from './barcode/BarcodeScanner.tsx'
import { nutrientKeys, type FoodInput, type NutrientKey, type Unit } from './diary-types.ts'
import { getT, useT } from '../i18n/index.ts'
import { inputNumber, parseNumber } from '../common/units.ts'
import { useBusy } from '../common/use-busy.ts'

/** A nutrient field's label: "kcal", "Protein (g)", "of which sugar (g)". */
function nutrientLabel(key: NutrientKey) {
  const t = getT()
  if (key === 'kcal') return t.common.nutrients.kcal
  const name = key === 'sugar' ? t.foods.form.ofWhichSugar : key === 'saturatedFat' ? t.foods.form.ofWhichSaturated : t.common.nutrients[key]
  return t.foods.form.grams(name)
}

/** Starting values; the scanner can pass { barcodes: [code] }, the search { name: query }. */
export type FoodDraft = Partial<FoodInput>

/** Everything as typed; converted on submit. */
type Form = {
  name: string
  brand: string
  unit: Unit
  nutrients: Record<NutrientKey, string>
  portions: { name: string; amount: string }[]
  barcodes: string[]
  favourite: boolean
}

function toForm(draft: FoodDraft): Form {
  const shown = (value: number | null | undefined) => (value === null || value === undefined ? '' : inputNumber(value, 2))
  return {
    name: draft.name ?? '',
    brand: draft.brand ?? '',
    unit: draft.unit ?? 'g',
    nutrients: Object.fromEntries(nutrientKeys.map((key) => [key, shown(draft.nutrients?.[key])])) as Form['nutrients'],
    portions: (draft.portions ?? []).map((p) => ({ name: p.name, amount: shown(p.amount) })),
    barcodes: draft.barcodes ?? [],
    favourite: draft.favourite ?? false,
  }
}

/**
 * An own food from its label (per 100 g or ml), with portions and barcodes, or the correction of a copy.
 * A barcode is typed in or scanned (Scan only reads the code, nothing is looked up).
 */
export function FoodForm(props: {
  initial?: FoodDraft
  submitLabel: string
  onSubmit: (food: FoodInput) => unknown // a promise: no second submit until it is done
  children?: React.ReactNode // more buttons next to submit
}) {
  const t = useT()
  const [form, setForm] = useState(() => toForm(props.initial ?? {}))
  const [problem, setProblem] = useState('')
  const [busy, run] = useBusy()

  const update = (change: Partial<Form>) => setForm({ ...form, ...change })

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const nutrients = {} as FoodInput['nutrients']
    for (const key of nutrientKeys) {
      const value = parseNumber(form.nutrients[key])
      if (form.nutrients[key].trim() !== '' && !(value >= 0)) return setProblem(t.foods.form.enterNumber(nutrientLabel(key)))
      nutrients[key] = form.nutrients[key].trim() === '' ? null : value
    }
    const portions = form.portions.filter((p) => p.name.trim() || p.amount.trim()).map((p) => ({ name: p.name.trim(), amount: parseNumber(p.amount) }))
    setProblem('')
    const food = {
      name: form.name,
      brand: form.brand.trim() || null,
      unit: form.unit,
      nutrients,
      portions,
      barcodes: form.barcodes.map((code) => code.trim()).filter(Boolean),
      favourite: form.favourite,
    }
    void run(() => props.onSubmit(food))
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={t.foods.form.label}>
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label={t.common.name}>
          <Input value={form.name} onChange={(e) => update({ name: e.target.value })} required />
        </Field>
        <Field label={t.foods.form.unit}>
          <NativeSelect value={form.unit} onChange={(e) => update({ unit: e.target.value as Unit })}>
            <NativeSelectOption value="g">g</NativeSelectOption>
            <NativeSelectOption value="ml">ml</NativeSelectOption>
          </NativeSelect>
        </Field>
        <Field label={t.foods.form.brand} className="col-span-2">
          <Input value={form.brand} onChange={(e) => update({ brand: e.target.value })} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.foods.form.per100(form.unit)}</legend>
        <div className="grid grid-cols-2 gap-3">
          {nutrientKeys.map((key) => (
            <Field key={key} label={nutrientLabel(key)}>
              <Input
                inputMode="decimal"
                value={form.nutrients[key]}
                onChange={(e) => update({ nutrients: { ...form.nutrients, [key]: e.target.value } })}
                required={key === 'kcal'}
                placeholder={key === 'kcal' ? undefined : t.foods.form.unknown}
              />
            </Field>
          ))}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.foods.form.portions}</legend>
        {form.portions.map((portion, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={t.foods.form.portionName(i + 1)}
              placeholder={t.foods.form.portionExample}
              className="flex-1"
              value={portion.name}
              onChange={(e) => update({ portions: form.portions.map((p, j) => (j === i ? { ...p, name: e.target.value } : p)) })}
            />
            <Input
              aria-label={t.foods.form.portionAmount(i + 1, form.unit)}
              inputMode="decimal"
              className="w-20"
              value={portion.amount}
              onChange={(e) => update({ portions: form.portions.map((p, j) => (j === i ? { ...p, amount: e.target.value } : p)) })}
            />
            <span className="text-sm text-muted-foreground">{form.unit}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.foods.form.removePortion(i + 1)}
              onClick={() => update({ portions: form.portions.filter((_, j) => j !== i) })}
            >
              <X />
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => update({ portions: [...form.portions, { name: '', amount: '' }] })}
        >
          <Plus /> {t.foods.form.addPortion}
        </Button>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t.foods.form.barcodes}</legend>
        {form.barcodes.map((code, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={t.foods.form.barcode(i + 1)}
              inputMode="numeric"
              className="flex-1 tabular-nums"
              value={code}
              onChange={(e) => update({ barcodes: form.barcodes.map((c, j) => (j === i ? e.target.value : c)) })}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t.foods.form.removeBarcode(i + 1)}
              onClick={() => update({ barcodes: form.barcodes.filter((_, j) => j !== i) })}
            >
              <X />
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => update({ barcodes: [...form.barcodes, ''] })}>
            <Plus /> {t.foods.form.addBarcode}
          </Button>
          <ScanBarcodeButton onCode={(code) => update({ barcodes: [...form.barcodes.filter((c) => c.trim() && c.trim() !== code), code] })} />
        </div>
      </fieldset>

      <label className="flex items-center justify-between gap-3 text-sm font-medium">
        {t.foods.favourite}
        <Switch checked={form.favourite} onCheckedChange={(favourite) => update({ favourite })} aria-label={t.foods.favourite} />
      </label>

      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      <div className="keyboard-bar flex flex-wrap gap-2 bg-popover">
        <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={busy}>
          {props.submitLabel}
        </Button>
        {props.children}
      </div>
    </form>
  )
}

function Field(props: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${props.className ?? ''}`}>
      <span className="font-medium">{props.label}</span>
      {props.children}
    </label>
  )
}
