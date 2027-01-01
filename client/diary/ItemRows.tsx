import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { AmountStep, defaultAmount, scaleNutrients } from './AmountStep.tsx'
import { isYourFood, nutrientKeys, type FoodItem, type FoodNutrients, type Item, type Portion } from './diary-types.ts'
import { FoodSearch } from './FoodSearch.tsx'
import { amountLimit, isAmount, maxAmount } from '../../shared/diary/rules.ts'
import { useT } from '../i18n/index.ts'
import { foodAmountUnit, formatFoodAmount, formatKcal, getUnits, inputNumber, parseNumber, type UnitSystem, useUnits } from '../common/units.ts'

/**
 * A recipe ingredient or combo item being edited: text is the count of `portion`, else the amount in `unit` (the
 * food's g/ml, or oz / fl oz with imperial; unset: g/ml).
 */
export type ItemDraft = {
  key: number
  food: FoodItem
  portion: Portion | null
  text: string
  unit?: { label: string; per: number }
  saved?: { text: string; amount: number; count: number } // as loaded: left as shown, both stay exactly as stored
}

let nextKey = 1

/** A new draft: a portion count, or an amount in the food's unit shown as the unit system has it. */
function newDraft(food: FoodItem, portion: Portion | null, count: number, amount: number, units: UnitSystem): ItemDraft {
  const unit = foodAmountUnit(food.unit, units)
  const text = inputNumber(portion ? count : amount / unit.per, 2)
  return { key: nextKey++, food, portion, unit, text, saved: { text, amount, count } }
}

/** A draft from a saved item (its portion as it was entered, even if the food no longer has it). */
export function draftOf(item: Pick<Item, 'food' | 'amount' | 'portionName' | 'portionCount'>, units: UnitSystem = getUnits()): ItemDraft {
  const portion = item.portionName ? { name: item.portionName, amount: item.amount / (item.portionCount ?? 1) } : null
  return newDraft(item.food, portion, item.portionCount ?? 1, item.amount, units)
}

/** The amount in the food's unit (g/ml, also when typed in oz); NaN when the text is no positive number. May be over maxAmount: isAmount. */
export function amountOf(draft: ItemDraft) {
  if (draft.saved && draft.text === draft.saved.text) return draft.saved.amount
  const typed = parseNumber(draft.text)
  const amount = draft.portion ? draft.portion.amount * typed : typed * (draft.unit?.per ?? 1)
  return amount > 0 ? amount : NaN
}

/** What is wrong with the drafts' amounts, or undefined: one over the limit, else (missing) one without an amount. */
export function amountProblem(drafts: ItemDraft[], missing: string) {
  const wrong = drafts.map(amountOf).filter((amount) => !isAmount(amount))
  if (!wrong.length) return undefined
  return wrong.some((amount) => amount > maxAmount) ? amountLimit() : missing
}

/** The item of a recipe/combo body: your food by id, a reference food by its id (the server copies it). */
export function itemBody(draft: ItemDraft) {
  const which = isYourFood(draft.food) ? { foodId: draft.food.foodId } : { refId: draft.food.id }
  const count = draft.text === draft.saved?.text ? draft.saved.count : parseNumber(draft.text)
  const portion = draft.portion ? { portionName: draft.portion.name, portionCount: count } : {}
  return { ...which, amount: amountOf(draft), ...portion }
}

/** The sum of the drafts' nutrients; unknown only when no item knows it. Invalid amounts count nothing. */
export function draftTotals(drafts: ItemDraft[]): FoodNutrients {
  const total = Object.fromEntries(nutrientKeys.map((key) => [key, null])) as FoodNutrients
  for (const draft of drafts) {
    const amount = amountOf(draft)
    if (!isAmount(amount)) continue
    const nutrients = scaleNutrients(draft.food.nutrients, amount)
    for (const key of nutrientKeys) if (nutrients[key] !== null) total[key] = (total[key] ?? 0) + nutrients[key]!
  }
  return total
}

/** One item: name, amount field (grams/ml or number of portions), kcal of that amount; extra controls left and right. */
export function ItemRow(props: {
  draft: ItemDraft
  onChange: (draft: ItemDraft) => void
  leading?: React.ReactNode
  trailing?: React.ReactNode
  dimmed?: boolean
}) {
  const { draft } = props
  const t = useT()
  const units = useUnits()
  const amount = amountOf(draft)
  const kcal = draft.food.nutrients.kcal
  return (
    <li className={cn('flex items-center gap-3 py-2', props.dimmed && 'opacity-50')} aria-label={draft.food.name}>
      {props.leading}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{draft.food.name}</span>
        {amount > maxAmount ? (
          <span className="text-xs text-destructive">{amountLimit()}</span>
        ) : (
          <span className="text-xs text-muted-foreground tabular-nums">
            {amount > 0 && kcal !== null ? t.foods.kcal(formatKcal((kcal * amount) / 100)) : t.common.unknown}
            {draft.portion && amount > 0 ? ` · ${formatFoodAmount(amount, draft.food.unit, units)}` : ''}
          </span>
        )}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <Input
          aria-label={t.foods.item.amountOf(draft.food.name)}
          inputMode="decimal"
          className="h-9 w-20 text-right tabular-nums"
          value={draft.text}
          onChange={(e) => props.onChange({ ...draft, text: e.target.value })}
          onFocus={(e) => e.target.select()}
          aria-invalid={!isAmount(amount)}
          disabled={props.dimmed}
        />
        <span className="max-w-20 truncate text-xs text-muted-foreground">
          {draft.portion ? `× ${draft.portion.name}` : (draft.unit?.label ?? draft.food.unit)}
        </span>
      </span>
      {props.trailing}
    </li>
  )
}

/** Search a food and choose its amount (no meal), for adding it to a recipe or combo. */
export function ItemPicker(props: { title: string; onAdd: (draft: ItemDraft) => void; onCancel: () => void; check?: (food: FoodItem) => string | null }) {
  const t = useT()
  const [query, setQuery] = useState('')
  const [food, setFood] = useState<FoodItem>()
  const [problem, setProblem] = useState('')

  function pick(picked: FoodItem) {
    const refused = props.check?.(picked)
    setProblem(refused ?? '')
    if (!refused) setFood(picked)
  }

  return (
    <section aria-label={props.title} className="flex flex-col gap-3 rounded-lg border bg-background p-3">
      <div className="flex items-center gap-1">
        <Button type="button" variant="ghost" size="icon" aria-label={t.common.back} onClick={food ? () => setFood(undefined) : props.onCancel}>
          <ChevronLeft />
        </Button>
        <h3 className="font-medium">{props.title}</h3>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
      {food ? (
        <AmountStep
          food={food}
          meals={[]}
          initial={{ meal: 'breakfast', ...defaultAmount({ portions: food.portions }) }}
          submitLabel={t.common.add}
          onSubmit={(choice) => {
            const portion = choice.portionName ? (food.portions.find((p) => p.name === choice.portionName) ?? null) : null
            props.onAdd(newDraft(food, portion, choice.portionCount ?? 1, choice.amount, getUnits()))
          }}
        />
      ) : (
        <FoodSearch query={query} onQueryChange={setQuery} onPick={pick} autoFocus />
      )}
    </section>
  )
}
