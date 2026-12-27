import { useEffect, useState } from 'react'
import { ChevronDown, CookingPot, Info, Layers, Plus, Search, Star } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { amountText } from './AmountStep.tsx'
import { formatFoodAmount, formatNumber, getUnits } from '../common/units.ts'
import type { Combo, FoodItem, FoodSearch as SearchResult, MealKey, OtherSearch, SuggestedFood, Suggestions, UsualFood } from './diary-types.ts'
import { getLocale, type Messages, useT } from '../i18n/index.ts'
import { foodDataText } from '../setup/food-data.ts'
import { mismatchText } from '../food-data/FoodDatabaseCard.tsx'
import { countryName } from '../food-data/FoodImport.tsx'
import { UsualCard } from './UsualCard.tsx'

/** Waits until typing pauses before searching. */
export function useDebounced<T>(value: T, ms = 250) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return debounced
}

const searchable = (query: string) => query.trim().length >= 2

/** The generic group's title and the credit line under the results, by the food country's generic source. */
const genericSource = (source: 'bls' | 'usda', texts: Messages['diary']['search']) =>
  source === 'bls' ? { title: texts.genericBls, credits: texts.creditsBls } : { title: texts.genericUsda, credits: texts.creditsUsda }

/**
 * The food search of the add sheet: groups Yours, Generic (BLS for Germany, USDA for the English-speaking countries;
 * none elsewhere) and Products in <the food country> (e.g. "Products in Germany"; just "Products" for an answer
 * without the country, e.g. offline), a collapsed "Other countries" list (live, only asked when opened) and, before anything is typed, the suggestions.
 * With onPickCombo, matching combos come right after Yours (and comboSuggestions before typing).
 * `toolbar` sits next to the search field (for a scan button). With forMeal (the add sheet), your foods are ranked
 * for that meal; onQuickAdd puts a one-tap button on suggested foods with a steady amount, onLogUsual shows the
 * meal's usual foods on top.
 */
export function FoodSearch(props: {
  query: string
  onQueryChange: (query: string) => void
  onPick: (food: FoodItem) => void
  suggestions?: Suggestions
  comboSuggestions?: Combo[]
  onPickCombo?: (combo: Combo) => void
  toolbar?: React.ReactNode
  autoFocus?: boolean
  forMeal?: { meal: MealKey; name: string; date: string }
  onQuickAdd?: (food: SuggestedFood) => void
  onLogUsual?: (items: UsualFood[]) => unknown
}) {
  const t = useT()
  const texts = t.diary.search
  const query = useDebounced(props.query)
  const [result, setResult] = useState<SearchResult & { query: string }>()
  const [othersOpen, setOthersOpen] = useState(false)
  const [others, setOthers] = useState<OtherSearch & { query: string }>()
  const [failed, setFailed] = useState(false)
  const [combos, setCombos] = useState<{ query: string; items: Combo[] }>()
  const withCombos = !!props.onPickCombo
  const mealParams = props.forMeal ? `&meal=${props.forMeal.meal}&date=${props.forMeal.date}` : ''

  useEffect(() => {
    if (!searchable(query)) return
    let current = true // an older, slower answer must not replace a newer one
    api
      .get<SearchResult>(`/api/foods/search?q=${encodeURIComponent(query)}${mealParams}`)
      // products ?? []: an answer from before the group was renamed (it was "germany")
      .then((found) => current && (setResult({ ...found, products: found.products ?? [], query }), setFailed(false)))
      .catch(() => current && (setResult(undefined), setFailed(true))) // not the foods of the search before
    return () => {
      current = false
    }
  }, [query, mealParams])

  useEffect(() => {
    if (!withCombos || !searchable(query)) return
    let current = true
    api
      .get<Combo[]>(`/api/combos?q=${encodeURIComponent(query)}`)
      .then((items) => current && setCombos({ query, items }))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [query, withCombos])

  useEffect(() => {
    if (!othersOpen || !searchable(query) || others?.query === query) return
    let current = true
    api
      .get<OtherSearch>(`/api/foods/search-other?q=${encodeURIComponent(query)}`)
      .then((found) => current && setOthers({ ...found, query }))
      .catch(() => current && setOthers({ items: [], error: 'unavailable', query }))
    return () => {
      current = false
    }
  }, [othersOpen, query, others?.query])

  function toggleOthers() {
    if (!othersOpen && others?.error) setOthers(undefined) // opened again: asked again
    setOthersOpen(!othersOpen)
  }

  const shown = searchable(props.query) && result ? result : undefined
  const shownCombos = shown && combos?.query === shown.query ? combos.items : []
  const empty = shown && !shown.yours.length && !shownCombos.length && !shown.generic.length && !shown.products.length
  // in the language shown: English as the server names it ("the United Kingdom"), others plain ("Schweiz")
  const country = shown?.country ? (getLocale().startsWith('en') ? shown.country.name : countryName(shown.country, true)) : undefined
  const generic = shown?.country?.generic ? genericSource(shown.country.generic, texts) : undefined
  const mismatch = shown && mismatchText(shown.country, shown.databaseCountry)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label={texts.label}
            placeholder={texts.label}
            className="h-11 pl-9 text-base"
            value={props.query}
            onChange={(e) => props.onQueryChange(e.target.value)}
            autoFocus={props.autoFocus}
            enterKeyHint="search"
          />
        </div>
        {props.toolbar}
      </div>

      {!searchable(props.query) && props.suggestions && (
        <SuggestionList
          suggestions={props.suggestions}
          onPick={props.onPick}
          combos={props.comboSuggestions ?? []}
          onPickCombo={props.onPickCombo}
          mealName={props.forMeal?.name}
          onQuickAdd={props.onQuickAdd}
          onLogUsual={props.onLogUsual}
        />
      )}

      {failed && searchable(props.query) && <Hint>{texts.failed}</Hint>}
      {shown?.databaseMissing && <Hint>{foodDataText({ databaseMissing: true })}</Hint>}
      {mismatch && (
        <Hint>
          {texts.onlyYours} {mismatch}
        </Hint>
      )}
      {shown?.offline && <Hint>{texts.offline}</Hint>}
      {shown && (
        <>
          <Group title={texts.yours} foods={shown.yours} onPick={props.onPick} />
          {props.onPickCombo && <ComboGroup combos={shownCombos} onPick={props.onPickCombo} />}
          <Group title={generic?.title ?? texts.generic} foods={shown.generic} onPick={props.onPick} />
          <Group title={country ? texts.productsIn(country) : texts.products} foods={shown.products} onPick={props.onPick} />
          {empty && !shown.offline && !shown.databaseMissing && !mismatch && (
            <p className="text-sm text-muted-foreground">
              {country ? texts.nothingFoundIn(country) : texts.nothingFound} {texts.tryOther}
            </p>
          )}
          {empty && (shown.offline || shown.databaseMissing || mismatch) && <p className="text-sm text-muted-foreground">{texts.nothingInYours}</p>}
        </>
      )}

      {searchable(props.query) && (
        <section aria-label={texts.otherCountries} className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={othersOpen}
            onClick={toggleOthers}
            className="flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground outline-none focus-visible:underline"
          >
            <ChevronDown className={cn('size-4 transition-transform', !othersOpen && '-rotate-90')} aria-hidden />
            {texts.otherCountries}
          </button>
          {othersOpen && others?.query !== query && <p className="text-sm text-muted-foreground">{texts.searchingOff}</p>}
          {othersOpen && others?.query === query && (
            <>
              {others.error && <Hint>{texts.liveErrors[others.error]}</Hint>}
              {!others.error && !others.items.length && <p className="text-sm text-muted-foreground">{texts.nothingInOthers}</p>}
              <FoodList foods={others.items} onPick={props.onPick} label={texts.otherCountriesFound} showCountries />
            </>
          )}
        </section>
      )}

      {shown && (
        // with the results, only the sources in use: the food country's generic foods (BLS, USDA or none) and OFF
        <p className="text-xs text-muted-foreground">{generic?.credits ?? texts.creditsOff}</p>
      )}
    </div>
  )
}

function SuggestionList(props: {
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
      <Group title={texts.favourites} foods={suggestions.favourites} onPick={onPick} />
      {props.onPickCombo && <ComboGroup combos={props.combos} onPick={props.onPickCombo} />}
      <Group title={texts.suggested} foods={recent} onPick={onPick} onQuickAdd={props.onQuickAdd} />
    </>
  )
}

/** Combos: name, how many foods, total kcal and protein. */
function ComboGroup(props: { combos: Combo[]; onPick: (combo: Combo) => void }) {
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

function Group(props: { title: string; foods: FoodItem[]; onPick: (food: FoodItem) => void; onQuickAdd?: (food: SuggestedFood) => void }) {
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

function FoodList(props: {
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

/** A calm note, not an error. */
export function Hint({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 rounded-lg bg-muted p-2.5 text-sm text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  )
}
