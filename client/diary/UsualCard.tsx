import { useState } from 'react'
import { Repeat } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { amountText } from './AmountStep.tsx'
import type { UsualFood } from './diary-types.ts'
import { useT } from '../i18n/index.ts'
import { formatNumber } from '../common/units.ts'
import { useBusy } from '../common/use-busy.ts'

export const usualKcal = (item: UsualFood) => ((item.food.nutrients.kcal ?? 0) * item.amount.amount) / 100

/**
 * "Your usual breakfast": the meal's usual foods (server/diary/suggest.ts usualFoods) with their usual amounts, all
 * ticked; one button logs the ticked ones.
 */
export function UsualCard(props: { mealName: string; items: UsualFood[]; onLog: (items: UsualFood[]) => unknown }) {
  const t = useT().diary.usual
  const [busy, run] = useBusy()
  const [left, setLeft] = useState<Set<number>>(new Set())
  const chosen = props.items.filter((item) => !left.has(item.food.foodId))
  const kcal = chosen.reduce((sum, item) => sum + usualKcal(item), 0)

  function tick(foodId: number, on: boolean) {
    const next = new Set(left)
    if (on) next.delete(foodId)
    else next.add(foodId)
    setLeft(next)
  }

  return (
    <section aria-label={t.title(props.mealName)} className="flex flex-col gap-1.5">
      <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground uppercase">
        <Repeat className="size-3.5" aria-hidden /> {t.title(props.mealName)}
      </h3>
      <div className="flex flex-col overflow-hidden rounded-lg border bg-background">
        <ul className="flex flex-col">
          {props.items.map((item) => (
            <li key={item.food.foodId} className="border-b">
              <label className="flex min-h-11 items-center gap-3 px-3 py-2">
                <Checkbox
                  checked={!left.has(item.food.foodId)}
                  onCheckedChange={(on) => tick(item.food.foodId, on === true)}
                  aria-label={t.log(item.food.name)}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="line-clamp-2 text-sm font-medium">{item.food.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{amountText({ ...item.amount, unit: item.food.unit })}</span>
                </span>
                <span className="shrink-0 text-sm tabular-nums">{formatNumber(usualKcal(item), { digits: 0 })} kcal</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="p-2">
          <Button className="w-full" size="lg" disabled={busy || !chosen.length} onClick={() => run(() => props.onLog(chosen))}>
            {t.logFoods(chosen.length, formatNumber(kcal, { digits: 0 }))}
          </Button>
        </div>
      </div>
    </section>
  )
}
