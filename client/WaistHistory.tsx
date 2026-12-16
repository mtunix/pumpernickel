import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { addDays } from './dates.ts'
import { LineChart } from './LineChart.tsx'
import { cmToShown, lengthUnit, useUnits } from './units.ts'

const days = 180 // measured about weekly, so a longer window than the weight
// Standard error of estimate of the Navy equation for men against underwater weighing (Hodgdon & Beckett 1984).
const navyErrorPct = 3.5

type Row = { date: string; cm: number; neckCm: number | null; bodyFatPct: number | null }

/**
 * Waist measurements of the last 180 days as a line, next to the weight chart, and the Navy body fat once a neck is
 * measured too, with error bars of the method's typical error. Hidden until there is one.
 */
export function WaistHistory({ today }: { today: string }) {
  const [rows, setRows] = useState<Row[]>([])
  const units = useUnits()
  const unit = lengthUnit(units)

  useEffect(() => {
    api.get<Row[]>(`/api/waist?from=${addDays(today, -(days - 1))}&to=${today}`).then(setRows, () => {})
  }, [today])

  if (!rows.length) return null
  const bodyFat = rows.flatMap((row) => (row.bodyFatPct === null ? [] : [{ date: row.date, value: row.bodyFatPct }]))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Waist</h2>
        <CardDescription>
          Last {days} days. Enter it on Today, below the weigh-in; with the neck it gives body fat by the US Navy method
          (an estimate: the bars show its typical error, but for one person it is mostly a steady offset, so the trend is
          useful).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <LineChart label={`Waist (${unit})`} unit={unit} points={rows.map((row) => ({ date: row.date, value: cmToShown(row.cm, units) }))} fromZero={false} />
        {bodyFat.length > 0 && (
          <LineChart
            label="Body fat, Navy method (%)"
            unit="%"
            points={bodyFat}
            fromZero={false}
            error={{ value: navyErrorPct, label: 'typical error of the method' }}
          />
        )}
      </CardContent>
    </Card>
  )
}
