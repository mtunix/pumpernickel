// The week's sets per muscle group on the Training screen (TrainingPage.tsx), against the weekly zone
// (training/sets.ts): the groups furthest behind, all of them on demand with a meter each.
import { useState } from 'react'
import { ArrowUp, CircleCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { formatShortDay } from '../../common/dates.ts'
import { formatNumber } from '../../common/units.ts'
import { useT } from '../../i18n/index.ts'
import { weeklyZone } from '../sets.ts'
import type { Week } from '../types.ts'

/** The muscle groups furthest behind shown, all of them on demand. */
const behindShown = 3

export function WeekTotals({ week }: { week: Week }) {
  const [all, setAll] = useState(false)
  const reached = week.groups.filter((group) => group.setsDone >= weeklyZone.min).length
  const behind = week.groups
    .filter((group) => group.setsDone < weeklyZone.min)
    .sort((a, b) => a.setsDone - b.setsDone)
    .slice(0, behindShown)
  const shown = all ? week.groups : behind
  const count = week.groups.length
  const t = useT().training.week
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-2">
        <div>
          <div className="flex items-baseline gap-1.5">
            <h3 className="text-sm font-semibold">{t.title}</h3>
            <span className="flex-1 text-sm text-muted-foreground">{count > 0 && t.reached(reached, count, weeklyZone.min)}</span>
            {count > behind.length && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0"
                aria-expanded={all}
                aria-label={all ? t.onlyBehind : t.allGroups(count)}
                onClick={() => setAll(!all)}
              >
                {all ? t.fewer : t.all(count)}
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {t.aim(`${formatShortDay(week.start)} – ${formatShortDay(week.end)}`, weeklyZone.min, weeklyZone.max)}
          </p>
        </div>
        {shown.length > 0 && (
          <table className="w-full text-[13px]">
            {all && (
              <thead aria-hidden="true">
                <tr>
                  <td />
                  <td>
                    <ZoneScale />
                  </td>
                  <td colSpan={3} />
                </tr>
              </thead>
            )}
            <tbody>
              {shown.map((group) => (
                <tr key={group.id} className={cn(group.setsDone === 0 && 'text-muted-foreground')}>
                  <td className="w-26 py-1 pr-2 leading-tight">{group.name}</td>
                  <td className="w-full py-1" aria-hidden="true">
                    <ZoneMeter setsDone={group.setsDone} setsPlanned={group.setsPlanned} />
                  </td>
                  <td className="py-1 pl-2 text-right whitespace-nowrap tabular-nums">
                    <span className="font-semibold">{formatNumber(group.setsDone)}</span> / {weeklyZone.min}
                  </td>
                  <td className="py-1 pl-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                    {group.setsPlanned > 0 && t.planned(formatNumber(group.setsPlanned))}
                  </td>
                  <td className="w-4 py-1 pl-1">
                    <ZoneIcon setsDone={group.setsDone} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {all && (
          <div aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm bg-success" />
              {t.legendDone}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm" style={{ backgroundImage: plannedStripes }} />
              {t.legendPlanned}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-4 rounded-sm bg-primary/20" />
              {t.zone(weeklyZone.min, weeklyZone.max)}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-3.5 w-0.5 rounded-full bg-foreground" />
              {t.goal(weeklyZone.min)}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** The bars run from 0 to a bit above the zone, so sets over the top still show. */
const meterMax = weeklyZone.max + 2
const meterPercent = (sets: number) => `${(Math.min(sets, meterMax) / meterMax) * 100}%`
const plannedStripes = 'repeating-linear-gradient(-45deg, var(--primary) 0 2px, color-mix(in oklab, var(--primary) 25%, transparent) 2px 5px)'

/** Set numbers above the bars: 0, the goal (bold) and the top of the zone. */
function ZoneScale() {
  const ticks = [
    { sets: 0, className: 'translate-x-0' },
    { sets: weeklyZone.min, className: '-translate-x-1/2 font-semibold text-foreground' },
    { sets: weeklyZone.max, className: '-translate-x-1/2' },
  ]
  return (
    <div className="relative h-4 text-xs text-muted-foreground tabular-nums">
      {ticks.map((tick) => (
        <span key={tick.sets} className={cn('absolute top-0', tick.className)} style={{ left: meterPercent(tick.sets) }}>
          {tick.sets}
        </span>
      ))}
    </div>
  )
}

/** Track with the zone shaded and a line at the goal; done sets solid green, still planned ones striped. */
function ZoneMeter({ setsDone, setsPlanned }: { setsDone: number; setsPlanned: number }) {
  return (
    <div className="relative">
      <div className="relative h-2.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 bg-primary/20"
          style={{ left: meterPercent(weeklyZone.min), width: `calc(${meterPercent(weeklyZone.max)} - ${meterPercent(weeklyZone.min)})` }}
        />
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: meterPercent(setsDone + setsPlanned), backgroundImage: plannedStripes }} />
        <div className="absolute inset-y-0 left-0 rounded-full bg-success" style={{ width: meterPercent(setsDone) }} />
      </div>
      <div className="absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: meterPercent(weeklyZone.min) }} />
    </div>
  )
}

function ZoneIcon({ setsDone }: { setsDone: number }) {
  const t = useT().training.week
  if (setsDone > weeklyZone.max) return <ArrowUp role="img" aria-label={t.above(weeklyZone.max)} className="size-4 text-muted-foreground" />
  if (setsDone >= weeklyZone.min) return <CircleCheck role="img" aria-label={t.inZone} className="size-4 text-success" />
  return null
}
