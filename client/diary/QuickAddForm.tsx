// "Quick add" in the add sheet (AddFoodSheet.tsx), and a quick entry's values when it is changed (EditEntrySheet.tsx).
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatNumber, inputNumber, parseNumber } from '../common/units.ts'
import { useBusy } from '../common/use-busy.ts'
import { useT } from '../i18n/index.ts'
import { kcalFromMacros } from '../../shared/diary/rules.ts'
import { MealPicker } from './AmountStep.tsx'
import type { Meal, MealKey } from './diary-types.ts'

const quickKeys = ['kcal', 'protein', 'carbs', 'sugar', 'fat', 'saturatedFat', 'fibre', 'salt'] as const

/**
 * A one-off entry straight into the diary, no food saved: name + kcal, or only macros and the kcal counted from them;
 * sugar, saturated fat, fibre and salt optional.
 */
export function QuickAddForm(props: {
  meals: Meal[]
  meal: MealKey
  initial?: { name: string } & Partial<Record<(typeof quickKeys)[number], number | null>>
  submitLabel?: string
  onSubmit: (body: { meal: MealKey; quick: { name: string; nutrients: Record<string, number | null> } }) => unknown
  children?: React.ReactNode
}) {
  const t = useT()
  const [busy, run] = useBusy()
  const shown = (value: number | null | undefined) => (value === null || value === undefined ? '' : inputNumber(value, 3))
  const [meal, setMeal] = useState(props.meal)
  const [name, setName] = useState(props.initial?.name ?? '')
  const [values, setValues] = useState(
    Object.fromEntries(quickKeys.map((key) => [key, shown(props.initial?.[key])])) as Record<(typeof quickKeys)[number], string>,
  )
  // two columns: each "of which" next to what it is part of
  const nutrients = t.common.nutrients
  const labels = {
    kcal: nutrients.kcal,
    protein: `${nutrients.protein} (g)`,
    carbs: `${nutrients.carbs} (g)`,
    sugar: t.diary.quick.ofWhichSugar,
    fat: `${nutrients.fat} (g)`,
    saturatedFat: t.diary.quick.ofWhichSaturated,
    fibre: `${nutrients.fibre} (g)`,
    salt: `${nutrients.salt} (g)`,
  }
  const typed = (text: string) => (text.trim() === '' ? null : parseNumber(text))
  const counted = kcalFromMacros({ protein: typed(values.protein), carbs: typed(values.carbs), fat: typed(values.fat) })
  const fromMacros = values.kcal.trim() === '' && counted !== null && Number.isFinite(counted)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    const nutrients = Object.fromEntries(Object.entries(values).map(([key, text]) => [key, text.trim() === '' ? null : parseNumber(text)]))
    void run(() => props.onSubmit({ meal, quick: { name: name.trim() || t.diary.quickAdd, nutrients } }))
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={t.diary.quickAdd}>
      {!props.initial && <p className="text-sm text-muted-foreground">{t.diary.quick.intro}</p>}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.common.name}</span>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.diary.quickAdd} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
          <label key={key} className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{labels[key]}</span>
            <Input
              inputMode="decimal"
              pattern="\d+([.,]\d+)?"
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
              placeholder={key === 'kcal' ? t.diary.quick.fromMacrosPlaceholder : t.common.optional}
            />
            {key === 'kcal' && fromMacros && (
              <span className="text-xs text-muted-foreground">{t.diary.quick.fromMacros(formatNumber(counted, { digits: 0 }))}</span>
            )}
          </label>
        ))}
      </div>
      <MealPicker meals={props.meals} value={meal} onChange={setMeal} />
      <div className="keyboard-bar flex gap-2 bg-popover">
        <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={busy}>
          {props.submitLabel ?? t.common.add}
        </Button>
        {props.children}
      </div>
    </form>
  )
}
