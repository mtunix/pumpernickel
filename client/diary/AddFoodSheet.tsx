import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, CircleAlert, PackagePlus, Zap } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { useBusyEach } from '../common/use-busy.ts'
import { AmountStep, amountText, defaultAmount } from './AmountStep.tsx'
import { ComboStep, type ComboLog } from './ComboStep.tsx'
import {
  isYourFood,
  type AmountChoice,
  type Combo,
  type DiaryEntry,
  type FoodInput,
  type FoodItem,
  type Meal,
  type MealKey,
  type SuggestedFood,
  type Suggestions,
  type UsualFood,
  type YourFood,
} from './diary-types.ts'
import { FoodForm, type FoodDraft } from './FoodForm.tsx'
import { Hint } from '../common/Hint.tsx'
import { FoodSearch } from './FoodSearch.tsx'
import { QuickAddForm } from './QuickAddForm.tsx'
import { useT } from '../i18n/index.ts'
import { refreshOfflineData } from '../offline/local-data.ts'
import { optimisticCombo, optimisticEntry, optimisticQuick } from '../offline/optimistic.ts'
import { writes } from '../offline/writes.ts'

/** What a toolbar (e.g. the barcode scanner) can do in the sheet. */
export type AddSheetActions = {
  /** Go on with this food (from the search, a barcode lookup, …): its amount, or "Create food" when its kcal are not known. */
  pick: (food: FoodItem) => void
  createFood: (draft?: FoodDraft, note?: string) => void // open "Create food", e.g. with { barcodes: [code] } and why
  quickAdd: () => void
}

type Step =
  | { name: 'search' }
  | { name: 'amount'; food: FoodItem }
  | { name: 'combo'; combo: Combo }
  | { name: 'quick' }
  | { name: 'create'; draft: FoodDraft; note?: string }

/** "Create food" filled in with what is known of a food that can't be logged as it is. */
const draftOf = ({ name, brand, unit, nutrients, portions, barcodes }: FoodItem): FoodDraft => ({ name, brand, unit, nutrients, portions, barcodes })

/** The body of POST /api/days/:date/diary for a food: your food by id, a reference food by its id (copied on first use). */
export function logBody(food: FoodItem, choice: AmountChoice & { meal: MealKey }) {
  const which = isYourFood(food) ? { foodId: food.foodId } : { refId: food.id }
  return {
    ...which,
    meal: choice.meal,
    ...(choice.portionName ? { portionName: choice.portionName, portionCount: choice.portionCount } : { amount: choice.amount }),
  }
}

/**
 * Full-screen sheet to log food into a date's meal: search (with suggestions before typing) → amount → added.
 * A combo → its foods with amounts → one entry each. The meal's usual foods → logged together. A suggested food with a
 * steady amount → "+" logs it at once and the sheet stays open for the next one (the suggestions are asked again). Also "Quick add" (name + kcal) and "Create food". `toolbar` renders next to the search field and gets the
 * sheet's actions, so a scanner can plug in without changing this file.
 */
export function AddFoodSheet(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  date: string
  meal: MealKey
  meals: Meal[]
  onAdded: (entries: DiaryEntry[]) => void
  toolbar?: (actions: AddSheetActions) => React.ReactNode
}) {
  const t = useT()
  const [step, setStep] = useState<Step>({ name: 'search' })
  // An answer moves the sheet on only from the step it was sent from, not one opened meanwhile (Back, or closed and
  // opened again): what is typed there stays.
  const stepNow = useRef(step)
  stepNow.current = step
  const [query, setQuery] = useState('')
  // Asked afresh each time it opens (url null while closed), and again after each "+".
  const suggestionsRead = usePageData<Suggestions>(props.open ? `/api/diary/suggestions?meal=${props.meal}&date=${props.date}` : null)
  const suggestions = suggestionsRead.data
  const combos = usePageData<Combo[]>(props.open ? `/api/combos/suggestions?meal=${props.meal}&date=${props.date}` : null).data
  const [error, setError] = useState('')
  const [added, setAdded] = useState<{ foodIds: Set<number>; text: string }>({ foodIds: new Set(), text: '' }) // by "+", while open
  const mealName = props.meals.find((m) => m.key === props.meal)?.name ?? props.meal

  // Every time it opens: back to an empty search with fresh suggestions for that meal.
  useEffect(() => {
    if (!props.open) return
    setStep({ name: 'search' })
    setQuery('')
    setError('')
    setAdded({ foodIds: new Set(), text: '' })
    void refreshOfflineData(api.get, { force: false }) // your foods and combos for searching offline
  }, [props.open, props.meal, props.date])

  // Offline the suggestions are the last ones saved, so the foods just added by "+" are left out here as well.
  const shownSuggestions = suggestions && {
    ...suggestions,
    recent: suggestions.recent.filter((food) => !added.foodIds.has(food.foodId)),
    usual: atLeastTwo((suggestions.usual ?? []).filter((item) => !added.foodIds.has(item.food.foodId))),
  }

  const actions: AddSheetActions = {
    pick: (food) => go(food.nutrients.kcal === null ? { name: 'create', draft: draftOf(food), note: t.diary.sheet.kcalUnknown } : { name: 'amount', food }),
    createFood: (draft, note) => go({ name: 'create', draft: draft ?? {}, note }),
    quickAdd: () => go({ name: 'quick' }),
  }

  function go(next: Step) {
    setError('')
    setStep(next)
  }

  // optimistic: the entry as it shows while it waits for a connection (offline/queue.ts); it throws the server's
  // refusal for input the server would refuse, shown like the server's answer
  async function add(body: object, optimistic: () => DiaryEntry) {
    try {
      const entry = await api.send(writes.logFood({ date: props.date }, body, optimistic()))
      props.onAdded([entry])
      if (stepNow.current === step) props.onOpenChange(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // The meal the sheet adds to: the answer to a "+" is only shown in the meal it was tapped in.
  const place = `${props.date} ${props.meal}`
  const placeNow = useRef(place)
  placeNow.current = place
  // By "+": a double tap logs a food once; another food right after it, or the same one in another meal, is logged too.
  const [, runSteady] = useBusyEach()
  /** "+" on a suggested food: logged with its steady amount; the sheet stays open. */
  const addSteady = (food: SuggestedFood) => runSteady(`${place} ${food.foodId}`, () => logSteady(food))

  async function logSteady(food: SuggestedFood) {
    const choice = { ...food.last!, meal: props.meal }
    try {
      setError('')
      const entry = await api.send(writes.logFood({ date: props.date }, logBody(food, choice), optimisticEntry(props.date, food, choice)))
      props.onAdded([entry])
      if (placeNow.current !== place) return
      setAdded((was) => ({ foodIds: new Set([...was.foodIds, food.foodId]), text: t.diary.sheet.added(food.name, amountText({ ...choice, unit: food.unit })) }))
      suggestionsRead.reload() // what goes with it moves up
    } catch (e) {
      setError((e as Error).message)
    }
  }

  /** The meal's usual foods that are ticked, one entry each, in order. */
  async function addUsual(items: UsualFood[]) {
    const entries: DiaryEntry[] = []
    try {
      for (const { food, amount } of items) {
        const choice = { ...amount, meal: props.meal }
        entries.push(await api.send(writes.logFood({ date: props.date }, logBody(food, choice), optimisticEntry(props.date, food, choice))))
      }
      props.onAdded(entries)
      if (stepNow.current === step) props.onOpenChange(false)
    } catch (e) {
      if (entries.length) props.onAdded(entries)
      setError((e as Error).message)
    }
  }

  async function addCombo(combo: Combo, body: ComboLog) {
    try {
      const { entries } = await api.send(writes.logCombo({ date: props.date }, body, optimisticCombo(props.date, combo, body)))
      props.onAdded(entries)
      if (stepNow.current === step) props.onOpenChange(false)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function create(food: FoodInput) {
    try {
      const created = await api.post<YourFood>('/api/your-foods', food)
      if (stepNow.current === step) go({ name: 'amount', food: created })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const titles = {
    search: t.diary.meals.addTo(mealName),
    amount: t.diary.sheet.howMuch,
    combo: t.diary.sheet.logCombo,
    quick: t.diary.quickAdd,
    create: t.diary.sheet.createFood,
  }

  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-xl gap-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] data-[side=bottom]:top-0 sm:rounded-t-xl sm:data-[side=bottom]:top-[8%]"
        onOpenAutoFocus={(e) => step.name !== 'search' && focusSheet(e)}
      >
        <div className="flex items-center gap-1 border-b px-2 py-2 pr-12">
          {step.name !== 'search' && (
            <Button variant="ghost" size="icon-lg" aria-label={t.common.back} onClick={() => go({ name: 'search' })}>
              <ChevronLeft />
            </Button>
          )}
          <SheetTitle className={step.name === 'search' ? 'px-2' : ''}>{titles[step.name]}</SheetTitle>
          <SheetDescription className="sr-only">{t.diary.sheet.description(mealName)}</SheetDescription>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <Alert variant="destructive" className="mb-4">
              <CircleAlert />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {step.name === 'search' && (
            <div className="flex flex-col gap-4">
              {added.text && (
                <p role="status" className="flex items-start gap-2 rounded-lg bg-muted p-2.5 text-sm">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {added.text}
                </p>
              )}
              {/* The German names take two lines on a small phone. */}
              <div className="grid grid-cols-2 gap-2 *:h-auto *:min-h-9 *:py-1.5 *:whitespace-normal">
                <Button variant="outline" size="lg" onClick={actions.quickAdd}>
                  <Zap /> {t.diary.quickAdd}
                </Button>
                <Button variant="outline" size="lg" onClick={() => actions.createFood({ name: query.trim() })}>
                  <PackagePlus /> {t.diary.sheet.createFood}
                </Button>
              </div>
              <FoodSearch
                query={query}
                onQueryChange={setQuery}
                onPick={actions.pick}
                suggestions={shownSuggestions}
                comboSuggestions={combos}
                forMeal={{ meal: props.meal, name: mealName, date: props.date }}
                onQuickAdd={addSteady}
                onLogUsual={addUsual}
                onPickCombo={(combo) => go({ name: 'combo', combo })}
                toolbar={props.toolbar?.(actions)}
                autoFocus
              />
            </div>
          )}
          {step.name === 'amount' && (
            <AmountStep
              key={step.food.id}
              food={step.food}
              meals={props.meals}
              initial={{ meal: props.meal, ...defaultAmount({ portions: step.food.portions, last: isYourFood(step.food) ? step.food.last : null }) }}
              submitLabel={t.common.add}
              onSubmit={(choice) => add(logBody(step.food, choice), () => optimisticEntry(props.date, step.food, choice))}
            />
          )}
          {step.name === 'combo' && (
            <ComboStep key={step.combo.id} combo={step.combo} meals={props.meals} meal={props.meal} onSubmit={(body) => addCombo(step.combo, body)} />
          )}
          {step.name === 'quick' && (
            <QuickAddForm meals={props.meals} meal={props.meal} onSubmit={(body) => add(body, () => optimisticQuick(props.date, body))} />
          )}
          {step.name === 'create' && (
            <div className="flex flex-col gap-4">
              {step.note && <Hint>{step.note}</Hint>}
              <FoodForm initial={step.draft} submitLabel={t.diary.sheet.createAndContinue} onSubmit={create} />
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** The usual foods are offered together only while at least two of them are left. */
const atLeastTwo = <T,>(items: T[]) => (items.length >= 2 ? items : [])
