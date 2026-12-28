import { useEffect, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { Hint } from '../common/Hint.tsx'
import { standalone } from '../common/standalone.ts'
import { useDebounced } from '../common/use-debounced.ts'
import type { Combo, FoodItem, FoodSearch as SearchResult, MealKey, OtherSearch, SuggestedFood, Suggestions, UsualFood } from './diary-types.ts'
import { getLocale, type Messages, useT } from '../i18n/index.ts'
import { ProductsNotHere } from '../food-data/FoodPacks.tsx'
import { countryName, foodDataText, mismatchText } from '../food-data/food-data-text.ts'
import { ComboGroup, FoodGroup, FoodList, SuggestionList } from './FoodLists.tsx'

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
          <FoodGroup title={texts.yours} foods={shown.yours} onPick={props.onPick} />
          {props.onPickCombo && <ComboGroup combos={shownCombos} onPick={props.onPickCombo} />}
          <FoodGroup title={generic?.title ?? texts.generic} foods={shown.generic} onPick={props.onPick} />
          <FoodGroup title={country ? texts.productsIn(country) : texts.products} foods={shown.products} onPick={props.onPick} />
          {standalone && !shown.products.length && !shown.databaseMissing && <ProductsNotHere />}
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
              {others.error && <Hint>{standalone && others.error === 'unavailable' ? t.standalone.unreachable : texts.liveErrors[others.error]}</Hint>}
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
