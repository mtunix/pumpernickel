import { useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { amountLimit, isAmount, maxAmount, scale } from '../../shared/diary/rules.ts'
import { amountUnits, foodAmountUnit, formatFoodAmount, formatNumber, getUnits, inputNumber, parseNumber, type UnitSystem, useUnits } from '../common/units.ts'
import { useT } from '../i18n/index.ts'
import { useBusy } from '../common/use-busy.ts'
import type { AmountChoice, FoodNutrients, Meal, MealKey, Portion, Unit } from './diary-types.ts'

/**
 * True when a portion's name already says its weight or volume ("1 portion (40 g)", "250ml", "4 oz"); others
 * ("Scheibe", "1 cup, chopped" from USDA) are shown with their weight.
 */
export const namesWeight = (name: string) => /\d\s*(k?g|mg|ml|cl|dl|l|fl\.? ?oz|oz|lbs?)\b/i.test(name)

/**
 * "150 g", "1 Scheibe (40 g)", "1 portion (40 g)" or "2 × 1 Scheibe · 80 g"; with imperial "5.29 oz",
 * "1 Scheibe (1.41 oz)", "1 cup, chopped (5.64 oz)".
 */
export function amountText(
  entry: { amount: number | null; unit: string | null; portionName: string | null; portionCount: number | null },
  units: UnitSystem = getUnits(),
) {
  if (entry.amount === null) return ''
  const grams = formatFoodAmount(entry.amount, (entry.unit ?? 'g') as Unit, units)
  if (!entry.portionName) return grams
  const count = entry.portionCount ?? 1
  if (count !== 1) return `${formatNumber(count, { digits: 2 })} × ${entry.portionName} · ${grams}`
  return namesWeight(entry.portionName) ? entry.portionName : `${entry.portionName} (${grams})`
}

/**
 * "Scheibe (40 g)", "Scheibe (1.41 oz)", "1 cup, chopped (5.64 oz)"; a name that already has its weight
 * ("1 portion (40 g)", "50 g") stays as it is.
 */
export const portionLabel = (portion: Portion, unit: string, units: UnitSystem = getUnits()) =>
  namesWeight(portion.name) ? portion.name : `${portion.name} (${formatFoodAmount(portion.amount, unit as Unit, units)})`

/** The meals as one row of buttons, easy to hit with a thumb. */
export function MealPicker(props: { meals: Meal[]; value: MealKey; onChange: (meal: MealKey) => void }) {
  const t = useT()
  return (
    <div role="radiogroup" aria-label={t.diary.amount.meal} className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
      {props.meals.map((meal) => (
        <button
          key={meal.key}
          type="button"
          role="radio"
          aria-checked={props.value === meal.key}
          onClick={() => props.onChange(meal.key)}
          className={cn(
            'min-h-9 truncate rounded-md px-1 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            props.value === meal.key && 'bg-background text-foreground shadow-sm',
          )}
        >
          {meal.name}
        </button>
      ))}
    </div>
  )
}

/** kcal big, then protein, carbs, fat. Unknown values show as "–". */
export function NutrientPreview({ nutrients, label }: { nutrients: FoodNutrients; label?: string }) {
  const t = useT()
  const names = t.common.nutrients
  const value = (number: number | null, unit = ' g', digits = 1) => (number === null ? t.common.unknown : `${formatNumber(number, { digits })}${unit}`)
  return (
    <dl aria-label={label ?? t.diary.amount.nutrients} className="grid grid-cols-4 gap-2 rounded-lg border bg-muted/40 p-3 text-center">
      {(
        [
          ['kcal', value(nutrients.kcal, '', 0)],
          ['protein', value(nutrients.protein)],
          ['carbs', value(nutrients.carbs)],
          ['fat', value(nutrients.fat)],
        ] as const
      ).map(([key, shown]) => (
        <div key={key} className="flex flex-col">
          <dt className="text-xs text-muted-foreground">{names[key]}</dt>
          <dd className={cn('font-semibold tabular-nums', key === 'kcal' && 'text-lg leading-6')}>{shown}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The nutrients of an amount, scaled as the server logs it. */
export const scaleNutrients = (per100: FoodNutrients, amount: number): FoodNutrients => scale(per100, amount / 100)

/** What a food is logged with first: how it was logged last, else its first portion, else 100 g/ml. */
export function defaultAmount(food: { portions: Portion[]; last?: AmountChoice | null }): AmountChoice {
  if (food.last) return food.last
  if (food.portions.length) return { amount: food.portions[0].amount, portionName: food.portions[0].name, portionCount: 1 }
  return { amount: 100, portionName: null, portionCount: null }
}

export type AmountFood = {
  name: string
  brand: string | null
  unit: Unit
  nutrients: FoodNutrients // per 100
  portions: Portion[]
  kcalMismatch?: boolean
}

/**
 * How much of a food and in which meal, with a live preview: grams/ml, or a count of a portion (OFF serving,
 * your portions). With imperial units an amount is typed in oz (fl oz for a food in ml) unless g/ml is picked, and
 * logged as the exact grams (3 oz = 85.05 g). Used to add a food and to change an entry (logged: its amount left as
 * shown stays exactly the one it has, also one over the limit from before there was one).
 */
export function AmountStep(props: {
  food: AmountFood
  meals: Meal[] // none: no meal picker (an ingredient)
  initial: AmountChoice & { meal: MealKey }
  logged?: boolean // initial is an entry's
  submitLabel: string
  onSubmit: (choice: AmountChoice & { meal: MealKey }) => unknown // a promise: no second submit until it is done
  children?: React.ReactNode // more buttons next to submit
}) {
  const { food } = props
  const t = useT()
  const texts = t.diary.amount
  const [busy, run] = useBusy()
  const [meal, setMeal] = useState(props.initial.meal)
  const [portionName, setPortionName] = useState(props.initial.portionName)
  // Without a portion: typed in the food's unit or (imperial) oz / fl oz, which is the one to start with then.
  const system = useUnits()
  const units = amountUnits(food.unit, system)
  const [unitLabel, setUnitLabel] = useState(foodAmountUnit(food.unit, system).label)
  const [text, setText] = useState(() =>
    inputNumber(props.initial.portionName ? (props.initial.portionCount ?? 1) : props.initial.amount / foodAmountUnit(food.unit, system).per, 2),
  )
  const [shown] = useState({ text, unitLabel })
  const unit = units.find((u) => u.label === unitLabel) ?? units[0]
  const portion = food.portions.find((p) => p.name === portionName)
  const typed = parseNumber(text)
  const kept = props.logged && text === shown.text && unitLabel === shown.unitLabel && portionName === props.initial.portionName
  const amount = kept ? props.initial.amount : portion ? portion.amount * typed : typed * unit.per
  const valid = kept || isAmount(amount)

  /** A portion by name, or (name null) an amount in one of the units. */
  function choose(name: string | null, label = food.unit as string) {
    if (name === portionName && (name !== null || label === unit.label)) return
    const next = food.portions.find((p) => p.name === name)
    const per = units.find((u) => u.label === label)?.per ?? 1
    // keep the same amount when it fits: 80 g ↔ 2 × 40 g ↔ 2.82 oz
    const grams = valid ? amount : 100
    setText(next ? inputNumber(Math.max(grams / next.amount, 0.25), 2) : inputNumber(grams / per, per === 1 ? 1 : 2))
    setPortionName(name)
    setUnitLabel(label)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    if (kept) return void run(() => props.onSubmit({ ...props.initial, meal }))
    void run(() => props.onSubmit({ meal, amount, portionName: portion ? portion.name : null, portionCount: portion ? typed : null }))
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={texts.label}>
      <div>
        <p className="font-medium">{food.name}</p>
        <p className="text-sm text-muted-foreground">
          {food.brand && `${food.brand} · `}
          {texts.perHundred(food.nutrients.kcal === null ? t.common.unknown : formatNumber(food.nutrients.kcal, { digits: 0 }), food.unit)}
        </p>
      </div>
      {food.kcalMismatch && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-sm text-amber-800 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {texts.kcalMismatch}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Input
            aria-label={portion ? texts.numberOfPortions : texts.amountIn(unit.label)}
            inputMode="decimal"
            className="h-11 w-28 text-lg tabular-nums"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onFocus={(e) => e.target.select()}
            aria-invalid={!valid}
          />
          <span className="text-sm text-muted-foreground">
            {portion ? `× ${portion.name}${valid ? ` = ${formatFoodAmount(amount, food.unit, system)}` : ''}` : unit.label}
          </span>
        </div>
        {!valid && amount > maxAmount && (
          <p role="alert" className="text-sm text-destructive">
            {amountLimit()}
          </p>
        )}
        {food.portions.length + units.length > 1 && (
          <div role="radiogroup" aria-label={texts.unit} className="flex flex-wrap gap-1.5">
            {[
              ...units.map((u) => ({ name: null, unit: u.label, label: u.label })),
              ...food.portions.map((p) => ({ name: p.name, unit: food.unit as string, label: portionLabel(p, food.unit, system) })),
            ].map((option) => (
              <button
                key={option.name ?? `unit:${option.unit}`}
                type="button"
                role="radio"
                aria-checked={portion ? portionName === option.name : option.name === null && option.unit === unit.label}
                onClick={() => choose(option.name, option.unit)}
                className="min-h-8 rounded-full border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-checked:border-primary aria-checked:bg-primary/10 aria-checked:text-primary"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {props.meals.length > 0 && <MealPicker meals={props.meals} value={meal} onChange={setMeal} />}
      <NutrientPreview nutrients={valid ? scaleNutrients(food.nutrients, amount) : scaleNutrients(food.nutrients, 0)} label={texts.thisAmount} />
      <div className="keyboard-bar flex gap-2 bg-popover">
        <Button type="submit" size="lg" className="h-11 flex-1 text-base" disabled={!valid || busy}>
          {props.submitLabel}
        </Button>
        {props.children}
      </div>
    </form>
  )
}
