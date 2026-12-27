import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { usePageData } from '../common/page-data.ts'
import { CheckInCard, reopenCheckIn } from './CheckInCard.tsx'
import { addDays, formatShortDayOrDate, formatWeekdayShort } from '../common/dates.ts'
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
import { useT } from '../i18n/index.ts'
import { DailyKcalChart, dayState, TdeeChart } from './NutritionCharts.tsx'
import { NotLoaded } from '../common/NotLoaded.tsx'
import { formatNumber } from '../common/units.ts'

const mondayOf = (date: string) => addDays(date, 1 - (new Date(`${date}T00:00:00Z`).getUTCDay() || 7))

/** History → nutrition: kcal per day vs target, weekly averages, adaptive estimate per week, diet phases, check-in. */
export function NutritionHistory({ today }: { today: string }) {
  const t = useT().history.nutrition
  const [weeks, setWeeks] = useState('4')
  const from = addDays(mondayOf(today), -(Number(weeks) - 1) * 7)
  // The weeks shown stay (dimmed) while the other range loads.
  const { data: history, loading, failed, reload } = usePageData<History>(`/api/nutrition-history?from=${from}&to=${today}`, { keep: true })

  return (
    <section aria-label={t.title} className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-lg font-semibold">{t.title}</h2>
        <Tabs value={weeks} onValueChange={setWeeks}>
          <TabsList>
            <TabsTrigger value="4">{t.weeks(4)}</TabsTrigger>
            <TabsTrigger value="12">{t.weeks(12)}</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      {failed && <NotLoaded what={t.notLoaded} onRetry={reload} />}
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
      <CheckInAgain today={today} onChange={reload} />
    </section>
  )
}

/** The chart's table view, newest day first. */
function DayTable({ days }: { days: HistoryDay[] }) {
  const { common, history } = useT()
  const t = history.days
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground">{t.summary}</summary>
      <table aria-label={t.table} className="mt-2 w-full">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="pb-1 font-normal">{common.date}</th>
            <th className="pb-1 text-right font-normal">{common.nutrients.kcal}</th>
            <th className="pb-1 pl-1.5 text-right font-normal">{t.target}</th>
            <th className="pb-1 pl-1.5 text-right font-normal">{common.nutrients.protein}</th>
            <th className="pb-1 pl-1.5 font-normal">{t.logged}</th>
          </tr>
        </thead>
        <tbody>
          {days.toReversed().map((d) => (
            <tr key={d.date} className="border-t">
              <td className="py-1 pr-1 whitespace-nowrap">{formatWeekdayShort(d.date)}</td>
              <td className="py-1 text-right tabular-nums">{d.logged ? formatKcal(d.eaten.kcal) : common.unknown}</td>
              <td className="py-1 pl-1.5 text-right text-muted-foreground tabular-nums">{d.targets ? formatKcal(d.targets.kcal) : ''}</td>
              <td className="py-1 pl-1.5 text-right whitespace-nowrap tabular-nums">
                {d.logged && `${formatNumber(d.eaten.protein)} g`}
                {d.proteinHit && <span className="sr-only">{t.targetHit}</span>}
                {d.proteinHit && (
                  <span aria-hidden className="text-success">
                    {' '}
                    ✓
                  </span>
                )}
              </td>
              <td className={cn('py-1 pl-1.5 text-xs', d.logged && d.complete ? '' : 'text-muted-foreground')}>{dayState(d)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}

// The label is common.nutrients' (sat. fat the short one).
const rows: { key: keyof NonNullable<WeekSummary['eaten']>; unit: string; kind: 'target' | 'min' | 'max' }[] = [
  { key: 'kcal', unit: '', kind: 'target' },
  { key: 'protein', unit: 'g', kind: 'target' },
  { key: 'carbs', unit: 'g', kind: 'target' },
  { key: 'fat', unit: 'g', kind: 'target' },
  { key: 'fibre', unit: 'g', kind: 'min' },
  { key: 'sugar', unit: 'g', kind: 'max' },
  { key: 'saturatedFat', unit: 'g', kind: 'max' },
  { key: 'salt', unit: 'g', kind: 'max' },
]

/** Averages of one week (picked with the arrows) per logged day against the targets of those days. */
function WeekAverages({ weeks }: { weeks: History['weeks'] }) {
  const { common, history } = useT()
  const t = history.weekAverages
  // By default the last finished week with something logged (the running one is only partly over).
  const lastLogged = weeks.findLastIndex((w, i) => w.loggedDays > 0 && i < weeks.length - 1)
  const [picked, setPicked] = useState<string>() // the week's Monday, so it stays picked when the range changes
  const pickedIndex = weeks.findIndex((w) => w.start === picked)
  const index = pickedIndex >= 0 ? pickedIndex : lastLogged < 0 ? weeks.length - 1 : lastLogged
  const week = weeks[index]
  const format = (value: number, unit: string) => (unit ? `${formatNumber(value)} ${unit}` : formatKcal(value))
  const label = (key: (typeof rows)[number]['key']) => (key === 'saturatedFat' ? common.nutrientsShort.saturatedFat : common.nutrients[key])
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" aria-label={t.previousWeek} disabled={index === 0} onClick={() => setPicked(weeks[index - 1].start)}>
            <ChevronLeft />
          </Button>
          <p className="flex-1 text-center font-medium">{formatRange(week.start, week.end)}</p>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t.nextWeek}
            disabled={index === weeks.length - 1}
            onClick={() => setPicked(weeks[index + 1].start)}
          >
            <ChevronRight />
          </Button>
        </div>
        <p className="text-center text-sm text-muted-foreground">{t.summary(week.loggedDays, week.days, week.completeDays, week.proteinDaysHit)}</p>
        {week.eaten ? (
          <table aria-label={t.table(formatRange(week.start, week.end))} className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-1 font-normal">
                  <span className="sr-only">{t.nutrient}</span>
                </th>
                <th className="pb-1 text-right font-normal">{t.perDay}</th>
                <th className="pb-1 text-right font-normal">{t.target}</th>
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
                      {label(row.key)}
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
          <p className="text-center text-sm text-muted-foreground">{t.nothingLogged}</p>
        )}
      </CardContent>
    </Card>
  )
}

/** The adaptive estimate at the end of each week (28 days back) next to the formula base, and its table. */
function TdeeCard({ history }: { history: History }) {
  const {
    common,
    history: { tdee: t },
  } = useT()
  const last = history.weeks[history.weeks.length - 1]
  const any = history.weeks.some((w) => w.adaptive.tdee !== null)
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>
          {t.description}
          {!any && t.noEstimate(estimateReason(last.adaptive))}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <TdeeChart weeks={history.weeks} />
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">{t.summary}</summary>
          <table aria-label={t.table} className="mt-2 w-full">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-1 font-normal">{t.week}</th>
                <th className="pb-1 text-right font-normal">{t.estimate}</th>
                <th className="pb-1 text-right font-normal">{t.formula}</th>
              </tr>
            </thead>
            <tbody>
              {history.weeks.toReversed().map((w) => (
                <tr key={w.start} className="border-t">
                  <td className="py-1 pr-2 whitespace-nowrap">{formatRange(w.start, w.end)}</td>
                  <td className="py-1 text-right tabular-nums">{w.adaptive.tdee === null ? common.unknown : formatKcal(w.adaptive.tdee)}</td>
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
  const t = useT().history.phases
  if (phases.length === 0) return null
  const day = (date: string) => formatShortDayOrDate(date, today)
  const weeksOf = (phase: DietPhase) => {
    const end = phase.to ?? today
    return Math.max(1, Math.round((Date.parse(end) - Date.parse(phase.from)) / (7 * 864e5)))
  }
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label={t.title} className="divide-y text-sm">
          {phases.toReversed().map((phase) => (
            <li key={phase.from} className="flex justify-between gap-2 py-1.5">
              <span className="font-medium">{phaseLabel(phase)}</span>
              <span className="text-muted-foreground">
                {phase.to ? `${day(phase.from)} – ${day(phase.to)}` : t.since(day(phase.from))} · {t.weeks(weeksOf(phase))}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

/** Opens last week's check-in here (and shows it on Today again, if it was closed there). */
function CheckInAgain({ today, onChange }: { today: string; onChange: () => void }) {
  const t = useT().history
  const [open, setOpen] = useState(false)
  if (open) return <CheckInCard today={today} onChange={onChange} onDismiss={() => setOpen(false)} />
  return (
    <Button
      variant="outline"
      className="self-start"
      onClick={() => {
        reopenCheckIn()
        setOpen(true)
      }}
    >
      {t.checkIn}
    </Button>
  )
}
