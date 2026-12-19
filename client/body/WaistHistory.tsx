import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { usePageData } from '../common/page-data.ts'
import { addDays } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { LineChart } from '../common/LineChart.tsx'
import { cmToShown, lengthUnit, useUnits } from '../common/units.ts'
import type { WaistRow } from './body-types.ts'

const days = 180 // measured about weekly, so a longer window than the weight
// Standard error of estimate of the Navy equation for men against underwater weighing (Hodgdon & Beckett 1984).
const navyErrorPct = 3.5

/**
 * Waist measurements of the last 180 days as a line, next to the weight chart, and the Navy body fat once a neck is
 * measured too, with error bars of the method's typical error. Hidden until there is one.
 */
export function WaistHistory({ today }: { today: string }) {
  const t = useT().history.waist
  const rows = usePageData<WaistRow[]>(`/api/waist?from=${addDays(today, -(days - 1))}&to=${today}`).data ?? []
  const units = useUnits()
  const unit = lengthUnit(units)

  if (!rows.length) return null
  const bodyFat = rows.flatMap((row) => (row.bodyFatPct === null ? [] : [{ date: row.date, value: row.bodyFatPct }]))
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description(days)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <LineChart label={t.chart(unit)} unit={unit} points={rows.map((row) => ({ date: row.date, value: cmToShown(row.cm, units) }))} fromZero={false} />
        {bodyFat.length > 0 && (
          <LineChart label={t.bodyFat} unit="%" points={bodyFat} fromZero={false} error={{ value: navyErrorPct, label: t.typicalError }} />
        )}
      </CardContent>
    </Card>
  )
}
