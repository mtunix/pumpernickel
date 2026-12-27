import { useEffect, useRef, useState } from 'react'
import { Check, CheckCheck, ChevronDown, Droplets, Minus, Pencil, Pill, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { formatTime } from '../common/dates.ts'
import { focusAfter } from '../common/focus.ts'
import { usePageData } from '../common/page-data.ts'
import { writes } from '../offline/writes.ts'
import { getT, useT } from '../i18n/index.ts'
import { amountText, creatineText, numberText, parseNumber, scheduleText, tapped, unitText, untapped, type SupplementDay } from './supplement-types.ts'
import { inputNumber } from '../common/units.ts'
import { doseStatus, isAboveDose } from '../../shared/supplements.ts'

type Item = SupplementDay['items'][number]

/** A moment's local time as written: "12:40", "12:40 PM". */
const clockOf = (iso: string) => {
  const moment = new Date(iso)
  return formatTime(`${String(moment.getHours()).padStart(2, '0')}:${String(moment.getMinutes()).padStart(2, '0')}`)
}

/** Expected today by its schedule (answers from before schedules: yes). */
const isDue = (item: Item) => item.due !== false

/**
 * Today's supplements. A tap adds a step (the whole dose, or e.g. 1 of 2 capsules), the minus takes one back, the pencil
 * sets any amount; a day is complete once the dose is reached, partial below it. Complete ones shrink to chips under the
 * rest; a chip opens its row to take it back. With everything complete the card folds to one line (it opens again on a
 * tap). Creatine shows how full its stores are and the water that holds.
 * save is the Today screen's: it loads the numbers above again afterwards (the weight card shows the creatine water).
 */
export function SupplementsCard(props: { date: string; save: (request: Promise<unknown>) => Promise<boolean>; onManage: () => void }) {
  const t = useT()
  const day = usePageData<SupplementDay>(`/api/supplements/day/${props.date}`)
  const [editing, setEditing] = useState<number>()
  const [open, setOpen] = useState(false)
  const [opened, setOpened] = useState<number>() // the taken one shown as a full row
  const shown = day.data
  const card = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setEditing(undefined)
    setOpen(false)
    setOpened(undefined)
  }, [props.date])

  // Shown at once, sent through the queue (works offline) with the day's new total, so a resent tap can't count twice.
  // Two pages follow it: the day here (day.save: read again once the taps after this one are saved too, so it never
  // shows, nor counts on from, an older total) and Today's numbers, which also say why a change was refused.
  function setAmount(item: Item, amount: number | null) {
    const write = writes.supplementIntake({ id: item.id, date: props.date }, amount, item.name)
    day.show(write)
    const request = api.send(write)
    void day.save(request)
    void props.save(request)
  }

  /** Makes a change to a supplement's row, which may turn it into a chip or fold the card: the focus goes with it. */
  function withFocus(id: number, change: () => void) {
    const find = (selector: string) => card.current?.querySelector<HTMLElement>(selector)
    focusAfter(change, () => find(`[data-supplement="${id}"]`) ?? find('[data-slot=card-action] button'))
  }

  if (!shown) return null
  // Counted: those due today and those taken anyway.
  const counted = shown.items.filter((item) => isDue(item) || item.amount !== null)
  const complete = counted.filter((item) => doseStatus(item.amount, item.dose) === 'complete').length
  const partial = counted.filter((item) => doseStatus(item.amount, item.dose) === 'partial').length
  const allDone = counted.length > 0 && complete === counted.length
  const folded = allDone && !open
  const pending = shown.items.filter((item) => doseStatus(item.amount, item.dose) !== 'complete')
  // By time of day, those not complete under the time's name; none named while everything is at any time.
  const timed = shown.items.some((item) => (item.slot ?? 'any') !== 'any')
  const groups = (shown.slots ?? [])
    .map((slot) => ({ slot, items: pending.filter((item) => (item.slot ?? 'any') === slot.key) }))
    .filter((group) => group.items.length > 0)
  const taken = shown.items.filter((item) => doseStatus(item.amount, item.dose) === 'complete')
  const openedItem = taken.find((item) => item.id === opened)
  const creatineOf = (item: Item) => shown.creatine.find((state) => state.supplementId === item.id)
  const row = (item: Item, onFold?: () => void) => (
    <SupplementRow
      key={item.id}
      item={item}
      creatine={creatineOf(item)}
      editing={editing === item.id}
      onEdit={() => setEditing(editing === item.id ? undefined : item.id)}
      onAmount={(amount) =>
        withFocus(item.id, () => {
          setEditing(undefined)
          setOpened(undefined)
          setAmount(item, amount)
        })
      }
      onFold={onFold}
    />
  )
  return (
    <Card ref={card}>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.supplements.card.title}</h2>
        {counted.length > 0 && (
          <CardDescription>
            {allDone ? (
              <span className="inline-flex items-center gap-1 font-medium text-success">
                <Check className="size-4" aria-hidden /> {t.supplements.card.allTaken(counted.length)}
              </span>
            ) : (
              <>
                {t.supplements.card.progress(complete, counted.length)}
                {partial > 0 && ` · ${t.supplements.card.partial(partial)}`}
              </>
            )}
          </CardDescription>
        )}
        <CardAction className="flex gap-1">
          {allDone && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={open ? t.supplements.card.fold : t.supplements.card.show}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <ChevronDown className={cn('transition-transform', open && 'rotate-180')} />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label={t.supplements.card.manage} onClick={props.onManage}>
            <Settings2 />
          </Button>
        </CardAction>
      </CardHeader>
      {!folded && (
        <CardContent className="flex flex-col gap-2">
          {shown.items.length === 0 ? (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted-foreground">{t.supplements.card.empty}</p>
              <Button variant="outline" onClick={props.onManage}>
                <Pill /> {t.supplements.card.addSupplements}
              </Button>
            </div>
          ) : (
            <>
              {pending.length > 0 && !timed && <ul className="flex flex-col gap-2">{pending.map((item) => row(item))}</ul>}
              {timed &&
                groups.map(({ slot, items }) => (
                  <section key={slot.key} aria-label={slot.name} className="flex flex-col gap-2">
                    <div className="flex min-h-8 items-center justify-between gap-2">
                      <div className="flex items-baseline gap-2">
                        <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{slot.name}</h3>
                        {slot.loggedAt && items.some(isDue) && (
                          <span className="text-xs text-success">{t.supplements.card.logged(clockOf(slot.loggedAt))}</span>
                        )}
                      </div>
                      {items.filter(isDue).length > 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={t.supplements.card.takeAllAt(slot.name)}
                          onClick={() => withFocus(items[0].id, () => items.filter(isDue).forEach((item) => setAmount(item, item.dose)))}
                        >
                          <CheckCheck /> {t.supplements.card.takeAll}
                        </Button>
                      )}
                    </div>
                    <ul className="flex flex-col gap-2">{items.map((item) => row(item))}</ul>
                  </section>
                ))}
              {taken.length > 0 && (
                <section aria-label={t.supplements.card.taken} className="flex flex-col gap-2">
                  {openedItem && <ul>{row(openedItem, () => setOpened(undefined))}</ul>}
                  <ul className="flex flex-wrap gap-2">
                    {taken
                      .filter((item) => item !== openedItem)
                      .map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            data-supplement={item.id}
                            aria-label={`${item.name}: ${t.supplements.card.status.complete}`}
                            onClick={() => setOpened(item.id)}
                            className="flex min-h-11 items-center gap-1.5 rounded-full border border-success/40 bg-success/10 py-1 pr-3 pl-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            <Check className="size-4 text-success" strokeWidth={3} aria-hidden />
                            <span className="font-medium">{item.name}</span>
                            <span className="text-muted-foreground tabular-nums">{amountText(item.amount!, item.unit)}</span>
                          </button>
                        </li>
                      ))}
                  </ul>
                  {taken
                    .filter((item) => item !== openedItem && creatineOf(item))
                    .map((item) => (
                      <CreatineLine key={item.id} name={item.name} state={creatineOf(item)!} named />
                    ))}
                </section>
              )}
            </>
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

/** named: under the chips, where no row says whose stores these are. */
function CreatineLine(props: { name: string; state: SupplementDay['creatine'][number]; named?: boolean }) {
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
