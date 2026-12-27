// The training of the last weeks as two tables on History: the sets per muscle group, and the training days.
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { addDays, formatShortDay, formatWeekdayShort, weekdayName } from '../common/dates.ts'
import { formatNumber } from '../common/units.ts'
import { useT } from '../i18n/index.ts'
import { weeklyZone } from '../training/sets.ts'
import type { History } from '../training/types.ts'

/** "2 Nov" as two short lines, so 8 weeks fit next to each other on a phone. */
function WeekHeader({ start }: { start: string }) {
  const [day, month] = formatShortDay(start).split(' ')
  return (
    <th scope="col" className="pb-1 text-center text-[11px] leading-tight font-normal text-muted-foreground max-[374px]:text-[10px] max-[374px]:tracking-tight">
      {day}
      <br />
      {month}
    </th>
  )
}

function zoneOf(sets: number) {
  if (sets === 0) return undefined
  if (sets < weeklyZone.min) return 'low'
  return sets <= weeklyZone.max ? 'in' : 'high'
}

const zoneStyle = {
  low: 'bg-(--zone-low) text-(--zone-low-ink)',
  in: 'bg-(--zone-in) text-(--zone-in-ink)',
  high: 'bg-(--zone-high) text-(--zone-high-ink)',
}

/** The done sets per muscle group and week, coloured by their zone. */
export function GroupWeeks({ history }: { history: History }) {
  const t = useT().history.groupWeeks
  const zoneLabel = { low: '', in: t.inZone, high: t.above(weeklyZone.max) }
  const groups = history.weeks[0]?.groups ?? []
  const { min, max } = weeklyZone
  // With half sets (secondary groups counted so) there is a 7.5 between 1–7 and 8–12.
  const halves = history.weeks.some((week) => week.groups.some((group) => group.setsDone % 1 !== 0))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description(weeklyZone.min, weeklyZone.max)}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* The weeks share what the names leave, however small the phone: this week, the last one, is never cut off. */}
        <table aria-label={t.table} className="w-full table-fixed border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr>
              <th scope="col" className="w-[30%]">
                <span className="sr-only">{t.group}</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((group, row) => (
              <tr key={group.id}>
                <th scope="row" className="pr-0.5 text-left text-xs leading-tight font-normal wrap-anywhere hyphens-auto max-[374px]:text-[11px]">
                  {group.name}
                </th>
                {history.weeks.map((week) => {
                  const sets = week.groups[row].setsDone
                  const zone = zoneOf(sets)
                  const cell = t.cell(group.name, formatShortDay(week.start), formatNumber(sets))
                  return (
                    <td
                      key={week.start}
                      aria-label={`${cell}${zone ? zoneLabel[zone] : ''}`}
                      title={cell}
                      className={cn(
                        'h-7 rounded-md text-center text-xs font-medium tabular-nums max-[374px]:text-[10px] max-[374px]:tracking-tight',
                        zone ? zoneStyle[zone] : 'text-muted-foreground',
                      )}
                    >
                      {sets ? formatNumber(sets) : '·'}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <LegendSwatch zone="low" label={halves ? `< ${min}` : `1–${min - 1}`} />
          <LegendSwatch zone="in" label={t.zone(weeklyZone.min, weeklyZone.max)} />
          <LegendSwatch zone="high" label={halves ? `> ${max}` : `${max + 1}+`} />
        </div>
      </CardContent>
    </Card>
  )
}

function LegendSwatch({ zone, label }: { zone: 'low' | 'in' | 'high'; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('size-3 rounded-sm', zoneStyle[zone])} />
      {label}
    </span>
  )
}

const weekdays = [1, 2, 3, 4, 5, 6, 7]

/** The training days of those weeks, a square per day with its highest effort. */
export function TrainingDays({ history, today }: { history: History; today: string }) {
  const t = useT().history.trainingDays
  const setsOn = new Map(history.trainingDays.map((day) => [day.date, day.setsDone]))
  // The day's highest effort, shown in its square.
  const effortOn = new Map(history.trainingDays.map((day) => [day.date, Math.max(0, ...(day.efforts ?? []).map((e) => e.rpe)) || null]))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>
          <span>{t.count(history.trainingDays.length, history.weeks.length)}</span>
          {t.effortNote}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <table aria-label={t.table} className="w-full border-separate border-spacing-0.5">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{t.weekday}</span>
              </th>
              {history.weeks.map((week) => (
                <WeekHeader key={week.start} start={week.start} />
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((weekday) => (
              <tr key={weekday}>
                <th scope="row" className="pr-2 text-left text-xs font-normal text-muted-foreground">
                  {weekdayName(weekday, 'short')}
                </th>
                {history.weeks.map((week) => {
                  const date = addDays(week.start, weekday - 1)
                  const sets = setsOn.get(date)
                  const rpe = effortOn.get(date)
                  const state = date > today ? t.upcoming : sets ? t.sets(sets, rpe ?? null) : t.rest
                  return (
                    <td key={date} aria-label={`${formatWeekdayShort(date)}: ${state}`} title={`${formatWeekdayShort(date)}: ${state}`} className="h-5 p-0">
                      <div
                        aria-hidden="true"
                        className={cn(
                          'mx-auto flex size-4 items-center justify-center rounded-sm text-[10px] leading-none font-semibold text-(--zone-in-ink) tabular-nums',
                          sets ? 'bg-(--zone-in)' : 'bg-muted',
                          date > today && 'opacity-40',
                          date === today && 'ring-2 ring-ring',
                        )}
                      >
                        {sets ? rpe : null}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
