import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CloudUpload, Copy, Layers, Plus } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { AddFoodSheet } from './AddFoodSheet.tsx'
import { EditEntrySheet } from './EditEntrySheet.tsx'
import { SaveComboSheet } from './SaveComboSheet.tsx'
import { api } from '../common/api.ts'
import { writes } from '../offline/writes.ts'
import { amountText } from './AmountStep.tsx'
import { formatNumber } from '../common/units.ts'
import { ScanFoodButton } from './barcode/BarcodeScanner.tsx'
import { addDays, localToday } from '../common/dates.ts'
import { useOpened } from '../common/opened.ts'
import { usePageData } from '../common/page-data.ts'
import { useBusyEach } from '../common/use-busy.ts'
import { getT, useT } from '../i18n/index.ts'
import type { DiaryDay, DiaryEntry, FoodNutrients, Meal, MealKey } from './diary-types.ts'
import { mealAt } from './meal-at.ts'

/**
 * The date's meals on the Today screen: each meal's kcal and macros, entries with amount, kcal and macros, "+" to add,
 * tap to change, "Copy from yesterday" for an empty meal that had something then, "Save as combo" for a meal with
 * foods, and the "Day complete" switch. onChange runs after every change (the energy numbers above depend on it).
 * addNow: starts with the add sheet open, for the meal of the hour, and says so (onAddOpened).
 */
export function DiaryMeals(props: { date: string; onChange: () => void; addNow?: boolean; onAddOpened?: () => void }) {
  const t = useT()
  const m = t.diary.meals
  const diary = usePageData<DiaryDay>(`/api/days/${props.date}/diary`)
  const shown = diary.data
  const [adding, setAdding] = useState<MealKey | undefined>(() => (props.addNow ? mealAt(new Date().getHours()) : undefined))
  useEffect(() => {
    if (props.addNow) props.onAddOpened?.()
  }, [])
  const [editing, openEntry, closeEntry] = useOpened<DiaryEntry>()
  const [savingCombo, openCombo, closeCombo] = useOpened<Meal>()
  const [notice, setNotice] = useState('')
  const [copying, runCopy] = useBusyEach() // by copyKey
  const addButtons = useRef<Partial<Record<MealKey, HTMLButtonElement | null>>>({})
  // A combo saved after a refused change: its notice takes the place of the error line (the next save clears it).
  const error = notice ? '' : diary.error

  /** Sends a change, then reloads the meals and the numbers above; a refused change says why. */
  async function save(request: Promise<unknown>) {
    setNotice('')
    const saved = await diary.save(request)
    props.onChange()
    return saved
  }

  const copyKey = (meal?: { key: MealKey }) => `${props.date} ${meal?.key ?? 'day'}`
  const copyingDay = copying(copyKey())
  const copyingMeal = !!shown?.meals.some((meal) => copying(copyKey(meal)))

  function copyFromYesterday(meal?: Meal) {
    const yesterday = addDays(props.date, -1)
    return runCopy(copyKey(meal), () =>
      save(
        api.post<{ copied: number }>(`/api/days/${props.date}/diary/copy`, { from: yesterday, meal: meal?.key }).then(({ copied }) => {
          if (copied === 0) throw new Error(meal ? m.nothingInMealYesterday(meal.name) : m.nothingYesterday)
        }),
      ),
    )
  }

  const meals: Meal[] = shown?.meals.map(({ key, name }) => ({ key, name })) ?? []
  const dayEmpty = shown?.meals.every((meal) => meal.entries.length === 0)
  const hadYesterday = (meal: Meal) => shown?.copyable?.includes(meal.key) ?? true // (not known: offered)

  return (
    <section aria-label={m.label}>
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {notice && (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <Card className="gap-0 pb-0">
        <CardContent className="flex flex-col divide-y px-0">
          {shown?.meals.map((meal) => (
            <section key={meal.key} aria-label={meal.name} className="flex flex-col px-4 py-3 first:pt-0">
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <h2 className="font-heading text-base font-semibold">{meal.name}</h2>
                  {meal.entries.length > 0 && <span className="text-xs text-muted-foreground tabular-nums">{macroText(meal.totals)}</span>}
                </div>
                <span className="text-sm text-muted-foreground tabular-nums">{formatNumber(meal.totals.kcal, { digits: 0 })} kcal</span>
                <Button
                  ref={(button) => void (addButtons.current[meal.key] = button)}
                  size="icon-lg"
                  className="rounded-full"
                  aria-label={m.addTo(meal.name)}
                  onClick={() => setAdding(meal.key)}
                >
                  <Plus />
                </Button>
              </div>
              {meal.entries.length > 0 && (
                <ul className="mt-2 flex flex-col">
                  {meal.entries.map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-2 text-left outline-none hover:bg-muted focus-visible:bg-muted"
                        onClick={() => openEntry(entry)}
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="flex items-center gap-1 text-sm font-medium">
                            <span className="truncate">{entry.name}</span>
                            {entry.id < 0 && <CloudUpload className="size-3.5 shrink-0 text-muted-foreground" aria-label={m.waitingToSync} />}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">{entry.quick ? t.diary.quickAdd : amountText(entry)}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
                          <span className="text-sm text-foreground">{formatNumber(entry.nutrients.kcal ?? 0, { digits: 0 })} kcal</span>
                          {macroText(entry.nutrients) && <span>{macroText(entry.nutrients)}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {meal.entries.length === 0 && hadYesterday(meal) && (
                <Button
                  variant="link"
                  size="sm"
                  className="h-7 self-start px-0 text-muted-foreground"
                  disabled={copyingDay || copying(copyKey(meal))}
                  onClick={() => copyFromYesterday(meal)}
                >
                  <Copy /> {m.copyFromYesterday}
                </Button>
              )}
              {meal.entries.some((entry) => entry.foodId !== null) && (
                <Button variant="link" size="sm" className="h-7 self-start px-0 text-muted-foreground" onClick={() => openCombo(meal)}>
                  <Layers /> {m.saveAsCombo}
                </Button>
              )}
            </section>
          ))}
        </CardContent>
        {shown && (
          <CardFooter className="flex-wrap justify-between gap-2 border-t bg-muted/50 py-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch
                className="data-checked:bg-success" // a complete day is green, like every done state
                checked={shown.complete}
                onCheckedChange={(complete) => save(api.send(writes.dayComplete({ date: props.date }, complete)))}
                aria-label={m.dayComplete}
              />
              <span>
                {m.dayComplete}
                {props.date >= localToday() && <span className="block text-xs font-normal text-muted-foreground">{m.dayCompleteAutomatic}</span>}
              </span>
            </label>
            {dayEmpty && meals.some(hadYesterday) && (
              <Button variant="outline" size="sm" disabled={copyingDay || copyingMeal} onClick={() => copyFromYesterday()}>
                <Copy /> {m.copyDayFromYesterday}
              </Button>
            )}
          </CardFooter>
        )}
      </Card>

      <AddFoodSheet
        open={adding !== undefined && !!shown}
        onOpenChange={(open) => !open && setAdding(undefined)}
        date={props.date}
        meal={adding ?? 'breakfast'}
        meals={meals}
        onAdded={() => {
          diary.reload()
          props.onChange()
        }}
        toolbar={(actions) => <ScanFoodButton actions={actions} />}
      />
      <SaveComboSheet
        meal={savingCombo}
        onClose={closeCombo}
        onSave={async (name) => {
          try {
            await api.post('/api/combos', { name, from: { date: props.date, meal: savingCombo!.key } })
            setNotice(m.comboSaved(name))
            closeCombo()
          } catch (e) {
            return (e as Error).message
          }
        }}
      />
      <EditEntrySheet
        entry={editing}
        meals={meals}
        onClose={closeEntry}
        onSave={async (request) => {
          await save(request)
          closeEntry()
        }}
        focusAfterDelete={(meal) => addButtons.current[meal]?.focus({ preventScroll: true })}
      />
    </section>
  )
}

/** Protein, carbs and fat in short: "P 29.8 · C 40.1 · F 9.2 g" ("–" for one not known), nothing when none is known. */
export function macroText(nutrients: Pick<FoodNutrients, 'protein' | 'carbs' | 'fat'>) {
  const { protein, carbs, fat } = nutrients
  if (protein === null && carbs === null && fat === null) return ''
  const { common } = getT()
  const value = (grams: number | null) => (grams === null ? common.unknown : formatNumber(grams))
  const letters = common.macroLetters
  return `${letters.protein} ${value(protein)} · ${letters.carbs} ${value(carbs)} · ${letters.fat} ${value(fat)} g`
}
