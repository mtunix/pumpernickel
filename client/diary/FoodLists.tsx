// The food search's lists (FoodSearch.tsx): the suggestions before anything is typed, foods by group, and combos.
import { CookingPot, Layers, Plus, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatFoodAmount, formatNumber, getUnits } from '../common/units.ts'
import { useT } from '../i18n/index.ts'
import { amountText } from './AmountStep.tsx'
import type { Combo, FoodItem, SuggestedFood, Suggestions, UsualFood } from './diary-types.ts'
import { UsualCard } from './UsualCard.tsx'

/** Before typing: the meal's usual foods, favourites, combos and foods suggested for it. */
export function SuggestionList(props: {
  suggestions: Suggestions
  onPick: (food: FoodItem) => void
  combos: Combo[]
  onPickCombo?: (combo: Combo) => void
  mealName?: string
  onQuickAdd?: (food: SuggestedFood) => void
  onLogUsual?: (items: UsualFood[]) => unknown
}) {
  const { suggestions, onPick } = props
  const texts = useT().diary.search
  const favouriteIds = new Set(suggestions.favourites.map((food) => food.id))
  const recent = suggestions.recent.filter((food) => !favouriteIds.has(food.id))
  // a suggested combo with just these foods already is the usual meal: no card that repeats it
  const usualIds = (suggestions.usual ?? [])
    .map((item) => item.food.foodId)
    .sort()
    .join()
  const comboHasIt = props.combos.some((combo) => [...new Set(combo.items.map((item) => item.foodId))].sort().join() === usualIds)
  const usual = props.onLogUsual && props.mealName && !comboHasIt ? (suggestions.usual ?? []) : []
  if (!suggestions.favourites.length && !recent.length && !props.combos.length && !usual.length)
    return <p className="text-sm text-muted-foreground">{texts.typeTwoLetters}</p>
  return (
    <>
      {usual.length > 0 && (
        // a new card (and ticks) when the usual foods change
        <UsualCard key={usual.map((item) => item.food.foodId).join()} mealName={props.mealName!} items={usual} onLog={props.onLogUsual!} />
      )}
      <FoodGroup title={texts.favourites} foods={suggestions.favourites} onPick={onPick} />
      {props.onPickCombo && <ComboGroup combos={props.combos} onPick={props.onPickCombo} />}
      <FoodGroup title={texts.suggested} foods={recent} onPick={onPick} onQuickAdd={props.onQuickAdd} />
    </>
  )
}

/** Combos: name, how many foods, total kcal and protein. */
export function ComboGroup(props: { combos: Combo[]; onPick: (combo: Combo) => void }) {
  const t = useT()
  if (!props.combos.length) return null
  return (
    <section aria-label={t.diary.search.combos} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-foreground uppercase">{t.diary.search.combos}</h3>
      <ul className="flex flex-col overflow-hidden rounded-lg border bg-background">
        {props.combos.map((combo) => (
          <li key={combo.id} className="border-b last:border-b-0">
            <button
              type="button"
              className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
              onClick={() => props.onPick(combo)}
            >
              <Layers className="size-4 shrink-0 text-primary" aria-hidden />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1 text-sm font-medium">
                  <span className="line-clamp-2">{combo.name}</span>
                  {combo.favourite && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label={t.diary.search.favourite} />}
                </span>
                <span className="truncate text-xs text-muted-foreground">{combo.items.map((item) => item.food.name).join(', ')}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
                <span className="text-sm font-medium text-foreground">{formatNumber(combo.totals.kcal ?? 0, { digits: 0 })} kcal</span>
                <span>
                  {combo.totals.protein === null ? t.common.unknown : formatNumber(combo.totals.protein)} g {t.common.macroLetters.protein}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Foods under a title; nothing without any. */
export function FoodGroup(props: { title: string; foods: FoodItem[]; onPick: (food: FoodItem) => void; onQuickAdd?: (food: SuggestedFood) => void }) {
  if (!props.foods.length) return null
  return (
    <section aria-label={props.title} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-foreground uppercase">{props.title}</h3>
      <FoodList foods={props.foods} onPick={props.onPick} onQuickAdd={props.onQuickAdd} />
    </section>
  )
}

/** A suggested food logged with one tap: the same amount the last 3 times in the meal. */
const steadyAmount = (food: FoodItem) => ('steady' in food && food.steady === true ? (food as SuggestedFood).last : null)

/** Foods with kcal and protein per 100 g/ml; onQuickAdd: a button that logs a steady amount at once. */
export function FoodList(props: {
  foods: FoodItem[]
  onPick: (food: FoodItem) => void
  onQuickAdd?: (food: SuggestedFood) => void
  label?: string
  showCountries?: boolean
}) {
  const t = useT()
  if (!props.foods.length) return null
  return (
    <ul aria-label={props.label} className="flex flex-col overflow-hidden rounded-lg border bg-background">
      {props.foods.map((food) => {
        const steady = props.onQuickAdd ? steadyAmount(food) : null
        return (
          <li key={food.id} className="flex items-center border-b last:border-b-0">
            <button
              type="button"
              className="flex min-h-12 min-w-0 flex-1 items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
              onClick={() => props.onPick(food)}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1 text-sm font-medium">
                  <span className="line-clamp-2">{food.name}</span>
                  {food.source === 'recipe' && <CookingPot className="size-3.5 shrink-0 text-primary" aria-label={t.diary.search.recipe} />}
                  {'favourite' in food && food.favourite === true && (
                    <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label={t.diary.search.favourite} />
                  )}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {[food.brand, props.showCountries ? food.countries.join(', ') : null].filter(Boolean).join(' · ') ||
                    ({ bls: 'BLS', usda: 'USDA', recipe: t.diary.search.recipe }[food.source] ?? '')}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
                <span className="text-sm font-medium text-foreground">
                  {food.nutrients.kcal === null ? t.common.unknown : formatNumber(food.nutrients.kcal, { digits: 0 })} kcal
                </span>
                <span>
                  {food.nutrients.protein === null ? t.common.unknown : formatNumber(food.nutrients.protein)} g {t.common.macroLetters.protein} / 100{' '}
                  {food.unit}
                </span>
              </span>
            </button>
            {steady && (
              <Button
                variant="secondary"
                size="sm"
                className="mr-2 shrink-0 tabular-nums"
                aria-label={t.diary.search.addAmount(amountText({ ...steady, unit: food.unit }), food.name)}
                onClick={() => props.onQuickAdd!(food as SuggestedFood)}
              >
                <Plus aria-hidden />
                {formatFoodAmount(steady.amount, food.unit, getUnits())}
              </Button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
