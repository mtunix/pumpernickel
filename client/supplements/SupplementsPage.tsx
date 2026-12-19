import { useEffect, useState } from 'react'
import { Archive, ArchiveRestore, ChevronDown, CircleAlert, Droplets, Info, Plus, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { ArchivedToggle } from '../common/ArchivedToggle.tsx'
import { addDays, formatShortDay, formatTime, formatWeekdayShort, localToday, weekdayName } from '../common/dates.ts'
import { getT, useT } from '../i18n/index.ts'
import { LineChart } from '../common/LineChart.tsx'
import {
  amountText,
  isCreatineName,
  parseNumber,
  scheduleText,
  schedules,
  statusOf,
  supplementUnits,
  unitText,
  type Supplement,
  type SupplementIntake,
  type SupplementListItem,
  type Slot,
  type Schedule,
} from './supplement-types.ts'
import { suggestedSlot, timingHints, type Hint } from './supplement-hints.ts'
import { formatWeight, inputNumber, shownToKg, useUnits, weightUnit } from '../common/units.ts'
import { useBusy } from '../common/use-busy.ts'

/** The presets to start from; the names are in the language shown (t.supplements.add.presets). */
const presets = [
  { key: 'creatine', dose: 5, unit: 'g' },
  { key: 'vitaminD3', dose: 1000, unit: 'IU' },
  { key: 'omega3', dose: 1, unit: 'capsule' },
  { key: 'magnesium', dose: 300, unit: 'mg' },
  { key: 'zinc', dose: 10, unit: 'mg' },
  { key: 'calcium', dose: 500, unit: 'mg' },
] as const

/** More → Supplements: what you take, the usual dose, creatine's water, the days taken and filling in past periods. */
export function SupplementsPage() {
  const t = useT()
  const today = localToday()
  const [archived, setArchived] = useState(false)
  const [list, setList] = useState<SupplementListItem[]>()
  const [open, setOpen] = useState<number>()
  const [error, setError] = useState('')
  const [slots, setSlots] = useSlots()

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
      {!archived && list && <TimingHints hints={timingHints(list)} />}
      {list && list.length === 0 && <p className="text-muted-foreground">{archived ? t.supplements.page.noArchived : t.supplements.page.empty}</p>}
      {list?.map((item) => (
        <SupplementCard
          key={item.id}
          item={item}
          today={today}
          slots={slots}
          others={list.filter((other) => other.id !== item.id && !other.archived)}
          open={open === item.id}
          onToggle={() => setOpen(open === item.id ? undefined : item.id)}
          run={run}
        />
      ))}
      {!archived && <AddSupplement run={run} slots={slots} others={list ?? []} />}
      {!archived && list && <SlotReminders slots={slots} inUse={new Set(list.map((item) => item.slot ?? 'any'))} onSaved={setSlots} />}
      <CreatineNote />
    </div>
  )
}

type Run = (request: Promise<unknown>) => Promise<boolean>

/** "taken on 27 of the last 28 days", "taken on 3 of 4 training days in the last 28 days", "taken on 5 days of the last 28". */
function takenText(item: SupplementListItem) {
  const t = getT().supplements.page
  const full = item.full28 ?? item.days28
  if (item.due28 === null) return t.takenOnDays(item.days28)
  if (item.due28 === undefined || item.schedule === undefined || item.schedule === 'daily')
    return full === item.days28 ? t.takenOn(item.days28) : t.fullAndPartly(full, item.days28 - full)
  const training = item.schedule === 'training'
  return full === item.days28 ? t.takenOnDue(item.days28, item.due28, training) : t.fullAndPartlyDue(full, item.days28 - full, item.due28, training)
}

type Other = { name: string; slot?: string }

function SupplementCard(props: {
  item: SupplementListItem
  today: string
  slots: Slot[]
  others: Other[] // the other active supplements, for the timing hints
  open: boolean
  onToggle: () => void
  run: Run
}) {
  const { item } = props
  const t = useT()
  const remindBy = props.slots.find((slot) => slot.key === (item.slot ?? 'any'))?.remindBy // its time's reminder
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
                <Droplets /> {t.supplements.page.holdsWater}
              </Badge>
            )}
          </span>
          <span className="text-sm text-muted-foreground">
            {amountText(item.dose, item.unit)}
            {item.slot && item.slot !== 'any' && ` · ${props.slots.find((slot) => slot.key === item.slot)?.name ?? ''}`}
            {scheduleText(item) && ` · ${scheduleText(item)}`}
            {remindBy && ` · ${t.supplements.page.reminder(formatTime(remindBy))}`} · {takenText(item)}
            {item.lastTaken && item.lastTaken !== props.today && `, ${t.supplements.page.last(formatShortDay(item.lastTaken))}`}
          </span>
        </span>
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', props.open && 'rotate-180')} aria-hidden />
      </button>
      {props.open && (
        <CardContent className="flex flex-col gap-5 border-t py-4">
          <SupplementForm
            initial={item}
            slots={props.slots}
            others={props.others}
            submitLabel={t.common.save}
            onSubmit={(fields) => props.run(api.put(`/api/supplements/${item.id}`, fields))}
          />
          <History item={item} today={props.today} run={props.run} />
          <div className="flex flex-wrap gap-2 border-t pt-4">
            {item.archived ? (
              <>
                <Button variant="outline" onClick={() => props.run(api.put(`/api/supplements/${item.id}`, { archived: false }))}>
                  <ArchiveRestore /> {t.supplements.page.restore}
                </Button>
                <Button variant="ghost" className="text-destructive" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                  <Trash2 /> {t.supplements.page.deleteForGood}
                  {item.logged > 0 && ` ${t.supplements.page.withDays(item.logged)}`}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => props.run(api.delete(`/api/supplements/${item.id}`))}>
                {item.logged > 0 ? (
                  <>
                    <Archive /> {t.common.archive}
                  </>
                ) : (
                  <>
                    <Trash2 /> {t.common.delete}
                  </>
                )}
              </Button>
            )}
          </div>
          {!item.archived && item.logged > 0 && <p className="-mt-3 text-xs text-muted-foreground">{t.supplements.page.archivedNote(item.waterKg !== null)}</p>}
        </CardContent>
      )}
    </Card>
  )
}

type Fields = {
  name: string
  dose: number
  unit: string
  waterKg: number | null
  step: number | null
  slot: string
  schedule: Schedule
  weekdays: number[] | null
}

/** Name, usual dose, unit and (creatine) the water held with full stores. */
function SupplementForm(props: {
  initial?: Partial<Fields>
  slots: Slot[]
  others: Other[]
  isNew?: boolean // a new one named creatine holds water unless switched off
  submitLabel: string
  onSubmit: (fields: Fields) => Promise<boolean>
  onDone?: () => void
}) {
  const t = useT()
  const initial = props.initial ?? {}
  const [name, setName] = useState(initial.name ?? '')
  const [dose, setDose] = useState(initial.dose === undefined ? '' : inputNumber(initial.dose, 3))
  const [unit, setUnit] = useState(initial.unit ?? 'g')
  const units = useUnits()
  const [holdsWater, setHoldsWater] = useState(initial.waterKg != null)
  // in the unit shown; left as shown, the stored kg are kept (1 kg shows as 2.2 lb, which is 0.998 kg)
  const waterShown = formatWeight(initial.waterKg ?? 1, units, { digits: 2, unit: false })
  const [water, setWater] = useState(waterShown)
  const [step, setStep] = useState(initial.step == null ? '' : inputNumber(initial.step, 3))
  // A new one starts at the time its name suggests, until When is picked by hand.
  const [slot, setSlot] = useState(initial.slot ?? (props.isNew ? suggestedSlot(initial.name ?? '') : 'any'))
  const [slotPicked, setSlotPicked] = useState(false)
  const [schedule, setSchedule] = useState<Schedule>(initial.schedule ?? 'daily')
  const [weekdays, setWeekdays] = useState<number[]>(initial.weekdays ?? [])
  const [busy, run] = useBusy()
  const doseValue = parseNumber(dose)
  const waterValue = water === waterShown ? (initial.waterKg ?? 1) : shownToKg(parseNumber(water), units) // kg
  const stepValue = step.trim() ? parseNumber(step) : null
  const stepValid = stepValue === null || (stepValue > 0 && (!(doseValue > 0) || stepValue <= doseValue))
  const valid =
    name.trim() !== '' &&
    doseValue > 0 &&
    stepValid &&
    (!holdsWater || (waterValue >= 0 && waterValue <= 3)) &&
    (schedule !== 'weekdays' || weekdays.length > 0)

  // A new supplement named creatine holds water unless switched off; its time follows the name until picked by hand.
  function changeName(next: string) {
    if (props.isNew && !slotPicked) setSlot(suggestedSlot(next))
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
        slot,
        schedule,
        weekdays: schedule === 'weekdays' ? [...weekdays].sort() : null,
      })
      if (ok) props.onDone?.()
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.common.name}</span>
        <Input value={name} onChange={(e) => changeName(e.target.value)} maxLength={60} required />
      </label>
      <div className="flex gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">{t.supplements.form.usualDose}</span>
          <Input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} aria-invalid={dose !== '' && !(doseValue > 0)} required />
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm">
          <span className="font-medium">{t.supplements.form.unit}</span>
          <NativeSelect value={unit} onChange={(e) => setUnit(e.target.value)} className="w-full">
            {supplementUnits.map((u) => (
              <NativeSelectOption key={u} value={u} disabled={holdsWater && u !== 'g'}>
                {unitText(u)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.when}</span>
        <NativeSelect
          value={slot}
          onChange={(e) => {
            setSlot(e.target.value)
            setSlotPicked(true)
          }}
          className="w-full"
        >
          {props.slots.map((s) => (
            <NativeSelectOption key={s.key} value={s.key}>
              {s.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {name.trim() && (
        <HintLines
          hints={timingHints([...props.others, { name: name.trim(), slot }]).filter((hint) =>
            hint.kind === 'apart' ? hint.names.includes(name.trim()) : hint.name === name.trim(),
          )}
        />
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.howOften}</span>
        <NativeSelect value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)} className="w-full">
          {schedules.map((s) => (
            <NativeSelectOption key={s} value={s}>
              {t.supplements.schedules[s]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </label>
      {schedule === 'weekdays' && (
        <fieldset className="flex flex-wrap gap-x-3 gap-y-2 text-sm">
          <legend className="sr-only">{t.supplements.form.weekdays}</legend>
          {[1, 2, 3, 4, 5, 6, 7].map((day) => (
            <label key={day} className="flex items-center gap-1.5">
              <Checkbox
                checked={weekdays.includes(day)}
                onCheckedChange={(on) => setWeekdays(on === true ? [...weekdays, day] : weekdays.filter((d) => d !== day))}
                aria-label={weekdayName(day)}
              />
              <span aria-hidden>{weekdayName(day, 'short')}</span>
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{t.supplements.form.perTap}</span>
        <Input
          inputMode="decimal"
          className="w-32"
          value={step}
          placeholder={t.supplements.form.wholeDose}
          onChange={(e) => setStep(e.target.value)}
          aria-invalid={!stepValid}
        />
      </label>
      <p className="-mt-1.5 text-xs text-muted-foreground">{t.supplements.form.hint}</p>
      <div className="flex flex-col gap-2 rounded-lg border p-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span className="flex flex-col">
            <span className="font-medium">{t.supplements.form.holdsWater}</span>
            <span className="text-xs text-muted-foreground">{t.supplements.form.holdsWaterHint}</span>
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
            <span className="font-medium">{t.supplements.form.water(weightUnit(units))}</span>
            <Input
              inputMode="decimal"
              className="w-24"
              value={water}
              onChange={(e) => setWater(e.target.value)}
              aria-invalid={!(waterValue >= 0 && waterValue <= 3)}
            />
            <span className="text-xs text-muted-foreground">
              {t.supplements.form.waterHint(formatWeight(1, units), formatWeight(0.5, units, { unit: false }), formatWeight(2, units))}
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

function AddSupplement({ run, slots, others }: { run: Run; slots: Slot[]; others: Other[] }) {
  const t = useT()
  const [preset, setPreset] = useState<{ name: string; dose: number; unit: string; shown: number }>()
  const [open, setOpen] = useState(false)

  if (!open)
    return (
      <Button variant="outline" className="self-start" onClick={() => setOpen(true)}>
        <Plus /> {t.supplements.add.title}
      </Button>
    )
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.supplements.add.title}</h2>
        <CardDescription>{t.supplements.add.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Button
              key={p.key}
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPreset({ name: t.supplements.add.presets[p.key], dose: p.dose, unit: p.unit, shown: Date.now() })}
            >
              {t.supplements.add.presets[p.key]}
            </Button>
          ))}
        </div>
        <SupplementForm
          key={preset?.shown ?? 0}
          initial={preset && { name: preset.name, dose: preset.dose, unit: preset.unit, waterKg: isCreatineName(preset.name) ? 1 : null }}
          isNew
          slots={slots}
          others={others} // the list shown with Add: the active ones
          submitLabel={t.common.add}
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
  const t = useT()

  function load() {
    api.get<SupplementIntake>(`/api/supplements/${item.id}/intake?to=${today}`).then(setIntake, () => {})
    if (item.waterKg !== null)
      api.get<SupplementIntake>(`/api/supplements/${item.id}/intake?from=${addDays(today, -89)}&to=${today}`).then(
        (r) => setWater(r.water),
        () => {},
      )
  }
  // Again once how often changes: the days due change with it.
  useEffect(load, [item.id, item.waterKg, item.schedule, item.weekdays?.join(), today])

  if (!intake) return null
  const taken = new Map(intake.days.map((d) => [d.date, d.amount]))
  const notDue = new Set(intake.notDue ?? [])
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
    <section className="flex flex-col gap-3" aria-label={t.supplements.history.label(item.name)}>
      <h3 className="text-sm font-medium">{t.supplements.history.last8Weeks}</h3>
      <div className="grid grid-cols-[auto_repeat(7,1fr)] items-center gap-1 text-[11px] text-muted-foreground">
        <span />
        {t.supplements.history.weekdayLetters.map((d, i) => (
          <span key={i} className="text-center">
            {d}
          </span>
        ))}
        {weeks.map((monday) => (
          <Week key={monday} monday={monday} today={today} taken={taken} notDue={notDue} dose={item.dose} unit={item.unit} />
        ))}
      </div>
      <p className="-mt-1 flex gap-3 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-success" /> {t.supplements.history.complete}
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-[linear-gradient(90deg,var(--color-success)_50%,var(--color-muted)_50%)]" /> {t.supplements.history.partial}
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2.5 rounded-full bg-muted" /> {t.supplements.history.missed}
        </span>
      </p>
      {shownWater && (
        <>
          <LineChart
            label={t.supplements.history.chart}
            unit="%"
            points={[]}
            line={shownWater.map((d) => ({ date: d.date, value: d.saturationPct }))}
            legend={['', t.supplements.history.stores]}
          />
          <p className="-mt-2 text-xs text-muted-foreground">
            {t.supplements.history.waterHeld(
              formatWeight(item.waterKg ?? 0, units, { digits: 2 }),
              formatWeight(((shownWater.at(-1)?.saturationPct ?? 0) / 100) * (item.waterKg ?? 0), units, { fixed: true }),
            )}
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

function Week(props: { monday: string; today: string; taken: Map<string, number>; notDue: Set<string>; dose: number; unit: string }) {
  const t = useT()
  return (
    <>
      <span className="pr-1 tabular-nums">{formatShortDay(props.monday)}</span>
      {Array.from({ length: 7 }, (_, i) => {
        const date = addDays(props.monday, i)
        const amount = props.taken.get(date)
        const status = statusOf(amount, props.dose)
        const future = date > props.today
        const skipped = amount === undefined && props.notDue.has(date) // not due: no missed day
        const said = amount !== undefined ? amountText(amount, props.unit) : skipped ? t.supplements.history.notDue : t.supplements.history.notTaken
        return (
          <span
            key={date}
            title={future ? formatWeekdayShort(date) : t.supplements.history.day(formatWeekdayShort(date), said)}
            className={cn(
              'mx-auto flex size-5 items-center justify-center rounded-full',
              status === 'complete'
                ? 'bg-success'
                : status === 'partial'
                  ? 'bg-[linear-gradient(90deg,var(--color-success)_50%,var(--color-muted)_50%)]'
                  : future
                    ? 'border border-dashed border-border'
                    : skipped
                      ? 'scale-50 bg-muted'
                      : 'bg-muted',
              amount !== undefined && amount > props.dose && 'ring-2 ring-success/40 ring-offset-1 ring-offset-card',
            )}
          />
        )
      })}
    </>
  )
}

/** "Log a period": every day from..to taken with an amount (for what you took before using the app), or cleared. */
function PeriodForm(props: { item: Supplement; today: string; onSubmit: (from: string, to: string, amount: number | null) => Promise<boolean> }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [from, setFrom] = useState(addDays(props.today, -27))
  const [to, setTo] = useState(addDays(props.today, -1))
  const [amount, setAmount] = useState(inputNumber(props.item.dose, 3))
  const [busy, run] = useBusy()
  const amountValue = parseNumber(amount)
  const valid = from !== '' && to !== '' && from <= to

  if (!open)
    return (
      <Button variant="link" size="sm" className="h-7 self-start px-0" onClick={() => setOpen(true)}>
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
        <Button
          disabled={!valid || !(amountValue > 0) || busy}
          onClick={() => run(async () => (await props.onSubmit(from, to, amountValue)) && setOpen(false))}
        >
          {t.supplements.period.takenEveryDay}
        </Button>
        <Button variant="outline" disabled={!valid || busy} onClick={() => run(async () => (await props.onSubmit(from, to, null)) && setOpen(false))}>
          {t.supplements.period.clear}
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          {t.common.cancel}
        </Button>
      </div>
    </div>
  )
}

function CreatineNote() {
  const t = useT()
  const units = useUnits()
  return (
    <details className="text-sm text-muted-foreground">
      <summary className="cursor-pointer font-medium text-foreground">{t.supplements.note.title}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <p>{t.supplements.note.water(formatWeight(1, units))}</p>
        <p>{t.supplements.note.model}</p>
        <p>{t.supplements.note.weight}</p>
      </div>
    </details>
  )
}

/** Timing hints above the list (none: nothing shown). */
function TimingHints({ hints }: { hints: Hint[] }) {
  const t = useT()
  if (!hints.length) return null
  return (
    <section aria-label={t.supplements.hints.title} className="rounded-lg border border-dashed p-3">
      <HintLines hints={hints} />
    </section>
  )
}

/** "Zinc and Calcium compete for absorption: …", "Vitamin D3 is taken up better with a meal that has some fat." */
function HintLines({ hints }: { hints: Hint[] }) {
  const t = useT()
  return hints.map((hint) => {
    const text = hint.kind === 'apart' ? t.supplements.hints.apart(...hint.names) : t.supplements.hints.withMeal(hint.name)
    return (
      <p key={text} className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        <span>{text}</span>
      </p>
    )
  })
}

/** The times of day in their order, with their names and reminders; [] until loaded (the form then has no times to pick). */
function useSlots() {
  const [slots, setSlots] = useState<Slot[]>([])
  useEffect(() => {
    api.get<Slot[]>('/api/supplements/slots').then(setSlots, () => {})
  }, [])
  return [slots, setSlots] as const
}

/**
 * Reminders per time of day: the times in use (and any with a reminder), each with its Remind by (empty: none), saved
 * when the field is left. While the ntfy reminders are off it says where to switch them on.
 */
function SlotReminders(props: { slots: Slot[]; inUse: Set<string>; onSaved: (slots: Slot[]) => void }) {
  const t = useT()
  const remindersOn = useRemindersOn()
  const shown = props.slots.filter((slot) => props.inUse.has(slot.key) || slot.remindBy)
  if (!shown.length) return null
  return (
    <Card>
      <section aria-labelledby="slot-reminders" className="contents">
        <CardHeader>
          <h2 id="slot-reminders" className="font-heading text-base font-semibold">
            {t.supplements.reminders.title}
          </h2>
          <CardDescription>{t.supplements.reminders.description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {shown.map((slot) => (
            <SlotReminder key={slot.key} slot={slot} onSaved={props.onSaved} />
          ))}
          {remindersOn === false && <p className="text-xs text-muted-foreground">{t.supplements.reminders.off(t.app.morePages.profile)}</p>}
        </CardContent>
      </section>
    </Card>
  )
}

function SlotReminder(props: { slot: Slot; onSaved: (slots: Slot[]) => void }) {
  const t = useT()
  const [value, setValue] = useState(props.slot.remindBy ?? '')
  useEffect(() => setValue(props.slot.remindBy ?? ''), [props.slot.remindBy])

  function save() {
    if (value === (props.slot.remindBy ?? '')) return
    api.put<Slot[]>(`/api/supplements/slots/${props.slot.key}`, { remindBy: value || null }).then(props.onSaved, () => {})
  }

  return (
    <label className="flex items-center justify-between gap-3 text-sm">
      <span className="font-medium">{props.slot.name}</span>
      <Input
        type="time"
        className="w-32"
        aria-label={t.supplements.reminders.remindAt(props.slot.name)}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={save}
      />
    </label>
  )
}

/** Whether the ntfy reminders are switched on (undefined while unknown, e.g. offline). */
function useRemindersOn() {
  const [on, setOn] = useState<boolean>()
  useEffect(() => {
    api.get<{ enabled: boolean }>('/api/reminders').then(
      (r) => setOn(r.enabled),
      () => {},
    )
  }, [])
  return on
}
