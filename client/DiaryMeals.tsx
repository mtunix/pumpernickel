import { useEffect, useRef, useState } from 'react'
import { CircleAlert, CloudUpload, Copy, Layers, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { AddFoodSheet, QuickAddForm } from './AddFoodSheet.tsx'
import { api } from './api.ts'
import { AmountStep, amountText, formatNumber } from './AmountStep.tsx'
import { ScanFoodButton } from './BarcodeScanner.tsx'
import { addDays } from './dates.ts'
import type { DiaryDay, DiaryEntry, FoodNutrients, Meal, MealKey, Portion } from './diary-types.ts'
import { useOnSynced } from './offline/status.ts'

/**
 * The date's meals on the Today screen: entries with amount, kcal and protein, "+" to add, tap to change,
 * "Copy from yesterday" for an empty meal, "Save as combo" for a meal with foods, and the "Day complete" switch. onChange runs after every change
 * (the energy numbers above depend on it).
 */
export function DiaryMeals(props: { date: string; onChange: () => void }) {
  const [day, setDay] = useState<DiaryDay>()
  const [adding, setAdding] = useState<MealKey>()
  const [editing, setEditing] = useState<DiaryEntry>()
  const [savingCombo, setSavingCombo] = useState<Meal>()
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const shown = day?.date === props.date ? day : undefined
  const current = useRef(props.date)
  current.current = props.date

  function load() {
    // A slower answer for a day already left must not replace the one shown.
    api.get<DiaryDay>(`/api/days/${props.date}/diary`).then((next) => next.date === current.current && setDay(next))
  }

  useEffect(load, [props.date])
  useOnSynced(load) // changes made offline reached the server

  /** Sends a change, then reloads the meals and the numbers above. */
  async function save(request: Promise<unknown>) {
    setNotice('')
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
                          <span className="flex items-center gap-1 truncate text-sm font-medium">
                            {entry.name}
                            {entry.id < 0 && <CloudUpload className="size-3.5 shrink-0 text-muted-foreground" aria-label="Waiting to sync" />}
                          </span>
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
              {meal.entries.some((entry) => entry.foodId !== null) && (
                <Button variant="link" size="sm" className="h-7 self-start px-0 text-muted-foreground" onClick={() => setSavingCombo(meal)}>
                  <Layers /> Save as combo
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
        toolbar={(actions) => <ScanFoodButton actions={actions} />}
      />
      <SaveComboSheet
        meal={savingCombo}
        onClose={() => setSavingCombo(undefined)}
        onSave={async (name) => {
          try {
            await api.post('/api/combos', { name, from: { date: props.date, meal: savingCombo!.key } })
            setError('')
            setNotice(`Saved as combo "${name}". It shows up in the add sheet.`)
            setSavingCombo(undefined)
          } catch (e) {
            return (e as Error).message
          }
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
function EditEntrySheet(props: { entry?: DiaryEntry; meals: Meal[]; onClose: () => void; onSave: (request: Promise<unknown>) => Promise<void> }) {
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
        onOpenAutoFocus={focusSheet} // no keyboard popping up over the form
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

/** "Save as combo": a name for the foods of a meal (quick adds are left out). onSave answers an error message or nothing. */
function SaveComboSheet(props: { meal?: Meal; onClose: () => void; onSave: (name: string) => Promise<string | undefined> }) {
  const [name, setName] = useState('')
  const [problem, setProblem] = useState('')

  useEffect(() => {
    if (props.meal) (setName(props.meal.name), setProblem(''))
  }, [props.meal])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setProblem((await props.onSave(name.trim())) ?? '')
  }

  return (
    <Sheet open={props.meal !== undefined} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent side="bottom" className="mx-auto max-w-xl pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl">
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>Save as combo</SheetTitle>
          <SheetDescription>The foods of {props.meal?.name} with their amounts, to log them again with one tap. Quick adds are left out.</SheetDescription>
        </div>
        <form className="flex flex-col gap-3 px-4 pb-4" onSubmit={submit} aria-label="Save as combo">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          <Button type="submit" size="lg" className="h-11 text-base">
            Save combo
          </Button>
        </form>
      </SheetContent>
    </Sheet>
  )
}
