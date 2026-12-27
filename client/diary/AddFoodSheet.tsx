import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, CircleAlert, PackagePlus, Zap } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { AmountStep, amountText, defaultAmount, MealPicker } from './AmountStep.tsx'
import { formatNumber, inputNumber, parseNumber } from '../common/units.ts'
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
import { FoodSearch, Hint } from './FoodSearch.tsx'
import { useT } from '../i18n/index.ts'
import { refreshOfflineData } from '../offline/local-data.ts'
import { useBusy } from '../common/use-busy.ts'
import { optimisticCombo, optimisticEntry, optimisticQuick } from '../offline/optimistic.ts'
import { writes } from '../offline/writes.ts'
import { kcalFromMacros } from '../../shared/diary/rules.ts'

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

  const adding = useRef(new Set<number>()) // by "+", on their way: a double tap logs one once, two foods in a row both
  /** "+" on a suggested food: logged with its steady amount; the sheet stays open. */
  async function addSteady(food: SuggestedFood) {
    if (adding.current.has(food.foodId)) return
    adding.current.add(food.foodId)
    const choice = { ...food.last!, meal: props.meal }
    try {
      setError('')
      const entry = await api.send(writes.logFood({ date: props.date }, logBody(food, choice), optimisticEntry(props.date, food, choice)))
      props.onAdded([entry])
      setAdded((was) => ({ foodIds: new Set([...was.foodIds, food.foodId]), text: t.diary.sheet.added(food.name, amountText({ ...choice, unit: food.unit })) }))
      suggestionsRead.reload() // what goes with it moves up
    } catch (e) {
      setError((e as Error).message)
    } finally {
      adding.current.delete(food.foodId)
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
