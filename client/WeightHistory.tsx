import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { api } from './api.ts'
import { addDays, formatWeekdayShort } from './dates.ts'
import { LineChart } from './LineChart.tsx'
import type { Profile, Weights } from './nutrition-types.ts'
import { formatWeight, kgToShown, useUnits, weightUnit } from './units.ts'

const days = 90

/** Weigh-ins of the last 90 days with their 7-day average, and the recent weigh-ins as a table (with delete). */
export function WeightHistory({ today }: { today: string }) {
  const [weights, setWeights] = useState<Weights>()
  const [goalKg, setGoalKg] = useState<number | null>(null)
  const units = useUnits()
  const unit = weightUnit(units)

  function load() {
    api.get<Weights>(`/api/weights?from=${addDays(today, -(days - 1))}&to=${today}`).then(setWeights)
  }

  useEffect(load, [today])
  useEffect(() => {
    api.get<Profile | null>('/api/profile').then((profile) => setGoalKg(profile?.goalWeightKg ?? null), () => setGoalKg(null))
  }, [])

  async function remove(date: string) {
    await api.delete(`/api/weights/${date}`)
    load()
  }

  if (!weights) return null
  const recent = weights.weighIns.toReversed().slice(0, 14)
  const shown = (kg: number) => kgToShown(kg, units) // the chart in the unit shown
  const round = (kg: number) => Math.round(shown(kg) * 10) / 10
  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">Weight</h2>
        <CardDescription>
          Last {days} days. The line is the 7-day average the targets use
          {weights.withoutWater && ', the dashed one that average without the estimated creatine water (what the trend uses)'}
          {goalKg !== null && ', the horizontal dashed line your goal weight'}.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {weights.weighIns.length === 0 ? (
          <p className="text-muted-foreground">No weigh-ins yet. Weigh in on Today.</p>
        ) : (
          <>
            <LineChart
              label={`Weight (${unit})`}
              unit={unit}
              points={weights.weighIns.map((w) => ({ date: w.date, value: shown(w.kg) }))}
              line={weights.averages.map((a) => ({ date: a.date, value: round(a.kg) }))}
              legend={['Weigh-in', '7-day average']}
              fromZero={false}
              reference={goalKg === null ? undefined : { value: shown(goalKg), label: `Goal ${formatWeight(goalKg, units, { digits: 2 })}` }}
              extra={
                weights.withoutWater && {
                  points: weights.withoutWater.map((a) => ({ date: a.date, value: round(a.kg) })),
                  label: 'Without creatine water',
                }
              }
            />
            <table aria-label="Weigh-ins" className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="pb-1 font-normal">Date</th>
                  <th className="pb-1 font-normal">Weigh-in</th>
                  <th className="pb-1 font-normal">7-day avg.</th>
                  <th>
                    <span className="sr-only">Delete</span>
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
                          aria-label={`Delete weigh-in of ${formatWeekdayShort(w.date)}`}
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
