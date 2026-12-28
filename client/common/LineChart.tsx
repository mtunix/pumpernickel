import { useState } from 'react'
import { formatShortDay } from './dates.ts'
import { useT } from '../i18n/index.ts'
import { formatNumber } from './units.ts'

// Single-series line chart in SVG: 2px line, 8px dots with a surface ring, hairline grid,
// and a crosshair tooltip that snaps to the nearest date. The session table is its table view.
// With `line`, the points become loose dots (e.g. daily weigh-ins) and `line` is drawn as the line
// (e.g. their 7-day average), with a small legend. `fromZero={false}` fits the y axis to the values.
// `reference` adds a dashed horizontal line with a label (e.g. the goal weight); the axis includes it.
// `error` draws error bars of ± that much around each dot (e.g. a method's typical error), with a legend; the axis includes them.
// `extra` adds a second, dashed line with its own legend entry (e.g. the 7-day average without creatine water).
// `markers` draw a dotted vertical line with a label at a date (e.g. a harder setting from then on); `notes` add a line
// to the tooltip per date (e.g. the setting of that session).
// `range` shades from low to high around each dot (e.g. the range of the bands a set was done with, the dot their
// middle), with a legend; the axis includes it.
// `upsideDown` puts low values at the top, where less is better (e.g. the help of the bands in assisted pull-ups).
// `rows` names rows from the bottom up in place of an axis of numbers, one for each whole number from 1 (the steps of a
// skill: 2 to 3 is the second row), and says a dot's value in words.
// A finger held on the chart reads the tooltip: a long press selects no axis text and opens no callout or context menu.

const width = 340
const height = 170
const margin = { top: 12, right: 14, bottom: 22, left: 34 }
const day = 24 * 60 * 60 * 1000

type Point = { date: string; value: number }

/** Round tick step: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(rough: number) {
  const power = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? rough
}

/**
 * Ticks from 0, or from just below the values when fromZero is off: 4, or 5 when the values need it. The axis spans
 * at least minSpan, so nearly equal values don't look like a big swing (2469 and 2471 kcal on a 2-kcal axis).
 */
export function ticksFor(values: number[], fromZero: boolean, minSpan = 1) {
  const low = fromZero ? 0 : Math.min(...values)
  const high = Math.max(...values)
  const step = niceStep(Math.max(high - low, minSpan) / 3)
  const first = Math.floor(low / step) * step
  const ticks = [first, first + step, first + step * 2, first + step * 3]
  if (ticks[3] < high) ticks.push(first + step * 4)
  return ticks
}

export const tickLabel = (tick: number) => formatNumber(tick, { digits: 2 })

export function LineChart(props: {
  label: string
  unit: string
  points: Point[]
  line?: Point[]
  fromZero?: boolean
  legend?: [string, string]
  reference?: { value: number; label: string }
  error?: { value: number; label: string }
  extra?: { points: Point[]; label: string }
  markers?: { date: string; label: string }[]
  notes?: Record<string, string>
  range?: { points: { date: string; low: number; high: number }[]; label: string }
  upsideDown?: boolean
  rows?: { names: string[]; textOf: (value: number) => string }
}) {
  const t = useT().history.chart
  const [hovered, setHovered] = useState<string>()
  const line = props.line ?? props.points
  const dots = props.points
  const extra = props.extra?.points ?? []
  const range = props.range?.points ?? []
  const dates = [...new Set([...dots, ...line, ...extra].map((point) => point.date))].sort()
  const firstTime = Date.parse(dates[0])
  const span = Math.max(Date.parse(dates[dates.length - 1]) - firstTime, day)
  const error = props.error?.value ?? 0
  const values = [
    ...[...dots, ...line, ...extra].flatMap((point) => [point.value - error, point.value + error]),
    ...range.flatMap((point) => [point.low, point.high]),
  ]
  const { rows } = props
  const ticks = rows
    ? [1, ...rows.names.map((_, i) => i + 2)] // the lines between them
    : ticksFor(props.reference ? [...values, props.reference.value] : values, props.fromZero ?? true)
  const bottom = ticks[0]
  const top = ticks[ticks.length - 1]

  const plotWidth = width - margin.left - margin.right
  const plotHeight = height - margin.top - margin.bottom
  const x = (date: string) => (dates.length === 1 ? margin.left + plotWidth / 2 : margin.left + ((Date.parse(date) - firstTime) / span) * plotWidth)
  const y = (value: number) => {
    const share = (value - bottom) / (top - bottom)
    return margin.top + (props.upsideDown ? share : 1 - share) * plotHeight
  }

  function nearest(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const pointerX = ((event.clientX - box.left) / box.width) * width
    let best = dates[0]
    for (const date of dates) if (Math.abs(x(date) - pointerX) < Math.abs(x(best) - pointerX)) best = date
    setHovered(best)
  }

  const separate = props.line !== undefined
  // A year of sessions on one line: dots of full size would cover each other, and the line with them.
  const crowded = !!rows && dots.length * 8 > plotWidth
  const hoveredDot = dots.find((point) => point.date === hovered)
  const hoveredLine = separate ? line.find((point) => point.date === hovered) : undefined
  const hoveredExtra = extra.find((point) => point.date === hovered)
  const hoveredRange = range.find((point) => point.date === hovered)
  const format = (value: number) => `${formatNumber(value)} ${props.unit}`
  const rangeText = (point: { low: number; high: number }) => `${[...new Set([point.low, point.high].map((end) => formatNumber(end)))].join('–')} ${props.unit}`
  const exact = (value: number) => formatNumber(value, { digits: 2 }) // a dot as measured (converted ones to 2 decimals)
  return (
    <figure className="relative m-0 select-none [-webkit-touch-callout:none]">
      <figcaption className="mb-1 text-sm font-medium">{props.label}</figcaption>
      {separate && props.legend && (
        <div className="mb-1 flex flex-wrap gap-x-4 gap-y-1 text-xs whitespace-nowrap text-muted-foreground">
          {props.legend[0] && (
            <span className="flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-primary/45" /> {props.legend[0]}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-primary" /> {props.legend[1]}
          </span>
          {props.extra && (
            <span className="flex items-center gap-1.5">
              <svg viewBox="0 0 16 2" className="h-0.5 w-4 stroke-primary/70" aria-hidden>
                <line x1="0" x2="16" y1="1" y2="1" strokeWidth={2} strokeDasharray="3 2" />
              </svg>{' '}
              {props.extra.label}
            </span>
          )}
        </div>
      )}
      {props.error && (
        <div className="mb-1 flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <svg viewBox="0 0 8 12" className="h-3 w-2 stroke-primary/50" strokeWidth={1.5} aria-hidden>
              <path d="M1 1h6M4 1v10M1 11h6" fill="none" />
            </svg>{' '}
            ± {formatNumber(props.error.value)} {props.unit}: {props.error.label}
          </span>
        </div>
      )}
      {props.range && (
        <div className="mb-1 flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-2 rounded-sm bg-primary/20" aria-hidden /> {props.range.label}
          </span>
        </div>
      )}
      <svg
        role="img"
        aria-label={props.label}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full touch-pan-y"
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setHovered(undefined)}
        onContextMenu={(event) => event.preventDefault()}
      >
        {ticks.map((tick, i) => (
          <g key={tick}>
            <line
              x1={margin.left}
              x2={width - margin.right}
              y1={y(tick)}
              y2={y(tick)}
              className={i === 0 ? 'stroke-border' : 'stroke-border/60'}
              strokeWidth={1}
            />
            {(!rows || i < rows.names.length) && (
              <text x={margin.left - (rows ? 9 : 6)} y={y(rows ? tick + 0.5 : tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px]">
                {rows ? rows.names[i] : tickLabel(tick)}
              </text>
            )}
          </g>
        ))}
        <text x={x(dates[0])} y={height - 6} textAnchor="start" className="fill-muted-foreground text-[10px]">
          {formatShortDay(dates[0])}
        </text>
        {dates.length > 1 && (
          <text x={x(dates[dates.length - 1])} y={height - 6} textAnchor="end" className="fill-muted-foreground text-[10px]">
            {formatShortDay(dates[dates.length - 1])}
          </text>
        )}
        {props.reference && (
          <g aria-label={props.reference.label}>
            <line
              x1={margin.left}
              x2={width - margin.right}
              y1={y(props.reference.value)}
              y2={y(props.reference.value)}
              className="stroke-muted-foreground"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
            <text x={width - margin.right} y={y(props.reference.value) - 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {props.reference.label}
            </text>
          </g>
        )}
        {props.markers?.map((marker) => (
          <g key={marker.date} aria-label={t.markerFrom(marker.label, formatShortDay(marker.date))}>
            <line
              x1={x(marker.date)}
              x2={x(marker.date)}
              y1={margin.top}
              y2={margin.top + plotHeight}
              className="stroke-muted-foreground/70"
              strokeWidth={1}
              strokeDasharray="2 3"
            />
            <text
              x={x(marker.date) + (x(marker.date) > width / 2 ? -3 : 3)}
              y={margin.top + plotHeight - 4}
              textAnchor={x(marker.date) > width / 2 ? 'end' : 'start'}
              className="fill-muted-foreground text-[10px]"
            >
              {marker.label}
            </text>
          </g>
        ))}
        {hovered !== undefined && (
          <line x1={x(hovered)} x2={x(hovered)} y1={margin.top} y2={margin.top + plotHeight} className="stroke-muted-foreground/50" strokeWidth={1} />
        )}
        {range.length > 1 && (
          <polygon
            points={[
              ...range.map((point) => `${x(point.date)},${y(point.high)}`),
              ...[...range].reverse().map((point) => `${x(point.date)},${y(point.low)}`),
            ].join(' ')}
            className="fill-primary/10"
          />
        )}
        {range.map((point) => (
          <line
            key={point.date}
            aria-label={t.rangeOn(props.range!.label, rangeText(point), formatShortDay(point.date))}
            x1={x(point.date)}
            x2={x(point.date)}
            y1={y(point.high)}
            y2={y(point.low)}
            className="stroke-primary/25"
            strokeWidth={6}
            strokeLinecap="round"
          />
        ))}
        {props.error &&
          dots.map((point) => (
            <path
              key={point.date}
              d={`M${x(point.date) - 3},${y(point.value + error)}h6M${x(point.date)},${y(point.value + error)}V${y(point.value - error)}M${x(point.date) - 3},${y(point.value - error)}h6`}
              fill="none"
              className="stroke-primary/50"
              strokeWidth={1.5}
            />
          ))}
        {separate &&
          dots.map((point) => (
            <circle
              key={point.date}
              cx={x(point.date)}
              cy={y(point.value)}
              r={hovered === point.date ? 4.5 : 3.5}
              className="fill-primary/45 stroke-card"
              strokeWidth={1.5}
            />
          ))}
        {extra.length > 0 && (
          <polyline
            points={extra.map((point) => `${x(point.date)},${y(point.value)}`).join(' ')}
            fill="none"
            className="stroke-primary/70"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            strokeLinejoin="round"
          />
        )}
        <polyline
          points={line.map((point) => `${x(point.date)},${y(point.value)}`).join(' ')}
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {!separate &&
          dots.map((point) => (
            <circle
              key={point.date}
              cx={x(point.date)}
              cy={y(point.value)}
              r={hovered === point.date ? 5 : crowded ? 1.5 : 4}
              className="fill-primary stroke-card"
              strokeWidth={crowded && hovered !== point.date ? 0 : 2}
            />
          ))}
      </svg>
      {hovered && (hoveredDot || hoveredLine) && (
        <div
          className="pointer-events-none absolute top-6 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
          style={{
            left: `${(x(hovered) / width) * 100}%`,
            transform: `translateX(${x(hovered) > width / 2 ? '-105%' : '5%'})`,
          }}
        >
          {hoveredDot && (
            <div className="font-semibold">
              {rows
                ? rows.textOf(hoveredDot.value)
                : separate
                  ? format(hoveredDot.value)
                  : props.error
                    ? `${exact(hoveredDot.value)} ± ${formatNumber(error)} ${props.unit}`
                    : `${exact(hoveredDot.value)} ${props.unit}`}
            </div>
          )}
          {hoveredLine && props.legend && (
            <div>
              {props.legend[1]}: {format(hoveredLine.value)}
            </div>
          )}
          {hoveredRange && props.range && (
            <div className="text-muted-foreground">
              {props.range.label}: {rangeText(hoveredRange)}
            </div>
          )}
          {hoveredExtra && props.extra && (
            <div className="text-muted-foreground">
              {props.extra.label}: {format(hoveredExtra.value)}
            </div>
          )}
          {props.notes?.[hovered] && <div className="text-muted-foreground">{props.notes[hovered]}</div>}
          <div className="text-muted-foreground">{formatShortDay(hovered)}</div>
        </div>
      )}
    </figure>
  )
}
