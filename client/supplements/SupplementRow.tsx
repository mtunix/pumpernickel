// A supplement on Today's card (SupplementsCard.tsx): its ring, what was taken of the dose, one step more or less, any
// amount, and creatine's stores.
import { useState } from 'react'
import { Check, Droplets, Minus, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { inputNumber } from '../common/units.ts'
import { getT, useT } from '../i18n/index.ts'
import { doseStatus, isAboveDose } from '../../shared/supplements.ts'
import { amountText, creatineText, numberText, parseNumber, scheduleText, tapped, unitText, untapped, type SupplementDay } from './supplement-types.ts'

export type Item = SupplementDay['items'][number]

/** Expected today by its schedule (answers from before schedules: yes). */
export const isDue = (item: Item) => item.due !== false

export function SupplementRow(props: {
  item: Item
  creatine: SupplementDay['creatine'][number] | undefined
  editing: boolean
  onEdit: () => void
  onAmount: (amount: number | null) => void
  onFold?: () => void // a taken one opened from its chip: a tap on it folds it back
}) {
  const { item } = props
  const t = useT()
  const status = doseStatus(item.amount, item.dose)
  const stepped = item.step != null && item.step < item.dose
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-supplement={item.id}
          aria-label={`${item.name}: ${t.supplements.card.status[status]}`}
          aria-pressed={status === 'complete' ? true : status === 'partial' ? 'mixed' : false}
          aria-expanded={props.onFold ? true : undefined}
          onClick={() => (status !== 'complete' ? props.onAmount(tapped(item.amount, item)) : props.onFold?.())}
          className={cn(
            'flex min-h-11 flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            status === 'complete' && 'border-success/40 bg-success/10',
            status === 'partial' && 'border-success/30 bg-success/5',
            status === 'none' && !isDue(item) && 'border-dashed text-muted-foreground',
          )}
        >
          <Ring fraction={item.amount ? Math.min(1, item.amount / item.dose) : 0} complete={status === 'complete'} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate font-medium">{item.name}</span>
            <span className="text-xs text-muted-foreground tabular-nums">{amountLine(item, stepped)}</span>
          </span>
        </button>
        {item.amount !== null && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={stepped ? t.supplements.card.takeBackStep(item.name) : t.supplements.card.takeBack(item.name)}
            onClick={() => props.onAmount(untapped(item.amount!, item))}
          >
            <Minus />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={t.supplements.card.otherAmount(item.name)} onClick={props.onEdit}>
          <Pencil />
        </Button>
      </div>
      {props.editing && <AmountForm item={item} onSave={props.onAmount} onCancel={props.onEdit} />}
      {props.creatine && <CreatineLine name={item.name} state={props.creatine} />}
    </li>
  )
}

/** How full creatine's stores are. named: under the chips, where no row says whose they are. */
export function CreatineLine(props: { name: string; state: SupplementDay['creatine'][number]; named?: boolean }) {
  const t = useT()
  return (
    <p aria-label={t.supplements.card.stores(props.name)} className="flex items-start gap-1.5 pl-1 text-xs text-muted-foreground">
      <Droplets className="mt-px size-3.5 shrink-0" aria-hidden />
      {props.named && `${props.name}: `}
      {creatineText(props.state)}
    </p>
  )
}

/** "5 g", "1 of 2 capsules · tap for the next", "2,000 IU (usually 1,000 IU)"; how often after it: "300 mg · as needed". */
function amountLine(item: Item, stepped: boolean) {
  const often = scheduleText(item)
  return often ? `${doseLine(item, stepped)} · ${often}` : doseLine(item, stepped)
}

function doseLine(item: Item, stepped: boolean) {
  const t = getT().supplements.card
  const status = doseStatus(item.amount, item.dose)
  if (status === 'partial') return t.partly(numberText(item.amount!), amountText(item.dose, item.unit))
  if (status === 'complete' && isAboveDose(item.amount!, item.dose)) return t.more(amountText(item.amount!, item.unit), amountText(item.dose, item.unit))
  if (status === 'none' && stepped) return t.stepped(amountText(item.dose, item.unit), amountText(item.step!, item.unit))
  return amountText(item.dose, item.unit)
}

/** A ring that fills with the share of the dose taken; a tick once complete. */
function Ring({ fraction, complete }: { fraction: number; complete: boolean }) {
  if (complete)
    return (
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-success text-success-foreground" aria-hidden>
        <Check className="size-4" strokeWidth={3} />
      </span>
    )
  const r = 10
  const length = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0 -rotate-90" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth={2.5} className="stroke-muted-foreground/30" />
      {fraction > 0 && (
        <circle
          cx="12"
          cy="12"
          r={r}
          fill="none"
          strokeWidth={2.5}
          className="stroke-success"
          strokeDasharray={`${fraction * length} ${length}`}
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

function AmountForm(props: { item: Item; onSave: (amount: number | null) => void; onCancel: () => void }) {
  const { item } = props
  const t = useT()
  const [value, setValue] = useState(inputNumber(item.amount ?? item.dose, 3))
  const amount = parseNumber(value)
  const valid = amount > 0

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (valid) props.onSave(amount)
  }

  return (
    <form className="flex items-center gap-2 pl-1" onSubmit={submit}>
      <Input
        aria-label={t.supplements.card.amountOf(item.name, unitText(item.unit))}
        inputMode="decimal"
        className="w-24"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-invalid={value !== '' && !valid}
        autoFocus
      />
      <span className="text-sm text-muted-foreground">{unitText(item.unit)}</span>
      <Button type="submit" variant="outline" disabled={!valid}>
        {t.common.save}
      </Button>
      {item.amount !== null ? (
        <Button type="button" variant="ghost" onClick={() => props.onSave(null)}>
          {t.supplements.card.notTaken}
        </Button>
      ) : (
        <Button type="button" variant="ghost" onClick={props.onCancel}>
          {t.common.cancel}
        </Button>
      )}
    </form>
  )
}
