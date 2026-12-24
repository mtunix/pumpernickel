// The bouldering of History (client/history/HistoryPage.tsx): a gym's pyramid, the boulders topped per colour. The sums
// are shared/training/climbs.ts's; the records are in RecordsCard.tsx, each session's hardest colour in its table.
import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader } from '@/components/ui/card'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { type DatedClimbs, type Gym, pyramid } from '../../shared/training/climbs.ts'
import { addDays } from '../common/dates.ts'
import { usePageData } from '../common/page-data.ts'
import { useT } from '../i18n/index.ts'
import { colourLabel, swatchFills } from './gyms.ts'
import { Swatch } from './Swatch.tsx'

/** The weeks to choose from, up to today. */
const periods = [4, 12]

/** Shown once something was climbed; starts with the gym of the last session. */
export function ClimbHistory({ today }: { today: string }) {
  const t = useT().history.climbs
  const climbs = usePageData<DatedClimbs[]>('/api/climbs').data ?? []
  const gyms = usePageData<Gym[]>('/api/gyms').data ?? []
  const [weeks, setWeeks] = useState(periods[0])
  const [picked, setPicked] = useState<number>()

  const climbedIn = gyms.filter((gym) => gym.colours.some((colour) => climbs.some((row) => row.colourId === colour.id)))
  const last = climbs.at(-1)
  const gym = climbedIn.find(({ id }) => id === picked) ?? climbedIn.find((gym) => gym.colours.some((colour) => colour.id === last?.colourId))
  if (!gym) return null
  const steps = pyramid(climbs, gym, addDays(today, 1 - 7 * weeks))
  const most = Math.max(...steps.map((step) => step.topped), 1)

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading text-base font-semibold">{t.title}</h2>
        <CardDescription>{t.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          {climbedIn.length > 1 ? (
            <NativeSelect className="min-w-0" aria-label={t.gym} value={gym.id} onChange={(e) => setPicked(Number(e.target.value))}>
              {climbedIn.map(({ id, name }) => (
                <NativeSelectOption key={id} value={id}>
                  {name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          ) : (
            <span className="truncate text-sm">{gym.name}</span>
          )}
          <div role="group" aria-label={t.period} className="flex shrink-0 rounded-md border p-0.5 text-xs">
            {periods.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={weeks === value}
                className={cn('rounded px-2 py-1', weeks === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                onClick={() => setWeeks(value)}
              >
                {t.weeks(value)}
              </button>
            ))}
          </div>
        </div>
        <table aria-label={t.table(gym.name)} className="w-full border-separate border-spacing-y-1 text-sm">
          <thead className="sr-only">
            <tr>
              <th scope="col">{t.colour}</th>
              <th scope="col">{t.topped}</th>
            </tr>
          </thead>
          <tbody>
            {steps.map(({ colour, topped, flashes }) => (
              <tr key={colour.id}>
                <th scope="row" className="w-28 max-w-28 pr-2 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <Swatch fill={swatchFills[colour.swatch]} />
                    <span className="truncate">{colourLabel(colour, gym.colours)}</span>
                  </span>
                </th>
                <td title={t.step(topped, flashes)}>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    {/* (The number needs its room beside the longest bar.) */}
                    {topped > 0 && (
                      <span aria-hidden="true" className="h-4 min-w-1 rounded-r bg-primary" style={{ width: `calc((100% - 6.5rem) * ${topped / most})` }} />
                    )}
                    <span className={cn('text-xs tabular-nums', topped === 0 && 'text-muted-foreground')}>{t.step(topped, flashes)}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
