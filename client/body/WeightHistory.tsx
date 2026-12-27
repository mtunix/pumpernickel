import { CircleAlert, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from '../common/api.ts'
import { usePageData } from '../common/page-data.ts'
import { writes } from '../offline/writes.ts'
import { addDays, formatWeekdayShort } from '../common/dates.ts'
import { useT } from '../i18n/index.ts'
import { LineChart } from '../common/LineChart.tsx'
import type { Profile, Weights } from '../energy/nutrition-types.ts'
import { versionOn } from '../../shared/profile.ts'
import { formatWeight, kgToShown, useUnits, weightUnit } from '../common/units.ts'

const days = 90

/** Weigh-ins of the last 90 days with their 7-day average, and the recent weigh-ins as a table (with delete). */
export function WeightHistory({ today }: { today: string }) {
  const { common, history } = useT()
  const t = history.weight
  const loaded = usePageData<Weights>(`/api/weights?from=${addDays(today, -(days - 1))}&to=${today}`)
  const weights = loaded.data
  const versions = usePageData<Profile[]>('/api/profile/versions').data
  const goalKg = (versions && versionOn(versions, today)?.goalWeightKg) ?? null
  const units = useUnits()
  const unit = weightUnit(units)

  function remove(date: string) {
    void loaded.save(api.send(writes.weighIn({ date }, null)))
  }

  if (!weights) return null
  const recent = weights.weighIns.toReversed().slice(0, 14)
  const shown = (kg: number) => kgToShown(kg, units) // the chart in the unit shown
  const round = (kg: number) => Math.round(shown(kg) * 10) / 10
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>
          {t.description(days)}
          {weights.withoutWater && t.descriptionWater}
          {goalKg !== null && t.descriptionGoal}
          {t.descriptionEnd}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {loaded.error && (
          <Alert variant="destructive">
            <CircleAlert />
            <AlertDescription>{loaded.error}</AlertDescription>
          </Alert>
        )}
        {weights.weighIns.length === 0 ? (
          <p className="text-muted-foreground">{t.empty}</p>
        ) : (
          <>
            <LineChart
              label={t.chart(unit)}
              unit={unit}
              points={weights.weighIns.map((w) => ({ date: w.date, value: shown(w.kg) }))}
              line={weights.averages.map((a) => ({ date: a.date, value: round(a.kg) }))}
              legend={[t.weighIn, t.average]}
              fromZero={false}
              reference={goalKg === null ? undefined : { value: shown(goalKg), label: t.goal(formatWeight(goalKg, units, { digits: 2 })) }}
              extra={
                weights.withoutWater && {
                  points: weights.withoutWater.map((a) => ({ date: a.date, value: round(a.kg) })),
                  label: t.withoutWater,
                }
              }
            />
            <table aria-label={t.table} className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="pb-1 font-normal">{common.date}</th>
                  <th className="pb-1 font-normal">{t.weighIn}</th>
                  <th className="pb-1 font-normal">{t.averageShort}</th>
                  <th>
                    <span className="sr-only">{common.delete}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((w) => {
                  const average = weights.averages.find((a) => a.date === w.date)
                  return (
                    <tr key={w.date} className="border-t">
                      <td className="py-1 pr-3 whitespace-nowrap">{formatWeekdayShort(w.date)}</td>
                      <td className="py-1 pr-3 tabular-nums">{formatWeight(w.kg, units, { fixed: true })}</td>
                      <td className="py-1 pr-3 text-muted-foreground tabular-nums">{average && formatWeight(average.kg, units, { fixed: true })}</td>
                      <td className="py-1 text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          aria-label={t.deleteWeighIn(formatWeekdayShort(w.date))}
                          onClick={() => remove(w.date)}
                        >
                          <Trash2 />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )}
      </CardContent>
    </Card>
  )
}
