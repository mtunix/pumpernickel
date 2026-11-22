import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { api } from './api.ts'
import { CheckInCard, reopenCheckIn } from './CheckInCard.tsx'
import { addDays, formatShortDay, formatWeekdayShort } from './dates.ts'
import {
  estimateReason,
  formatKcal,
  formatRange,
  phaseLabel,
  type DietPhase,
  type HistoryDay,
  type NutritionHistory as History,
  type WeekSummary,
} from './history-types.ts'
import { DailyKcalChart, dayState, TdeeChart } from './NutritionCharts.tsx'
import { NotLoaded } from './NotLoaded.tsx'

const mondayOf = (date: string) => addDays(date, 1 - (new Date(`${date}T00:00:00Z`).getUTCDay() || 7))

/** History → nutrition: kcal per day vs target, weekly averages, adaptive estimate per week, diet phases, check-in. */
export function NutritionHistory({ today }: { today: string }) {
  const [weeks, setWeeks] = useState('4')
  const [history, setHistory] = useState<History>()
  const [failed, setFailed] = useState(false)
  const from = addDays(mondayOf(today), -(Number(weeks) - 1) * 7)
  const loading = history?.from !== from

  useEffect(() => {
    setFailed(false)
    api.get<History>(`/api/nutrition-history?from=${from}&to=${today}`).then(setHistory, () => setFailed(true))
  }, [from, today])

  return (
    <section aria-label="Nutrition" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">Nutrition</h2>
        <Tabs value={weeks} onValueChange={setWeeks}>
          <TabsList>
            <TabsTrigger value="4">4 weeks</TabsTrigger>
            <TabsTrigger value="12">12 weeks</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {failed && !history && <NotLoaded what="The nutrition history" />}
      {history && (
        <div className={cn('flex flex-col gap-4 transition-opacity', loading && 'opacity-60')}>
          <Card>
            <CardContent className="flex flex-col gap-3">
              <DailyKcalChart days={history.days} phases={history.phases} />
              <DayTable days={history.days} />
            </CardContent>
          </Card>
          <WeekAverages weeks={history.weeks} />
          <TdeeCard history={history} />
          <PhasesCard phases={history.phases} today={today} />
        </div>
      )}
      <CheckInAgain today={today} />
    </section>
  )
}

/** The chart's table view, newest day first. */
function DayTable({ days }: { days: HistoryDay[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">Days as a table</summary>
      <table aria-label="Days" className="mt-2 w-full">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="pb-1 font-normal">Date</th>
            <th className="pb-1 text-right font-normal">kcal</th>
            <th className="pb-1 text-right font-normal">Target</th>
            <th className="pb-1 text-right font-normal">Protein</th>
            <th className="pb-1 pl-2 font-normal">Logged</th>
          </tr>
        </thead>
        <tbody>
          {days.toReversed().map((d) => (
            <tr key={d.date} className="border-t">
              <td className="py-1 pr-2 whitespace-nowrap">{formatWeekdayShort(d.date)}</td>
              <td className="py-1 text-right tabular-nums">{d.logged ? formatKcal(d.eaten.kcal) : '–'}</td>
              <td className="py-1 text-right text-muted-foreground tabular-nums">{d.targets ? formatKcal(d.targets.kcal) : ''}</td>
              <td className="py-1 text-right tabular-nums">
                {d.logged && `${d.eaten.protein} g`}
                {d.proteinHit && <span className="sr-only">, target hit</span>}
                {d.proteinHit && <span aria-hidden> ✓</span>}
              </td>
              <td className={cn('py-1 pl-2 text-xs', d.logged && d.complete ? '' : 'text-muted-foreground')}>{dayState(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

const rows: { key: keyof NonNullable<WeekSummary['eaten']>; label: string; unit: string; kind: 'target' | 'min' | 'max' }[] = [
  { key: 'kcal', label: 'kcal', unit: '', kind: 'target' },
  { key: 'protein', label: 'Protein', unit: 'g', kind: 'target' },
  { key: 'carbs', label: 'Carbs', unit: 'g', kind: 'target' },
  { key: 'fat', label: 'Fat', unit: 'g', kind: 'target' },
  { key: 'fibre', label: 'Fibre', unit: 'g', kind: 'min' },
  { key: 'sugar', label: 'Sugar', unit: 'g', kind: 'max' },
  { key: 'saturatedFat', label: 'Sat. fat', unit: 'g', kind: 'max' },
  { key: 'salt', label: 'Salt', unit: 'g', kind: 'max' },
]

/** Averages of one week (picked with the arrows) per logged day against the targets of those days. */
function WeekAverages({ weeks }: { weeks: History['weeks'] }) {
  // By default the last finished week with something logged (the running one is only partly over).
  const lastLogged = weeks.findLastIndex((w, i) => w.loggedDays > 0 && i < weeks.length - 1)
  const [picked, setPicked] = useState<string>() // the week's Monday, so it stays picked when the range changes
  const pickedIndex = weeks.findIndex((w) => w.start === picked)
  const index = pickedIndex >= 0 ? pickedIndex : lastLogged < 0 ? weeks.length - 1 : lastLogged
  const week = weeks[index]
  const format = (value: number, unit: string) => (unit ? `${value} ${unit}` : formatKcal(value))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weekly averages</h2>
        <CardDescription>Per logged day, against the targets of those days.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label="Previous week" disabled={index === 0} onClick={() => setPicked(weeks[index - 1].start)}>
            <ChevronLeft />
          </Button>
          <p className="flex-1 text-center font-medium">{formatRange(week.start, week.end)}</p>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next week"
            disabled={index === weeks.length - 1}
            onClick={() => setPicked(weeks[index + 1].start)}
          >
            <ChevronRight />
          </Button>
        </div>
        <p className="text-center text-sm text-muted-foreground">
          {week.loggedDays} of {week.days} days logged · {week.completeDays} complete · protein target hit on {week.proteinDaysHit}
        </p>
        {week.eaten ? (
          <table aria-label={`Averages ${formatRange(week.start, week.end)}`} className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-1 font-normal">
                  <span className="sr-only">Nutrient</span>
                </th>
                <th className="pb-1 text-right font-normal">Ø per day</th>
                <th className="pb-1 text-right font-normal">Target</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const eaten = week.eaten![row.key]
                const target = week.targets?.[row.key]
                const off = target !== undefined && ((row.kind === 'min' && eaten < target) || (row.kind === 'max' && eaten > target))
                return (
                  <tr key={row.key} className="border-t">
                    <th scope="row" className="py-1 text-left font-normal">
                      {row.label}
                    </th>
                    <td className={cn('py-1 text-right tabular-nums', off && 'font-medium text-destructive')}>{format(eaten, row.unit)}</td>
                    <td className="py-1 text-right text-muted-foreground tabular-nums">
                      {target === undefined ? '' : `${row.kind === 'min' ? '≥ ' : row.kind === 'max' ? '≤ ' : ''}${format(target, row.unit)}`}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-center text-sm text-muted-foreground">Nothing logged in this week.</p>
        )}
      </CardContent>
    </Card>
  )
}

/** The adaptive estimate at the end of each week (28 days back) next to the formula base, and its table. */
function TdeeCard({ history }: { history: History }) {
  const last = history.weeks[history.weeks.length - 1]
  const any = history.weeks.some((w) => w.adaptive.tdee !== null)
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Adaptive TDEE</h2>
        <CardDescription>
          Estimated each week from the 28 days before (complete days and the 7-day weight), next to BMR × PAL.
          {!any && ` No estimate yet. ${estimateReason(last.adaptive)}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <TdeeChart weeks={history.weeks} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Weeks as a table</summary>
          <table aria-label="Adaptive TDEE per week" className="mt-2 w-full">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-1 font-normal">Week</th>
                <th className="pb-1 text-right font-normal">Estimate</th>
                <th className="pb-1 text-right font-normal">Formula</th>
              </tr>
            </thead>
            <tbody>
              {history.weeks.toReversed().map((w) => (
                <tr key={w.start} className="border-t">
                  <td className="py-1 pr-2 whitespace-nowrap">{formatRange(w.start, w.end)}</td>
                  <td className="py-1 text-right tabular-nums">{w.adaptive.tdee === null ? '–' : formatKcal(w.adaptive.tdee)}</td>
                  <td className="py-1 text-right text-muted-foreground tabular-nums">{w.formulaBase === null ? '' : formatKcal(w.formulaBase)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </CardContent>
    </Card>
  )
}

/** Diet phases from the goal changes of the profile versions, newest first. */
function PhasesCard({ phases, today }: { phases: DietPhase[]; today: string }) {
  if (phases.length === 0) return null
  const weeksOf = (phase: DietPhase) => {
    const end = phase.to ?? today
    return Math.max(1, Math.round((Date.parse(end) - Date.parse(phase.from)) / (7 * 864e5)))
  }
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Diet phases</h2>
        <CardDescription>A new phase starts when the goal in Profile & targets changes.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label="Diet phases" className="divide-y text-sm">
          {phases.toReversed().map((phase) => (
            <li key={phase.from} className="flex justify-between gap-2 py-1.5">
              <span className="font-medium">{phaseLabel(phase)}</span>
              <span className="text-muted-foreground">
                {phase.to ? `${formatShortDay(phase.from)} – ${formatShortDay(phase.to)}` : `since ${formatShortDay(phase.from)}`} ·{' '}
                {weeksOf(phase)} wk
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

/** Opens last week's check-in here (and shows it on Today again, if it was closed there). */
function CheckInAgain({ today }: { today: string }) {
  const [open, setOpen] = useState(false)
  if (open) return <CheckInCard today={today} onDismiss={() => setOpen(false)} />
  return (
    <Button
      variant="outline"
      className="self-start"
      onClick={() => {
        reopenCheckIn()
        setOpen(true)
      }}
    >
      Weekly check-in
    </Button>
  )
}
