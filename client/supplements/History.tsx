// A supplement's history in its card on More → Supplements (SupplementCard.tsx): the last 8 weeks, creatine's stores
// and filling in a period (PeriodForm.tsx).
import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { addDays, formatShortDay, formatWeekdayShort } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { LineChart } from '../common/LineChart.tsx'
import { amountText, type Supplement, type SupplementIntake } from './supplement-types.ts'
import { doseStatus, isAboveDose } from '../../shared/supplements.ts'
import { formatWeight, useUnits } from '../common/units.ts'
import type { Run } from './SupplementForm.tsx'
import { PeriodForm } from './PeriodForm.tsx'

/** The last 8 weeks as dots (Mon–Sun rows), the creatine stores over 90 days, and filling in or clearing a period. */
export function History(props: { item: Supplement; today: string; run: Run }) {
  const { item, today } = props
  const intakes = usePageData<SupplementIntake>(`/api/supplements/${item.id}/intake?to=${today}`, { keep: true })
  const stores = usePageData<SupplementIntake>(item.waterKg === null ? null : `/api/supplements/${item.id}/intake?from=${addDays(today, -89)}&to=${today}`, {
    keep: true,
  })
  const intake = intakes.data
  const water = stores.data?.water ?? null
  const units = useUnits()
  const t = useT()

  function load() {
    intakes.reload()
    stores.reload()
  }
  // Again once how often changes: the days due change with it (and the water with its amount).
  const due = `${item.schedule} ${item.weekdays?.join()} ${item.waterKg}`
  const dueLoaded = useRef(due)
  useEffect(() => {
    if (dueLoaded.current === due) return
    dueLoaded.current = due
    load()
  }, [due])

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
        const status = doseStatus(amount, props.dose)
        const future = date > props.today
        const skipped = amount === undefined && props.notDue.has(date) // not due: no missed day
        const said = amount !== undefined ? amountText(amount, props.unit) : skipped ? t.supplements.history.notDue : t.supplements.history.notTaken
        const text = t.supplements.history.day(formatWeekdayShort(date), said)
        return (
          <span
            key={date}
            {...(future ? { title: formatWeekdayShort(date), 'aria-hidden': true } : { title: text, role: 'img', 'aria-label': text })}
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
              amount !== undefined && isAboveDose(amount, props.dose) && 'ring-2 ring-success/40 ring-offset-1 ring-offset-card',
            )}
          />
        )
      })}
    </>
  )
}
