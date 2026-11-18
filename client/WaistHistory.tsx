import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { addDays } from './dates.ts'
import { LineChart } from './LineChart.tsx'

const days = 180 // measured about weekly, so a longer window than the weight

type Row = { date: string; cm: number; neckCm: number | null; bodyFatPct: number | null }

/**
 * Waist measurements of the last 180 days as a line, next to the weight chart, and the Navy body fat once a neck is
 * measured too. Hidden until there is one.
 */
export function WaistHistory({ today }: { today: string }) {
  const [rows, setRows] = useState<Row[]>([])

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
          (an estimate, a few % off either way, but its trend is useful).
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <LineChart label="Waist (cm)" unit="cm" points={rows.map((row) => ({ date: row.date, value: row.cm }))} fromZero={false} />
        {bodyFat.length > 0 && <LineChart label="Body fat, Navy method (%)" unit="%" points={bodyFat} fromZero={false} />}
      </CardContent>
    </Card>
  )
}
