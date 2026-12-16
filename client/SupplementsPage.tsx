import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ChevronDown, CircleAlert, Droplets, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { ArchivedToggle } from './ArchivedToggle.tsx'
import { addDays, formatShortDay, localToday } from './dates.ts'
import { LineChart } from './LineChart.tsx'
import {
  amountText,
  isCreatineName,
  parseNumber,
  statusOf,
  supplementUnits,
  type Supplement,
  type SupplementIntake,
  type SupplementListItem,
} from './supplement-types.ts'
import { formatWeight, shownToKg, useUnits, weightUnit } from './units.ts'
import { useBusy } from './use-busy.ts'

const presets: { name: string; dose: number; unit: string }[] = [
  { name: 'Creatine', dose: 5, unit: 'g' },
  { name: 'Vitamin D3', dose: 1000, unit: 'IU' },
  { name: 'Omega-3', dose: 1, unit: 'capsule' },
  { name: 'Magnesium', dose: 300, unit: 'mg' },
  { name: 'Zinc', dose: 10, unit: 'mg' },
]

/** More → Supplements: what you take, the usual dose, creatine's water, the days taken and filling in past periods. */
export function SupplementsPage() {
  const today = localToday()
  const [archived, setArchived] = useState(false)
  const [list, setList] = useState<SupplementListItem[]>()
  const [open, setOpen] = useState<number>()
  const [error, setError] = useState('')

  function load() {
    api.get<SupplementListItem[]>(`/api/supplements?date=${today}${archived ? '&archived=1' : ''}`).then(setList, () => {})
  }
  useEffect(load, [archived, today])

  /** Sends a change; a refused one says why at the top. Resolves to whether it went through. */
  async function run(request: Promise<unknown>) {
    try {
      await request
      setError('')
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally {
      load()
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <Alert variant="destructive" className="sticky top-16 z-10">
          <CircleAlert />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <ArchivedToggle value={archived} onChange={setArchived} />
      {list && list.length === 0 && (
        <p className="text-muted-foreground">{archived ? 'No archived supplements.' : 'No supplements yet. Add the ones you take below.'}</p>
      )}
      {list?.map((item) => (
        <SupplementCard
          key={item.id}
          item={item}
          today={today}
          open={open === item.id}
          onToggle={() => setOpen(open === item.id ? undefined : item.id)}
          run={run}
        />
      ))}
      {!archived && <AddSupplement run={run} />}
      <CreatineNote />
    </div>
  )
}

type Run = (request: Promise<unknown>) => Promise<boolean>

function SupplementCard(props: { item: SupplementListItem; today: string; open: boolean; onToggle: () => void; run: Run }) {
  const { item } = props
  return (
    <Card className="gap-0 py-0">
      <button
        type="button"
        aria-expanded={props.open}
        onClick={props.onToggle}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left outline-none focus-visible:bg-muted"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2 font-medium">
            {item.name}
            {item.waterKg !== null && (
              <Badge variant="secondary">
                <Droplets /> holds water
              </Badge>
            )}
          </span>
          <span className="text-sm text-muted-foreground">
            {amountText(item.dose, item.unit)}
            {item.remindAt && ` · reminder ${item.remindAt}`} ·{' '}
            {item.full28 === undefined || item.full28 === item.days28
              ? `taken on ${item.days28} of the last 28 days`
              : `full on ${item.full28}, partly on ${item.days28 - item.full28} of the last 28 days`}
            {item.lastTaken && item.lastTaken !== props.today && `, last ${formatShortDay(item.lastTaken)}`}
          </span>
        </span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', props.open && 'rotate-180')} aria-hidden />
      </button>
      {props.open && (
        <CardContent className="flex flex-col gap-5 border-t py-4">
          <SupplementForm
            initial={item}
            submitLabel="Save"
            onSubmit={(fields) => props.run(api.put(`/api/supplements/${item.id}`, fields))}
          />
          <History item={item} today={props.today} run={props.run} />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {item.archived ? (
              <>
                <Button variant="outline" onClick={() => props.run(api.put(`/api/supplements/${item.id}`, { archived: false }))}>
                  <ArchiveRestore /> Restore
                </Button>
                <Button variant="ghost" className="text-destructive" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                  <Trash2 /> Delete for good{item.logged > 0 && ` (with ${item.logged} days)`}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                {item.logged > 0 ? (
                  <>
                    <Archive /> Archive
                  </>
                ) : (
                  <>
                    <Trash2 /> Delete
                  </>
                )}
              </Button>
            )}
          </div>
          {!item.archived && item.logged > 0 && (
            <p className="-mt-3 text-xs text-muted-foreground">
              Archived supplements leave Today; their days stay{item.waterKg !== null && ' (and still count for the creatine water)'}.
            </p>
          )}
        </CardContent>
      )}
    </Card>
  )
}

type Fields = { name: string; dose: number; unit: string; waterKg: number | null; step: number | null; remindAt: string | null }

/** Name, usual dose, unit and (creatine) the water held with full stores. */
function SupplementForm(props: {
  initial?: Partial<Fields>
  isNew?: boolean // a new one named creatine holds water unless switched off
  submitLabel: string
  onSubmit: (fields: Fields) => Promise<boolean>
  onDone?: () => void
}) {
  const initial = props.initial ?? {}
  const [name, setName] = useState(initial.name ?? '')
  const [dose, setDose] = useState(initial.dose === undefined ? '' : String(initial.dose))
  const [unit, setUnit] = useState(initial.unit ?? 'g')
  const units = useUnits()
  const [holdsWater, setHoldsWater] = useState(initial.waterKg != null)
  // in the unit shown; left as shown, the stored kg are kept (1 kg shows as 2.2 lb, which is 0.998 kg)
  const waterShown = formatWeight(initial.waterKg ?? 1, units, { digits: 2, unit: false })
  const [water, setWater] = useState(waterShown)
  const [step, setStep] = useState(initial.step == null ? '' : String(initial.step))
  const [remindAt, setRemindAt] = useState(initial.remindAt ?? '')
  const remindersOn = useRemindersOn()
  const [busy, run] = useBusy()
  const doseValue = parseNumber(dose)
  const waterValue = water === waterShown ? (initial.waterKg ?? 1) : shownToKg(parseNumber(water), units) // kg
  const stepValue = step.trim() ? parseNumber(step) : null
  const stepValid = stepValue === null || (stepValue > 0 && (!(doseValue > 0) || stepValue <= doseValue))
  const valid = name.trim() !== '' && doseValue > 0 && stepValid && (!holdsWater || (waterValue >= 0 && waterValue <= 3))

  // A new supplement named creatine holds water unless switched off.
  function changeName(next: string) {
    if (props.isNew && isCreatineName(next) !== isCreatineName(name)) {
      setHoldsWater(isCreatineName(next))
      if (isCreatineName(next)) setUnit('g')
    }
    setName(next)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (!valid) return
    run(async () => {
      const ok = await props.onSubmit({
        name: name.trim(),
        dose: doseValue,
        unit,
        waterKg: holdsWater ? waterValue : null,
        step: stepValue,
        remindAt: remindAt || null,
      })
      if (ok) props.onDone?.()
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">Name</span>
        <Input value={name} onChange={(e) => changeName(e.target.value)} maxLength={60} required />
      </label>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Usual dose</span>
          <Input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} aria-invalid={dose !== '' && !(doseValue > 0)} required />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Unit</span>
          <NativeSelect value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full">
            {supplementUnits.map((u) => (
              <NativeSelectOption key={u} value={u} disabled={holdsWater && u !== 'g'}>
                {u}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Per tap</span>
          <Input
            inputMode="decimal"
            value={step}
            placeholder="Whole dose"
            onChange={(e) => setStep(e.target.value)}
            aria-invalid={!stepValid}
          />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">Remind at</span>
          <Input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
        </label>
      </div>
      <p className="-mt-1.5 text-xs text-muted-foreground">
        Per tap: take a dose in steps (2 capsules, 1 per tap); the day is complete at the dose, partial below. Remind at:
        a push when the dose isn't complete by then (empty: none)
        {remindAt && remindersOn === false && '. Reminders are off: switch them on under Profile & targets → Reminders'}.
      </p>
      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">Holds water (creatine)</span>
            <span className="text-xs text-muted-foreground">Takes the water out of the weight trend, adaptive TDEE and goal forecast.</span>
          </span>
          <Switch
            checked={holdsWater}
            onCheckedChange={(on) => {
              setHoldsWater(on)
              if (on) setUnit('g')
            }}
          />
        </label>
        {holdsWater && (
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Water with full stores ({weightUnit(units)})</span>
            <Input
              inputMode="decimal"
              className="w-24"
              value={water}
              onChange={(e) => setWater(e.target.value)}
              aria-invalid={!(waterValue >= 0 && waterValue <= 3)}
            />
            <span className="text-xs text-muted-foreground">
              Typically about {formatWeight(1, units)} ({formatWeight(0.5, units, { unit: false })}–{formatWeight(2, units)}). If your
              scale jumped when you started, use that jump. Counted in g.
            </span>
          </label>
        )}
      </div>
      <Button type="submit" className="self-start" disabled={!valid || busy}>
        {props.submitLabel}
      </Button>
    </form>
  )
}

function AddSupplement({ run }: { run: Run }) {
  const [preset, setPreset] = useState<(typeof presets)[number] & { key: number }>()
  const [open, setOpen] = useState(false)

  if (!open)
    return (
      <Button variant="outline" className="self-start" onClick={() => setOpen(true)}>
        <Plus /> Add supplement
      </Button>
    )
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Add supplement</h2>
        <CardDescription>Pick one to start from, or type your own. Protein powder belongs in the diary (it has kcal).</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button key={p.name} type="button" variant="secondary" size="sm" onClick={() => setPreset({ ...p, key: Date.now() })}>
              {p.name}
            </Button>
          ))}
        </div>
        <SupplementForm
          key={preset?.key ?? 0}
          initial={preset && { ...preset, waterKg: isCreatineName(preset.name) ? 1 : null }}
          isNew
          submitLabel="Add"
          onSubmit={(fields) => run(api.post('/api/supplements', fields))}
          onDone={() => {
            setOpen(false)
            setPreset(undefined)
          }}
        />
      </CardContent>
    </Card>
  )
}

/** The last 8 weeks as dots (Mon–Sun rows), the creatine stores over 90 days, and filling in or clearing a period. */
function History(props: { item: Supplement; today: string; run: Run }) {
  const { item, today } = props
  const [intake, setIntake] = useState<SupplementIntake>()
  const [water, setWater] = useState<SupplementIntake['water']>(null)
  const units = useUnits()

  function load() {
    api.get<SupplementIntake>(`/api/supplements/${item.id}/intake?to=${today}`).then(setIntake, () => {})
    if (item.waterKg !== null)
      api.get<SupplementIntake>(`/api/supplements/${item.id}/intake?from=${addDays(today, -89)}&to=${today}`).then((r) => setWater(r.water), () => {})
  }
  useEffect(load, [item.id, item.waterKg, today])

  if (!intake) return null
  const taken = new Map(intake.days.map((d) => [d.date, d.amount]))
  // Weeks Monday to Sunday, ending with this week.
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7
  const lastMonday = addDays(today, -weekday)
  const weeks = Array.from({ length: 8 }, (_, w) => addDays(lastMonday, -7 * (7 - w)))
  // From a week before the first dose in the 90 days, so the chart isn't mostly a flat zero.
  const firstFilled = water?.findIndex((d) => d.saturationPct > 0) ?? -1
  // Today's dose not ticked yet: end with last night, as the card on Today does, not with a drop.
  const end = water && !taken.has(today) && water.at(-1)?.date === today ? -1 : undefined
  const shownWater = water && firstFilled >= 0 ? water.slice(Math.max(0, firstFilled - 7), end) : null

  return (
    <section className="flex flex-col gap-3" aria-label={`${item.name} history`}>
      <h3 className="text-sm font-medium">Last 8 weeks</h3>
      <div className="grid grid-cols-[auto_repeat(7,1fr)] items-center gap-1 text-[11px] text-muted-foreground">
        <span />
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
          <span key={i} className="text-center">
            {d}
          </span>
        ))}
        {weeks.map((monday) => (
          <Week key={monday} monday={monday} today={today} taken={taken} dose={item.dose} unit={item.unit} />
        ))}
      </div>
      <p className="-mt-1 flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-primary" /> complete
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-primary)_50%,var(--color-muted)_50%)]" /> partial
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-muted" /> missed
        </span>
      </p>
      {shownWater && (
        <>
        <LineChart
          label="Creatine stores (% full)"
          unit="%"
          points={[]}
          line={shownWater.map((d) => ({ date: d.date, value: d.saturationPct }))}
          legend={['', 'Stores']}
        />
          <p className="-mt-2 text-xs text-muted-foreground">
            Water held ≈ {formatWeight(item.waterKg ?? 0, units, { digits: 2 })} × stores: now ≈{' '}
            {formatWeight(((shownWater.at(-1)?.saturationPct ?? 0) / 100) * (item.waterKg ?? 0), units, { fixed: true })}.
          </p>
        </>
      )}
      <PeriodForm
        item={item}
        today={today}
        onSubmit={async (from, to, amount) => {
          const ok = await props.run(api.post(`/api/supplements/${item.id}/period`, { from, to, amount }))
          load()
          return ok
        }}
      />
    </section>
  )
}

function Week(props: { monday: string; today: string; taken: Map<string, number>; dose: number; unit: string }) {
  return (
    <>
      <span className="pr-1 tabular-nums">{formatShortDay(props.monday)}</span>
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(props.monday, i)
        const amount = props.taken.get(date)
        const status = statusOf(amount, props.dose)
        const future = date > props.today
        return (
          <span
            key={date}
            title={`${formatShortDay(date)}: ${amount === undefined ? 'not taken' : amountText(amount, props.unit)}`}
            className={cn(
              'mx-auto flex size-5 items-center justify-center rounded-full',
              status === 'complete'
                ? 'bg-primary'
                : status === 'partial'
                  ? 'bg-[linear-gradient(90deg,var(--color-primary)_50%,var(--color-muted)_50%)]'
                  : future
                    ? 'border border-dashed border-border'
                    : 'bg-muted',
              amount !== undefined && amount > props.dose && 'ring-2 ring-primary/40 ring-offset-1 ring-offset-card',
            )}
          />
        )
      })}
    </>
  )
}

/** "Log a period": every day from..to taken with an amount (for what you took before using the app), or cleared. */
function PeriodForm(props: { item: Supplement; today: string; onSubmit: (from: string, to: string, amount: number | null) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(addDays(props.today, -27))
  const [to, setTo] = useState(addDays(props.today, -1))
  const [amount, setAmount] = useState(String(props.item.dose))
  const [busy, run] = useBusy()
  const amountValue = parseNumber(amount)
  const valid = from !== '' && to !== '' && from <= to

  if (!open)
    return (
      <Button variant="link" size="sm" className="h-7 self-start px-0" onClick={() => setOpen(true)}>
        Log a period (e.g. before you used the app)
      </Button>
    )
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <h3 className="text-sm font-medium">Log a period</h3>
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          From
          <Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          To
          <Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Per day ({props.item.unit})
          <Input inputMode="decimal" className="w-24" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!(amountValue > 0)} />
        </label>
      </div>
      {props.item.waterKg !== null && (
        <p className="text-xs text-muted-foreground">A loading phase (e.g. 20 g a day for 5–7 days) is a period of its own with its amount.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={!valid || !(amountValue > 0) || busy}
          onClick={() => run(async () => (await props.onSubmit(from, to, amountValue)) && setOpen(false))}
        >
          Taken every day
        </Button>
        <Button variant="outline" disabled={!valid || busy} onClick={() => run(async () => (await props.onSubmit(from, to, null)) && setOpen(false))}>
          Clear these days
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

function CreatineNote() {
  const units = useUnits()
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">How creatine is counted</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p>
          Creatine fills the muscles' creatine stores, and full stores hold extra water: about {formatWeight(1, units)} for most people. The scale
          shows it, but it is neither fat nor muscle.
        </p>
        <p>
          The app estimates the stores from the days ticked: a day with g grams fills 1 − e^(−g/28) of what is missing (20 g a
          day fill them in 5 days, 5 g a day in 17 days, 3 g a day in 4 weeks), a day without lets them fall back by e^(−1/12) (back to
          baseline about 5 weeks after the last dose). The water on a morning is the water with full stores × the stores at
          the end of the day before.
        </p>
        <p>
          The 7-day average and the kcal targets stay on the scale weight. The weight trend, the goal forecast and the adaptive
          TDEE use the weight without that water, so filling up looks like no surplus and stopping like no deficit. History
          shows that weight as a dashed line.
        </p>
      </div>
    </details>
  )
}

/** Whether the ntfy reminders are switched on (undefined while unknown, e.g. offline). */
function useRemindersOn() {
  const [on, setOn] = useState<boolean>()
  useEffect(() => {
    api.get<{ enabled: boolean }>('/api/reminders').then((r) => setOn(r.enabled), () => {})
  }, [])
  return on
}
