import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { MealPicker, NutrientPreview } from './AmountStep.tsx'
import { isAmount } from '../../shared/diary/rules.ts'
import type { Combo, Meal, MealKey } from './diary-types.ts'
import { useT } from '../i18n/index.ts'
import { useBusy } from '../common/use-busy.ts'
import { amountOf, draftOf, draftTotals, itemBody, ItemRow, type ItemDraft } from './ItemRows.tsx'

/** The body of POST /api/days/:date/diary/combo. */
export type ComboLog = { comboId: number; meal: MealKey; items: { foodId: number; amount: number; portionName?: string; portionCount?: number }[] }

/** Logging a combo: its foods, each with an amount to change and a tick to leave it out, the meal and the total. */
export function ComboStep(props: { combo: Combo; meals: Meal[]; meal: MealKey; onSubmit: (body: ComboLog) => unknown }) {
  const t = useT().diary
  const [busy, run] = useBusy()
  const [drafts, setDrafts] = useState(() => props.combo.items.map((item) => draftOf(item)))
  const [left, setLeft] = useState<Set<number>>(new Set()) // keys left out
  const [meal, setMeal] = useState(props.meal)
  const chosen = drafts.filter((draft) => !left.has(draft.key))
  const valid = chosen.length > 0 && chosen.every((draft) => isAmount(amountOf(draft)))

  const change = (changed: ItemDraft) => setDrafts(drafts.map((draft) => (draft.key === changed.key ? changed : draft)))
  function tick(key: number, on: boolean) {
    const next = new Set(left)
    if (on) next.delete(key)
    else next.add(key)
    setLeft(next)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    const body = { comboId: props.combo.id, meal, items: chosen.map(itemBody) as ComboLog['items'] } // combo items are always your foods
    void run(() => props.onSubmit(body))
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={t.combo.label}>
      <p className="font-medium">{props.combo.name}</p>
      <ul aria-label={t.combo.foods} className="flex flex-col divide-y rounded-lg border px-3">
        {drafts.map((draft) => (
          <ItemRow
            key={draft.key}
            draft={draft}
            onChange={change}
            dimmed={left.has(draft.key)}
            leading={
              <Checkbox checked={!left.has(draft.key)} onCheckedChange={(on) => tick(draft.key, on === true)} aria-label={t.usual.log(draft.food.name)} />
            }
          />
        ))}
      </ul>
      <MealPicker meals={props.meals} value={meal} onChange={setMeal} />
      <NutrientPreview nutrients={draftTotals(chosen)} label={t.combo.theseFoods} />
      <Button type="submit" size="lg" className="h-11 text-base" disabled={!valid || busy}>
        {t.combo.add(chosen.length)}
      </Button>
    </form>
  )
}
