import { useEffect, useState } from 'react'
import { CircleAlert, Copy, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { AddFoodSheet, QuickAddForm } from './AddFoodSheet.tsx'
import { api } from './api.ts'
import { AmountStep, amountText, formatNumber } from './AmountStep.tsx'
import { addDays } from './dates.ts'
import type { DiaryDay, DiaryEntry, FoodNutrients, Meal, MealKey, Portion } from './diary-types.ts'

/**
 * The date's meals on the Today screen: entries with amount, kcal and protein, "+" to add, tap to change,
 * "Copy from yesterday" for an empty meal, and the "Day complete" switch. onChange runs after every change
 * (the energy numbers above depend on it).
 */
export function DiaryMeals(props: { date: string; onChange: () => void }) {
  const [day, setDay] = useState<DiaryDay>()
  const [adding, setAdding] = useState<MealKey>()
  const [editing, setEditing] = useState<DiaryEntry>()
  const [error, setError] = useState('')
  const shown = day?.date === props.date ? day : undefined

  function load() {
    api.get<DiaryDay>(`/api/days/${props.date}/diary`).then(setDay)
  }

  useEffect(load, [props.date])

  /** Sends a change, then reloads the meals and the numbers above. */
  async function save(request: Promise<unknown>) {
    try {
      const result = await request
      setError('')
      return result
    } catch (e) {
      setError((e as Error).message)
    } finally {
      load()
      props.onChange()
    }
  }

  async function copyFromYesterday(meal?: Meal) {
    const yesterday = addDays(props.date, -1)
    const result = (await save(api.post(`/api/days/${props.date}/diary/copy`, { from: yesterday, meal: meal?.key }))) as { copied: number } | undefined
    if (result?.copied === 0) setError(meal ? `Nothing was logged in ${meal.name} yesterday.` : 'Nothing was logged yesterday.')
  }

  const meals: Meal[] = shown?.meals.map(({ key, name }) => ({ key, name })) ?? []
  const dayEmpty = shown?.meals.every((meal) => meal.entries.length === 0)

  return (
    <section aria-label="Meals">
      {error && (
        <Alert variant="destructive" className="mb-3">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card className="gap-0 pb-0">
        <CardContent className="flex flex-col divide-y px-0">
          {shown?.meals.map((meal) => (
            <section key={meal.key} aria-label={meal.name} className="flex flex-col px-4 py-3 first:pt-0">
              <div className="flex items-center gap-2">
                <h2 className="font-heading flex-1 text-base font-semibold">{meal.name}</h2>
                <span className="text-sm text-muted-foreground tabular-nums">{Math.round(meal.totals.kcal)} kcal</span>
                <Button size="icon-lg" className="rounded-full" aria-label={`Add to ${meal.name}`} onClick={() => setAdding(meal.key)}>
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
                        onClick={() => setEditing(entry)}
                      >
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-medium">{entry.name}</span>
                          <span className="truncate text-xs text-muted-foreground">{entry.quick ? 'Quick add' : amountText(entry)}</span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end text-xs text-muted-foreground tabular-nums">
                          <span className="text-sm text-foreground">{Math.round(entry.nutrients.kcal ?? 0)} kcal</span>
                          {entry.nutrients.protein !== null && <span>{formatNumber(entry.nutrients.protein)} g protein</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {meal.entries.length === 0 && (
                <Button variant="link" size="sm" className="h-7 self-start px-0 text-muted-foreground" onClick={() => copyFromYesterday(meal)}>
                  <Copy /> Copy from yesterday
                </Button>
              )}
            </section>
          ))}
        </CardContent>
        {shown && (
          <CardFooter className="flex-wrap justify-between gap-2 border-t bg-muted/50 py-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch
                checked={shown.complete}
                onCheckedChange={(complete) => save(api.put(`/api/days/${props.date}/status`, { complete }))}
                aria-label="Day complete"
              />
              Day complete
            </label>
            {dayEmpty && (
              <Button variant="outline" size="sm" onClick={() => copyFromYesterday()}>
                <Copy /> Copy whole day from yesterday
              </Button>
            )}
          </CardFooter>
        )}
      </Card>

      <AddFoodSheet
        open={adding !== undefined}
        onOpenChange={(open) => !open && setAdding(undefined)}
        date={props.date}
        meal={adding ?? 'breakfast'}
        meals={meals}
        onAdded={() => {
          load()
          props.onChange()
        }}
      />
      <EditEntrySheet
        entry={editing}
        meals={meals}
        onClose={() => setEditing(undefined)}
        onSave={async (request) => {
          await save(request)
          setEditing(undefined)
        }}
      />
    </section>
  )
}

/** The entry's values per 100 g/ml, from its own snapshot. */
function per100(entry: DiaryEntry): FoodNutrients {
  const factor = 100 / (entry.amount ?? 100)
  return Object.fromEntries(Object.entries(entry.nutrients).map(([key, value]) => [key, value === null ? null : value * factor])) as FoodNutrients
}

/** The food's portions, plus the one the entry was logged with if the food no longer has it. */
function entryPortions(entry: DiaryEntry): Portion[] {
  if (!entry.portionName || entry.portions.some((p) => p.name === entry.portionName)) return entry.portions
  return [...entry.portions, { name: entry.portionName, amount: entry.amount! / (entry.portionCount ?? 1) }]
}

/** Change an entry's amount, portion or meal (a quick add: its values), or delete it. */
function EditEntrySheet(props: { entry?: DiaryEntry; meals: Meal[]; onClose: () => void; onSave: (request: Promise<unknown>) => void }) {
  const { entry } = props
  const url = `/api/diary/${entry?.id}`
  const deleteButton = (
    <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => props.onSave(api.delete(url))}>
      <Trash2 /> Delete
    </Button>
  )
  return (
    <Sheet open={entry !== undefined} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[92svh] max-w-xl overflow-y-auto pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl"
        onOpenAutoFocus={(e) => e.preventDefault()} // no keyboard popping up over the form
      >
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>Change entry</SheetTitle>
          <SheetDescription className="sr-only">Change the amount or meal, or delete the entry.</SheetDescription>
        </div>
        {entry && (
          <div className="px-4 pb-4">
            {entry.quick ? (
              <QuickAddForm
                meals={props.meals}
                meal={entry.meal}
                initial={{ name: entry.name, ...entry.nutrients }}
                submitLabel="Save"
                onSubmit={(body) => props.onSave(api.put(url, { meal: body.meal, name: body.quick.name, nutrients: body.quick.nutrients }))}
              >
                {deleteButton}
              </QuickAddForm>
            ) : (
              <AmountStep
                food={{ name: entry.name, brand: entry.brand, unit: entry.unit ?? 'g', nutrients: per100(entry), portions: entryPortions(entry) }}
                meals={props.meals}
                initial={{ meal: entry.meal, amount: entry.amount!, portionName: entry.portionName, portionCount: entry.portionCount }}
                submitLabel="Save"
                onSubmit={(choice) =>
                  props.onSave(
                    api.put(url, {
                      meal: choice.meal,
                      ...(choice.portionName ? { portionName: choice.portionName, portionCount: choice.portionCount } : { amount: choice.amount }),
                    }),
                  )
                }
              >
                {deleteButton}
              </AmountStep>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
