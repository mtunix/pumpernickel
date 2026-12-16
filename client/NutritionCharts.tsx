import { useState } from 'react'
import { formatShortDay, formatWeekdayShort } from './dates.ts'
import { formatKcal, phaseLabel, type DietPhase, type HistoryDay, type NutritionHistory } from './history-types.ts'
import { getT, useT } from './i18n/index.ts'
import { ticksFor } from './LineChart.tsx'
import { formatNumber } from './units.ts'

// SVG charts of the nutrition history, in the style of LineChart: hairline grid, 2px lines, thin columns with a
// 4px rounded top and a 2px gap, a crosshair tooltip on the nearest date (held with a finger like LineChart's, no text
// selection), and a table view next to each chart.
// Eaten kcal use the emerald zone ramp (complete days in the zone step, days not marked complete one step lighter),
// targets and the formula are the neutral ink, diet phases are shaded bands with their name.

const width = 340
const height = 200
const margin = { top: 24, right: 8, bottom: 22, left: 32 }
const plotWidth = width - margin.left - margin.right
const plotHeight = height - margin.top - margin.bottom
const day = 24 * 60 * 60 * 1000

const kcalTick = (tick: number) =>
  tick >= 1000 ? getT().history.kcalChart.thousands(formatNumber(tick / 1000, { digits: 1 })) : formatNumber(tick, { digits: 0 })

/** Column with a rounded top (4px, less on thin columns) and a square base. */
function columnPath(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

function Grid(props: { ticks: number[]; y: (value: number) => number }) {
  return props.ticks.map((tick, i) => (
    <g key={tick}>
      <line
        x1={margin.left}
        x2={width - margin.right}
        y1={props.y(tick)}
        y2={props.y(tick)}
        className={i === 0 ? 'stroke-border' : 'stroke-border/60'}
        strokeWidth={1}
      />
      <text x={margin.left - 6} y={props.y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px]">
        {kcalTick(tick)}
      </text>
    </g>
  ))
}

/** Phases within first..last as bands (every other one shaded) with their name when there is room. */
function PhaseBands(props: { phases: DietPhase[]; first: string; last: string; x: (date: string) => number; slot: number }) {
  if (props.phases.length === 0) return null
  const inRange = props.phases
    .map((phase, i) => ({ phase, i, start: i === 0 || phase.from < props.first ? props.first : phase.from, end: phase.to ?? props.last }))
    .filter((band) => band.start <= props.last && band.end >= props.first)
  return inRange.map(({ phase, i, start, end }) => {
    const x1 = props.x(start)
    const x2 = props.x(end < props.last ? end : props.last) + props.slot
    return (
      <g key={phase.from}>
        {i % 2 === 1 && <rect x={x1} y={margin.top} width={x2 - x1} height={plotHeight} className="fill-muted" />}
        {start > props.first && (
          <line x1={x1} x2={x1} y1={margin.top - 14} y2={margin.top + plotHeight} className="stroke-muted-foreground/50" strokeWidth={1} />
        )}
        {x2 - x1 > 60 && (
          <text x={x1 + 3} y={margin.top - 6} className="fill-muted-foreground text-[10px]">
            {phaseLabel(phase)}
          </text>
        )}
      </g>
    )
  })
}

function Tooltip(props: { x: number; children: React.ReactNode }) {
  return (
    <div
      className="pointer-events-none absolute top-8 z-10 rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
      style={{ left: `${(props.x / width) * 100}%`, transform: `translateX(${props.x > width / 2 ? '-105%' : '5%'})` }}
    >
      {props.children}
    </div>
  )
}

export function LegendItem(props: { swatch: 'zone-in' | 'zone-low' | 'line' | 'muted-line' | 'dot'; label: string }) {
  const swatch = {
    'zone-in': <span className="size-2.5 rounded-sm bg-(--zone-in)" />,
    'zone-low': <span className="size-2.5 rounded-sm bg-(--zone-low)" />,
    line: <span className="h-0.5 w-4 rounded-full bg-foreground/80" />,
    'muted-line': <span className="h-0.5 w-4 rounded-full bg-muted-foreground" />,
    dot: <span className="size-1.5 rounded-full border border-muted-foreground" />,
  }[props.swatch]
  return (
    <span className="flex items-center gap-1.5">
      {swatch} {props.label}
    </span>
  )
}

export function dayState(d: HistoryDay) {
  const t = getT().history.days
  return !d.logged ? t.nothingLogged : d.complete ? t.complete : t.notMarkedComplete
}

/** kcal eaten per day as columns, that day's target as a step line, unlogged days as rings under the axis. */
export function DailyKcalChart({ days, phases }: { days: HistoryDay[]; phases: DietPhase[] }) {
  const t = useT().history.kcalChart
  const [hovered, setHovered] = useState<number>()
  const values = days.flatMap((d) => [d.eaten.kcal, ...(d.targets ? [d.targets.kcal] : [])])
  const ticks = ticksFor(values.length ? values : [0], true, 1500) // nothing logged, no target yet: 0–1.5k, not 0–1.5 kcal
  const top = ticks[ticks.length - 1]
  const y = (value: number) => margin.top + plotHeight - (value / top) * plotHeight
  const slot = plotWidth / days.length
  const gap = slot > 4 ? 2 : 1
  const barWidth = Math.max(1, Math.min(24, slot - gap))
  const xOf = (i: number) => margin.left + i * slot
  const index = new Map(days.map((d, i) => [d.date, i]))
  const x = (date: string) => xOf(index.get(date) ?? 0)

  let target = ''
  days.forEach((d, i) => {
    if (!d.targets) return
    const start = `${xOf(i)},${y(d.targets.kcal)}`
    target += `${i > 0 && days[i - 1].targets ? 'L' : 'M'}${start} L${xOf(i) + slot},${y(d.targets.kcal)} `
  })

  function nearest(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const pointerX = ((event.clientX - box.left) / box.width) * width
    setHovered(Math.max(0, Math.min(days.length - 1, Math.floor((pointerX - margin.left) / slot))))
  }

  const shown = hovered === undefined ? undefined : days[hovered]
  return (
    <figure className="relative m-0 select-none [-webkit-touch-callout:none]">
      <figcaption className="mb-1 text-sm font-medium">{t.title}</figcaption>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <LegendItem swatch="zone-in" label={t.eaten} />
        <LegendItem swatch="zone-low" label={t.notMarkedComplete} />
        <LegendItem swatch="line" label={t.target} />
        <LegendItem swatch="dot" label={t.nothingLogged} />
      </div>
      <svg
        role="img"
        aria-label={t.label}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full touch-pan-y"
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setHovered(undefined)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <PhaseBands phases={phases} first={days[0].date} last={days[days.length - 1].date} x={x} slot={slot} />
        <Grid ticks={ticks} y={y} />
        {hovered !== undefined && <rect x={xOf(hovered)} y={margin.top} width={slot} height={plotHeight} className="fill-foreground/8" />}
        {days.map((d, i) =>
          d.logged && d.eaten.kcal > 0 ? (
            <path
              key={d.date}
              d={columnPath(xOf(i) + (slot - barWidth) / 2, y(d.eaten.kcal), barWidth, margin.top + plotHeight - y(d.eaten.kcal))}
              className={d.complete ? 'fill-(--zone-in)' : 'fill-(--zone-low)'}
            />
          ) : (
            !d.logged && (
              <circle
                key={d.date}
                cx={xOf(i) + slot / 2}
                cy={margin.top + plotHeight + 5}
                r={Math.min(2, slot / 3)}
                className="fill-none stroke-muted-foreground"
                strokeWidth={1}
              />
            )
          ),
        )}
        <path d={target} fill="none" className="stroke-foreground/80" strokeWidth={2} strokeLinejoin="round" />
        <text x={margin.left} y={height - 4} textAnchor="start" className="fill-muted-foreground text-[10px]">
          {formatShortDay(days[0].date)}
        </text>
        <text x={width - margin.right} y={height - 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
          {formatShortDay(days[days.length - 1].date)}
        </text>
      </svg>
      {shown && hovered !== undefined && (
        <Tooltip x={xOf(hovered) + slot / 2}>
          <div className="font-semibold">
            {formatKcal(shown.eaten.kcal)} kcal{shown.targets && <span className="font-normal">{t.ofTarget(formatKcal(shown.targets.kcal))}</span>}
          </div>
          {shown.logged && <div>{t.protein(formatNumber(shown.eaten.protein))}</div>}
          <div className="text-muted-foreground">
            {formatWeekdayShort(shown.date)} · {dayState(shown)}
          </div>
        </Tooltip>
      )}
    </figure>
  )
}

/** The adaptive estimate at the end of each week as a line with dots, next to the formula base (BMR × PAL). */
export function TdeeChart({ weeks }: { weeks: NutritionHistory['weeks'] }) {
  const t = useT().history.tdeeChart
  const [hovered, setHovered] = useState<number>()
  const estimates = weeks.map((w) => w.adaptive.tdee)
  const formula = weeks.map((w) => w.formulaBase)
  const values = [...estimates, ...formula].filter((v) => v !== null)
  if (values.length === 0) return null
  const ticks = ticksFor(values, false, 300) // kcal: a few kcal of difference stay a flat line
  const bottom = ticks[0]
  const top = ticks[ticks.length - 1]
  const y = (value: number) => margin.top + plotHeight - ((value - bottom) / (top - bottom)) * plotHeight
  const firstTime = Date.parse(weeks[0].adaptive.to)
  const span = Math.max(Date.parse(weeks[weeks.length - 1].adaptive.to) - firstTime, day)
  const x = (i: number) =>
    weeks.length === 1 ? margin.left + plotWidth / 2 : margin.left + ((Date.parse(weeks[i].adaptive.to) - firstTime) / span) * plotWidth

  /** A path through the values, broken where one is missing. */
  const line = (series: (number | null)[]) =>
    series.map((value, i) => (value === null ? '' : `${i > 0 && series[i - 1] !== null ? 'L' : 'M'}${x(i)},${y(value)}`)).join(' ')

  function nearest(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const pointerX = ((event.clientX - box.left) / box.width) * width
    let best = 0
    weeks.forEach((_, i) => {
      if (Math.abs(x(i) - pointerX) < Math.abs(x(best) - pointerX)) best = i
    })
    setHovered(best)
  }

  const shown = hovered === undefined ? undefined : weeks[hovered]
  return (
    <figure className="relative m-0 select-none [-webkit-touch-callout:none]">
      <figcaption className="sr-only">{t.label}</figcaption>
      <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <LegendItem swatch="zone-in" label={t.estimateLegend} />
        <LegendItem swatch="muted-line" label={t.formulaLegend} />
      </div>
      <svg
        role="img"
        aria-label={t.label}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full touch-pan-y"
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setHovered(undefined)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <g>
          <Grid ticks={ticks} y={y} />
          {hovered !== undefined && (
            <line x1={x(hovered)} x2={x(hovered)} y1={margin.top} y2={margin.top + plotHeight} className="stroke-muted-foreground/50" strokeWidth={1} />
          )}
          <path d={line(formula)} fill="none" className="stroke-muted-foreground" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          <path d={line(estimates)} fill="none" className="stroke-(--zone-in)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {estimates.map(
            (value, i) =>
              value !== null && (
                <circle key={i} cx={x(i)} cy={y(value)} r={hovered === i ? 5 : 4} className="fill-(--zone-in) stroke-card" strokeWidth={2} />
              ),
          )}
          <text x={x(0)} y={height - 4} textAnchor={weeks.length === 1 ? 'middle' : 'start'} className="fill-muted-foreground text-[10px]">
            {formatShortDay(weeks[0].adaptive.to)}
          </text>
          {weeks.length > 1 && (
            <text x={x(weeks.length - 1)} y={height - 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {formatShortDay(weeks[weeks.length - 1].adaptive.to)}
            </text>
          )}
        </g>
      </svg>
      {shown && hovered !== undefined && (
        <Tooltip x={x(hovered)}>
          <div className="font-semibold">
            {shown.adaptive.tdee === null ? t.noEstimate : t.estimate(formatKcal(shown.adaptive.tdee))}
          </div>
          {shown.formulaBase !== null && <div>{t.formula(formatKcal(shown.formulaBase))}</div>}
          <div className="text-muted-foreground">{t.window(formatShortDay(shown.adaptive.to))}</div>
        </Tooltip>
      )}
    </figure>
  )
}
