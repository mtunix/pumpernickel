import { useState } from 'react'
import { formatShortDay } from './dates.ts'

// Single-series line chart in SVG: 2px line, 8px dots with a surface ring, hairline grid,
// and a crosshair tooltip that snaps to the nearest session. The session table is its table view.

const width = 340
const height = 170
const margin = { top: 12, right: 14, bottom: 22, left: 30 }
const day = 24 * 60 * 60 * 1000

/** Round tick step: 1, 2, 2.5 or 5 times a power of ten. */
function niceStep(rough: number) {
  const power = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? rough
}

export function LineChart(props: { label: string; unit: string; points: { date: string; value: number }[] }) {
  const [hovered, setHovered] = useState<number>()
  const times = props.points.map((point) => Date.parse(point.date))
  const firstTime = Math.min(...times)
  const span = Math.max(Math.max(...times) - firstTime, day)
  const step = niceStep(Math.max(...props.points.map((point) => point.value), 1) / 3)
  const ticks = [0, step, step * 2, step * 3]
  const top = ticks[3]

  const plotWidth = width - margin.left - margin.right
  const plotHeight = height - margin.top - margin.bottom
  const x = (time: number) =>
    props.points.length === 1 ? margin.left + plotWidth / 2 : margin.left + ((time - firstTime) / span) * plotWidth
  const y = (value: number) => margin.top + plotHeight - (value / top) * plotHeight
  const xs = times.map(x)

  function nearest(event: React.PointerEvent<SVGSVGElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const pointerX = ((event.clientX - box.left) / box.width) * width
    let best = 0
    xs.forEach((pointX, i) => {
      if (Math.abs(pointX - pointerX) < Math.abs(xs[best] - pointerX)) best = i
    })
    setHovered(best)
  }

  const hoveredPoint = hovered === undefined ? undefined : props.points[hovered]
  return (
    <figure className="relative m-0">
      <figcaption className="mb-1 text-sm font-medium">{props.label}</figcaption>
      <svg
        role="img"
        aria-label={props.label}
        viewBox={`0 0 ${width} ${height}`}
        className="w-full touch-pan-y"
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setHovered(undefined)}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={margin.left}
              x2={width - margin.right}
              y1={y(tick)}
              y2={y(tick)}
              className={tick === 0 ? 'stroke-border' : 'stroke-border/60'}
              strokeWidth={1}
            />
            <text x={margin.left - 6} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px]">
              {tick}
            </text>
          </g>
        ))}
        <text x={xs[0]} y={height - 6} textAnchor="start" className="fill-muted-foreground text-[10px]">
          {formatShortDay(props.points[0].date)}
        </text>
        {props.points.length > 1 && (
          <text x={xs[xs.length - 1]} y={height - 6} textAnchor="end" className="fill-muted-foreground text-[10px]">
            {formatShortDay(props.points[props.points.length - 1].date)}
          </text>
        )}
        {hovered !== undefined && (
          <line x1={xs[hovered]} x2={xs[hovered]} y1={margin.top} y2={margin.top + plotHeight} className="stroke-muted-foreground/50" strokeWidth={1} />
        )}
        <polyline
          points={props.points.map((point, i) => `${xs[i]},${y(point.value)}`).join(' ')}
          fill="none"
          className="stroke-primary"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {props.points.map((point, i) => (
          <circle
            key={point.date}
            cx={xs[i]}
            cy={y(point.value)}
            r={hovered === i ? 5 : 4}
            className="fill-primary stroke-card"
            strokeWidth={2}
          />
        ))}
      </svg>
      {hoveredPoint && (
        <div
          className="pointer-events-none absolute top-6 rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
          style={{
            left: `${(xs[hovered!] / width) * 100}%`,
            transform: `translateX(${xs[hovered!] > width / 2 ? '-105%' : '5%'})`,
          }}
        >
          <div className="font-semibold">
            {hoveredPoint.value} {props.unit}
          </div>
          <div className="text-muted-foreground">{formatShortDay(hoveredPoint.date)}</div>
        </div>
      )}
    </figure>
  )
}
