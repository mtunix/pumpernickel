// Logging a period of a supplement, under its history on More → Supplements (History.tsx).
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { addDays } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { parseNumber, unitText, type Supplement } from './supplement-types.ts'
import { inputNumber } from '../common/units.ts'
import { useOpened } from '../common/opened.ts'
import { useBusy } from '../common/use-busy.ts'

/** "Log a period": every day from..to taken with an amount (for what you took before using the app), or cleared. */
export function PeriodForm(props: { item: Supplement; today: string; onSubmit: (from: string, to: string, amount: number | null) => Promise<boolean> }) {
  const t = useT()
  const [open, openForm, closeForm] = useOpened<true>()
  const [from, setFrom] = useState(addDays(props.today, -27))
  const [to, setTo] = useState(addDays(props.today, -1))
  const [amount, setAmount] = useState(inputNumber(props.item.dose, 3))
  const [busy, run] = useBusy()
  const amountValue = parseNumber(amount)
  const valid = from !== '' && to !== '' && from <= to

  if (!open)
    return (
      <Button variant="link" size="sm" className="h-7 self-start px-0" onClick={() => openForm(true)}>
        {t.supplements.period.open}
      </Button>
    )
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="text-sm font-medium">{t.supplements.period.title}</h3>
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t.supplements.period.from}
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t.supplements.period.to}
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t.supplements.period.perDay(unitText(props.item.unit))}
          <Input inputMode="decimal" className="w-24" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!(amountValue > 0)} />
        </label>
      </div>
      {props.item.waterKg !== null && <p className="text-xs text-muted-foreground">{t.supplements.period.loadingPhase}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={!valid || !(amountValue > 0) || busy} onClick={() => run(async () => (await props.onSubmit(from, to, amountValue)) && closeForm())}>
          {t.supplements.period.takenEveryDay}
        </Button>
        <Button variant="outline" disabled={!valid || busy} onClick={() => run(async () => (await props.onSubmit(from, to, null)) && closeForm())}>
          {t.supplements.period.clear}
        </Button>
        <Button variant="ghost" onClick={() => closeForm()}>
          {t.common.cancel}
        </Button>
      </div>
    </div>
  )
}
