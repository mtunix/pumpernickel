import { useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { api } from '../common/api.ts'
import { useT } from '../i18n/index.ts'
import { writes } from '../offline/writes.ts'
import { AmountStep } from './AmountStep.tsx'
import type { AmountChoice, DiaryEntry, FoodNutrients, Meal, MealKey, Portion } from './diary-types.ts'
import { QuickAddForm } from './QuickAddForm.tsx'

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

/** The amount or portions to send for an entry: none when they are as it has them, so it keeps exactly its own. */
function changedAmount(entry: DiaryEntry, { amount, portionName, portionCount }: AmountChoice) {
  if (amount === entry.amount && portionName === entry.portionName && portionCount === entry.portionCount) return {}
  return portionName ? { portionName, portionCount } : { amount }
}

/** Change an entry's amount, portion or meal (a quick add: its values), or delete it. */
export function EditEntrySheet(props: {
  entry?: DiaryEntry
  meals: Meal[]
  onClose: () => void
  onSave: (request: Promise<unknown>) => Promise<void>
  focusAfterDelete: (meal: MealKey) => void // the entry the sheet was opened from is gone with it
}) {
  const { entry } = props
  const t = useT()
  const deletedFrom = useRef<MealKey>(undefined)

  function remove(entry: DiaryEntry) {
    deletedFrom.current = entry.meal
    void props.onSave(api.send(writes.deleteEntry({ id: entry.id })))
  }

  function onCloseAutoFocus(event: Event) {
    if (!deletedFrom.current) return
    event.preventDefault()
    props.focusAfterDelete(deletedFrom.current)
    deletedFrom.current = undefined
  }

  const deleteButton = entry && (
    <Button type="button" variant="destructive" size="lg" className="h-11" onClick={() => remove(entry)}>
      <Trash2 /> {t.common.delete}
    </Button>
  )
  return (
    <Sheet open={entry !== undefined} onOpenChange={(open) => !open && props.onClose()}>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[92%] max-w-xl overflow-y-auto pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl"
        onOpenAutoFocus={focusSheet} // no keyboard popping up over the form
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>{t.diary.editEntry.title}</SheetTitle>
          <SheetDescription className="sr-only">{t.diary.editEntry.description}</SheetDescription>
        </div>
        {entry && (
          <div className="px-4 pb-4">
            {entry.quick ? (
              <QuickAddForm
                meals={props.meals}
                meal={entry.meal}
                initial={{ name: entry.name, ...entry.nutrients }}
                submitLabel={t.common.save}
                onSubmit={(body) =>
                  props.onSave(api.send(writes.changeEntry({ id: entry.id }, { meal: body.meal, name: body.quick.name, nutrients: body.quick.nutrients })))
                }
              >
                {deleteButton}
              </QuickAddForm>
            ) : (
              <AmountStep
                food={{ name: entry.name, brand: entry.brand, unit: entry.unit ?? 'g', nutrients: per100(entry), portions: entryPortions(entry) }}
                meals={props.meals}
                initial={{ meal: entry.meal, amount: entry.amount!, portionName: entry.portionName, portionCount: entry.portionCount }}
                logged
                submitLabel={t.common.save}
                onSubmit={(choice) => props.onSave(api.send(writes.changeEntry({ id: entry.id }, { meal: choice.meal, ...changedAmount(entry, choice) })))}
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
