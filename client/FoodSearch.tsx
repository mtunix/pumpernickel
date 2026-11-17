import { useEffect, useState } from 'react'
import { ChevronDown, Info, Search, Star } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { formatNumber } from './AmountStep.tsx'
import type { FoodItem, FoodSearch as SearchResult, OtherSearch, Suggestions } from './diary-types.ts'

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

const liveErrors = {
  rateLimited: 'Open Food Facts allows only a few searches per minute. Try again in a minute.',
  timeout: "Open Food Facts didn't answer in time. Try again later.",
  unavailable: "Open Food Facts can't be reached right now. Try again later.",
}

/**
 * The food search of the add sheet: groups Yours, Generic (BLS) and Products in Germany, a collapsed
 * "Other countries" list (live, only asked when opened) and, before anything is typed, the suggestions.
 * `toolbar` sits next to the search field (for a scan button).
 */
export function FoodSearch(props: {
  query: string
  onQueryChange: (query: string) => void
  onPick: (food: FoodItem) => void
  suggestions?: Suggestions
  toolbar?: React.ReactNode
  autoFocus?: boolean
}) {
  const query = useDebounced(props.query)
  const [result, setResult] = useState<SearchResult & { query: string }>()
  const [othersOpen, setOthersOpen] = useState(false)
  const [others, setOthers] = useState<OtherSearch & { query: string }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!searchable(query)) return
    let current = true // an older, slower answer must not replace a newer one
    api
      .get<SearchResult>(`/api/foods/search?q=${encodeURIComponent(query)}`)
      .then((found) => current && (setResult({ ...found, query }), setFailed(false)))
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [query])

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

  const shown = searchable(props.query) && result ? result : undefined
  const empty = shown && !shown.yours.length && !shown.generic.length && !shown.germany.length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            aria-label="Search foods"
            placeholder="Search foods"
            className="h-11 pl-9 text-base"
            value={props.query}
            onChange={(e) => props.onQueryChange(e.target.value)}
            autoFocus={props.autoFocus}
            enterKeyHint="search"
          />
        </div>
        {props.toolbar}
      </div>

      {!searchable(props.query) && props.suggestions && <SuggestionList suggestions={props.suggestions} onPick={props.onPick} />}

      {failed && searchable(props.query) && <Hint>The search didn't answer. Check the connection and try again.</Hint>}
      {shown?.databaseMissing && <Hint>The food database isn't there yet, so only your own foods are searched.</Hint>}
      {shown && (
        <>
          <Group title="Yours" foods={shown.yours} onPick={props.onPick} />
          <Group title="Generic (BLS)" foods={shown.generic} onPick={props.onPick} />
          <Group title="Products in Germany" foods={shown.germany} onPick={props.onPick} />
          {empty && <p className="text-sm text-muted-foreground">Nothing found in Germany. Try other words or the other countries.</p>}
        </>
      )}

      {searchable(props.query) && (
        <section aria-label="Other countries" className="flex flex-col gap-2">
          <button
            type="button"
            aria-expanded={othersOpen}
            onClick={() => setOthersOpen(!othersOpen)}
            className="flex items-center gap-1.5 self-start text-sm font-medium text-muted-foreground outline-none focus-visible:underline"
          >
            <ChevronDown className={cn('size-4 transition-transform', !othersOpen && '-rotate-90')} aria-hidden />
            Other countries
          </button>
          {othersOpen && others?.query !== query && <p className="text-sm text-muted-foreground">Searching Open Food Facts…</p>}
          {othersOpen && others?.query === query && (
            <>
              {others.error && <Hint>{liveErrors[others.error]}</Hint>}
              {!others.error && !others.items.length && <p className="text-sm text-muted-foreground">Nothing found in other countries.</p>}
              <FoodList foods={others.items} onPick={props.onPick} label="Other countries found" showCountries />
            </>
          )}
        </section>
      )}
    </div>
  )
}

function SuggestionList({ suggestions, onPick }: { suggestions: Suggestions; onPick: (food: FoodItem) => void }) {
  const favouriteIds = new Set(suggestions.favourites.map((food) => food.id))
  const recent = suggestions.recent.filter((food) => !favouriteIds.has(food.id))
  if (!suggestions.favourites.length && !recent.length)
    return <p className="text-sm text-muted-foreground">Type at least 2 letters. Foods you log show up here next time.</p>
  return (
    <>
      <Group title="Favourites" foods={suggestions.favourites} onPick={onPick} />
      <Group title="Recent" foods={recent} onPick={onPick} />
    </>
  )
}

function Group(props: { title: string; foods: FoodItem[]; onPick: (food: FoodItem) => void }) {
  if (!props.foods.length) return null
  return (
    <section aria-label={props.title} className="flex flex-col gap-1.5">
      <h3 className="text-xs font-medium text-muted-foreground uppercase">{props.title}</h3>
      <FoodList foods={props.foods} onPick={props.onPick} />
    </section>
  )
}

function FoodList(props: { foods: FoodItem[]; onPick: (food: FoodItem) => void; label?: string; showCountries?: boolean }) {
  if (!props.foods.length) return null
  return (
    <ul aria-label={props.label} className="flex flex-col overflow-hidden rounded-lg border bg-background">
      {props.foods.map((food) => (
        <li key={food.id} className="border-b last:border-b-0">
          <button
            type="button"
            className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
            onClick={() => props.onPick(food)}
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-center gap-1 text-sm font-medium">
                <span className="line-clamp-2">{food.name}</span>
                {'favourite' in food && food.favourite === true && <Star className="size-3.5 shrink-0 fill-current text-amber-500" aria-label="Favourite" />}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[food.brand, props.showCountries ? food.countries.join(', ') : null].filter(Boolean).join(' · ') ||
                  (food.source === 'bls' ? 'BLS' : '')}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
              <span className="text-sm font-medium text-foreground">{food.nutrients.kcal === null ? '–' : Math.round(food.nutrients.kcal)} kcal</span>
              <span>
                {food.nutrients.protein === null ? '–' : formatNumber(food.nutrients.protein)} g P / 100 {food.unit}
              </span>
            </span>
          </button>
        </li>
      ))}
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
