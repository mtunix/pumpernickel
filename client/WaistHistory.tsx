import { useEffect, useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { addDays } from './dates.ts'
import { LineChart } from './LineChart.tsx'

const days = 180 // measured about weekly, so a longer window than the weight

/** Waist measurements of the last 180 days as a line, next to the weight chart. Hidden until there is one. */
export function WaistHistory({ today }: { today: string }) {
  const [rows, setRows] = useState<{ date: string; cm: number }[]>([])

  useEffect(() => {
    api.get<{ date: string; cm: number }[]>(`/api/waist?from=${addDays(today, -(days - 1))}&to=${today}`).then(setRows, () => {})
  }, [today])

  if (!rows.length) return null
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Waist</h2>
        <CardDescription>Last {days} days. Enter it on Today, below the weigh-in.</CardDescription>
      </CardHeader>
      <CardContent>
        <LineChart label="Waist (cm)" unit="cm" points={rows.map((row) => ({ date: row.date, value: row.cm }))} fromZero={false} />
      </CardContent>
    </Card>
  )
}
