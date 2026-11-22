import { useEffect, useState } from 'react'
import { Check, Droplets, Pencil, Pill, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { useDayData } from './day-data.ts'
import { amountText, creatineText, parseNumber, type SupplementDay } from './supplement-types.ts'

type Item = SupplementDay['items'][number]

/**
 * Today's supplements: one tap logs the usual dose for the shown date (again takes it back), the pencil another amount.
 * Creatine shows how full its stores are and the water that holds. save is the Today screen's: it loads the numbers
 * above again afterwards (the weight card shows the creatine water).
 */
export function SupplementsCard(props: {
  date: string
  save: (request: Promise<unknown>) => Promise<boolean>
  onManage: () => void
}) {
  const day = useDayData<SupplementDay>(`/api/supplements/day/${props.date}`)
  const [editing, setEditing] = useState<number>()
  const shown = day.data

  useEffect(() => setEditing(undefined), [props.date])

  // Shown at once, sent through the queue (works offline), then the day and (for creatine) the weight load again.
  async function setAmount(item: Item, amount: number | null) {
    day.update((d) => ({ ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, amount } : i)) }))
    const url = `/api/supplements/${item.id}/intake/${props.date}`
    await props.save(amount === null ? api.delete(url) : api.put(url, { amount }, { optimistic: { name: item.name } }))
    day.reload()
  }

  if (!shown) return null
  const taken = shown.items.filter((item) => item.amount !== null).length
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Supplements</h2>
        {shown.items.length > 0 && (
          <CardDescription>
            {taken} of {shown.items.length} taken
          </CardDescription>
        )}
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label="Manage supplements" onClick={props.onManage}>
            <Settings2 />
          </Button>
        </CardAction>
      </CardHeader>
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
            {shown.items.map((item) => {
              const creatine = shown.creatine.find((state) => state.supplementId === item.id)
              return (
                <li key={item.id} className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-pressed={item.amount !== null}
                      onClick={() => setAmount(item, item.amount === null ? item.dose : null)}
                      className={cn(
                        'flex min-h-11 flex-1 items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                        item.amount !== null && 'border-primary/40 bg-primary/10',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full border-2',
                          item.amount !== null ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40',
                        )}
                        aria-hidden
                      >
                        {item.amount !== null && <Check className="size-4" strokeWidth={3} />}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium">{item.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {amountText(item.amount ?? item.dose, item.unit)}
                          {item.amount !== null && item.amount !== item.dose && ` (usually ${amountText(item.dose, item.unit)})`}
                        </span>
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground"
                      aria-label={`Other amount of ${item.name}`}
                      onClick={() => setEditing(editing === item.id ? undefined : item.id)}
                    >
                      <Pencil />
                    </Button>
                  </div>
                  {editing === item.id && (
                    <AmountForm
                      item={item}
                      onSave={(amount) => {
                        setEditing(undefined)
                        setAmount(item, amount)
                      }}
                      onCancel={() => setEditing(undefined)}
                    />
                  )}
                  {creatine && (
                    <p aria-label={`${item.name} stores`} className="flex items-start gap-1.5 pl-1 text-xs text-muted-foreground">
                      <Droplets className="mt-px size-3.5 shrink-0" aria-hidden />
                      {creatineText(creatine)}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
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
