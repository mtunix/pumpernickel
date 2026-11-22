import { useEffect, useState } from 'react'
import { Check, ChevronDown, Droplets, Minus, Pencil, Pill, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { useDayData } from './day-data.ts'
import { amountText, creatineText, numberText, parseNumber, statusOf, tapped, untapped, type SupplementDay } from './supplement-types.ts'

type Item = SupplementDay['items'][number]

/**
 * Today's supplements. A tap adds a step (the whole dose, or e.g. 1 of 2 capsules), the minus takes one back, the pencil
 * sets any amount; a day is complete once the dose is reached, partial below it. With everything complete the card
 * folds to one line (it opens again on a tap). Creatine shows how full its stores are and the water that holds.
 * save is the Today screen's: it loads the numbers above again afterwards (the weight card shows the creatine water).
 */
export function SupplementsCard(props: {
  date: string
  save: (request: Promise<unknown>) => Promise<boolean>
  onManage: () => void
}) {
  const day = useDayData<SupplementDay>(`/api/supplements/day/${props.date}`)
  const [editing, setEditing] = useState<number>()
  const [open, setOpen] = useState(false)
  const shown = day.data

  useEffect(() => {
    setEditing(undefined)
    setOpen(false)
  }, [props.date])

  // Shown at once, sent through the queue (works offline) with the day's new total, so a resent tap can't count twice.
  async function setAmount(item: Item, amount: number | null) {
    day.update((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, amount } : i)) }))
    const url = `/api/supplements/${item.id}/intake/${props.date}`
    await props.save(amount === null ? api.delete(url) : api.put(url, { amount }, { optimistic: { name: item.name } }))
    day.reload()
  }

  if (!shown) return null
  const complete = shown.items.filter((item) => statusOf(item.amount, item.dose) === 'complete').length
  const partial = shown.items.filter((item) => statusOf(item.amount, item.dose) === 'partial').length
  const allDone = shown.items.length > 0 && complete === shown.items.length
  const folded = allDone && !open
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Supplements</h2>
        {shown.items.length > 0 && (
          <CardDescription>
            {allDone ? (
              <span className="inline-flex items-center gap-1 font-medium text-primary">
                <Check className="size-4" aria-hidden /> All {shown.items.length} taken
              </span>
            ) : (
              <>
                {complete} of {shown.items.length} complete{partial > 0 && ` · ${partial} partial`}
              </>
            )}
          </CardDescription>
        )}
        <CardAction className="flex gap-1">
          {allDone && (
            <Button variant="ghost" size="icon-sm" aria-label={open ? 'Fold supplements' : 'Show supplements'} aria-expanded={open} onClick={() => setOpen(!open)}>
              <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label="Manage supplements" onClick={props.onManage}>
            <Settings2 />
          </Button>
        </CardAction>
      </CardHeader>
      {!folded && (
        <CardContent className="flex flex-col gap-2">
          {shown.items.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">
                Tick off what you take each day. Creatine also corrects your weight trend for the water it holds.
              </p>
              <Button variant="outline" onClick={props.onManage}>
                <Pill /> Add supplements
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {shown.items.map((item) => (
                <SupplementRow
                  key={item.id}
                  item={item}
                  creatine={shown.creatine.find((state) => state.supplementId === item.id)}
                  editing={editing === item.id}
                  onEdit={() => setEditing(editing === item.id ? undefined : item.id)}
                  onAmount={(amount) => {
                    setEditing(undefined)
                    setAmount(item, amount)
                  }}
                />
              ))}
            </ul>
          )}
        </CardContent>
      )}
    </Card>
  )
}

function SupplementRow(props: {
  item: Item
  creatine: SupplementDay['creatine'][number] | undefined
  editing: boolean
  onEdit: () => void
  onAmount: (amount: number | null) => void
}) {
  const { item } = props
  const status = statusOf(item.amount, item.dose)
  const stepped = item.step != null && item.step < item.dose
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${item.name}: ${status === 'complete' ? 'taken' : status === 'partial' ? 'partly taken' : 'not taken'}`}
          aria-pressed={status === 'complete' ? true : status === 'partial' ? 'mixed' : false}
          onClick={() => status !== 'complete' && props.onAmount(tapped(item.amount, item))}
          className={cn(
            'flex min-h-11 flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            status === 'complete' && 'border-primary/40 bg-primary/10',
            status === 'partial' && 'border-primary/30 bg-primary/5',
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
            aria-label={stepped ? `Take back one step of ${item.name}` : `Take back ${item.name}`}
            onClick={() => props.onAmount(untapped(item.amount!, item))}
          >
            <Minus />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Other amount of ${item.name}`} onClick={props.onEdit}>
          <Pencil />
        </Button>
      </div>
      {props.editing && <AmountForm item={item} onSave={props.onAmount} onCancel={props.onEdit} />}
      {props.creatine && (
        <p aria-label={`${item.name} stores`} className="flex items-start gap-1.5 pl-1 text-xs text-muted-foreground">
          <Droplets className="mt-px size-3.5 shrink-0" aria-hidden />
          {creatineText(props.creatine)}
        </p>
      )}
    </li>
  )
}

/** "5 g", "1 of 2 capsules · tap for the next", "2,000 IU (usually 1,000 IU)". */
function amountLine(item: Item, stepped: boolean) {
  const status = statusOf(item.amount, item.dose)
  if (status === 'partial') return `${numberText(item.amount!)} of ${amountText(item.dose, item.unit)} · tap for the next`
  if (status === 'complete' && item.amount! > item.dose + 1e-9) return `${amountText(item.amount!, item.unit)} (usually ${amountText(item.dose, item.unit)})`
  if (status === 'none' && stepped) return `${amountText(item.dose, item.unit)}, ${amountText(item.step!, item.unit)} per tap`
  return amountText(item.dose, item.unit)
}

/** A ring that fills with the share of the dose taken; a tick once complete. */
function Ring({ fraction, complete }: { fraction: number; complete: boolean }) {
  if (complete)
    return (
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground" aria-hidden>
        <Check className="size-4" strokeWidth={3} />
      </span>
    )
  const r = 10
  const length = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0 -rotate-90" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth={2.5} className="stroke-muted-foreground/30" />
      {fraction > 0 && (
        <circle cx="12" cy="12" r={r} fill="none" strokeWidth={2.5} className="stroke-primary" strokeDasharray={`${fraction * length} ${length}`} strokeLinecap="round" />
      )}
    </svg>
  )
}

function AmountForm(props: { item: Item; onSave: (amount: number | null) => void; onCancel: () => void }) {
  const { item } = props
  const [value, setValue] = useState(String(item.amount ?? item.dose))
  const amount = parseNumber(value)
  const valid = amount > 0

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (valid) props.onSave(amount)
  }

  return (
    <form className="flex items-center gap-2 pl-1" onSubmit={submit}>
      <Input
        aria-label={`Amount of ${item.name} (${item.unit})`}
        inputMode="decimal"
        className="w-24"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        aria-invalid={value !== '' && !valid}
        autoFocus
      />
      <span className="text-sm text-muted-foreground">{item.unit}</span>
      <Button type="submit" variant="outline" disabled={!valid}>
        Save
      </Button>
      {item.amount !== null ? (
        <Button type="button" variant="ghost" onClick={() => props.onSave(null)}>
          Not taken
        </Button>
      ) : (
        <Button type="button" variant="ghost" onClick={props.onCancel}>
          Cancel
        </Button>
      )}
    </form>
  )
}
