// What was climbed in a session, on its card (EntryCard.tsx): a row per colour of a gym with how many boulders were
// flashed, sent and only tried. What the rows hold is shared/training/climbs.ts's; the server checks it again.
import { useState } from 'react'
import { Minus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { cn } from '@/lib/utils'
import { type ClimbedBefore, type ClimbKind, climbKinds, type Climbs, type Gym, maxClimbs } from '../../../shared/training/climbs.ts'
import { navigate } from '../../app/router.ts'
import { useT } from '../../i18n/index.ts'
import { colourLabel, gymsOffered, gymShown, swatchFills } from '../gyms.ts'
import { Swatch } from '../Swatch.tsx'

/** To the form for a gym (Exercises, Gyms), from the top of that page. */
function setUpGym() {
  navigate({ tab: 'more', page: 'exercises', exercisesTab: 'gyms', addGym: true })
  window.scrollTo?.({ top: 0 })
}

/**
 * A session's boulders: a tap on a count adds one, with "Take boulders off" on it takes one off; each sends the colour's whole
 * row. With several gyms, one is shown at a time: the one climbed in today, else the last session's. An archived colour
 * is there while the session has boulders of it. Without a gym (none loaded yet: nothing), the way to set one up.
 */
export function ClimbCounters({
  name,
  climbs,
  gyms,
  before,
  onChange,
}: {
  name: string // the exercise's
  climbs: readonly Climbs[]
  gyms: readonly Gym[] | undefined // the person's, archived ones too; undefined: not loaded
  before: ClimbedBefore | undefined
  onChange: (row: Climbs) => void
}) {
  const t = useT().training.climbs
  const [picked, setPicked] = useState<number>() // the gym chosen here
  const [takingBack, setTakingBack] = useState(false)
  if (!gyms) return null

  const offered = gymsOffered(gyms, climbs)
  const gym = offered.find(({ id }) => id === picked) ?? gymShown(gyms, climbs, before)
  if (!gym)
    return (
      <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
        {t.noGym}
        <Button variant="outline" onClick={setUpGym}>
          {t.setUp}
        </Button>
      </div>
    )

  const rowOf = (colourId: number) => climbs.find((row) => row.colourId === colourId) ?? { colourId, flashes: 0, sends: 0, tries: 0 }
  const colours = gym.colours
    .filter((colour) => !colour.archived || climbs.some((row) => row.colourId === colour.id))
    .map((colour) => ({ ...colour, name: colourLabel(colour, gym.colours) }))
  const best = gym.colours.find((colour) => colour.id === before?.hardest.find(({ gymId }) => gymId === gym.id)?.colourId)

  function tap(colourId: number, kind: ClimbKind) {
    const row = rowOf(colourId)
    onChange({ ...row, [kind]: row[kind] + (takingBack ? -1 : 1) })
  }

  return (
    <div role="group" aria-label={t.group(name)} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {offered.length > 1 ? (
          <NativeSelect className="rounded-lg bg-background" aria-label={t.gym} value={gym.id} onChange={(e) => setPicked(Number(e.target.value))}>
            {offered.map(({ id, name }) => (
              <NativeSelectOption key={id} value={id}>
                {name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        ) : (
          <span className="truncate">{gym.name}</span>
        )}
        {best && <span className="ml-auto truncate">{t.hardestBefore(colourLabel(best, gym.colours))}</span>}
      </div>
      {/* The name gets the room first: the counters narrow from 64 px to 44 for it, and a longer name takes two lines. */}
      <div className="@container grid grid-cols-[minmax(0,1fr)_repeat(3,clamp(2.75rem,calc((100%-7.75rem)/3),4rem))] items-center gap-x-1 gap-y-1.5">
        <span />
        {climbKinds.map((kind) => (
          <span key={kind} aria-hidden="true" className="text-center text-[11px] whitespace-nowrap text-muted-foreground @max-[18rem]:text-[10px]">
            {t.kinds[kind]}
          </span>
        ))}
        {colours.map((colour) => (
          <div key={colour.id} role="group" aria-label={colour.name} className="contents">
            <span className="flex min-w-0 items-center gap-1.5 text-sm leading-tight font-medium @max-[16rem]:gap-1 @max-[16rem]:text-[13px] @max-[16rem]:tracking-tight">
              <Swatch fill={swatchFills[colour.swatch]} />
              <span className="line-clamp-2 min-w-0 wrap-anywhere">{colour.name}</span>
            </span>
            {climbKinds.map((kind) => {
              const count = rowOf(colour.id)[kind]
              return (
                <Button
                  key={kind}
                  variant="outline"
                  className={cn(
                    'h-11 gap-0.5 px-0 text-base tabular-nums',
                    count > 0 ? 'border-success/30 bg-success/10 font-semibold' : 'text-muted-foreground',
                  )}
                  aria-label={(takingBack ? t.takeOne : t.count)(colour.name, t.kinds[kind], count)}
                  disabled={takingBack ? count === 0 : count >= maxClimbs}
                  onClick={() => tap(colour.id, kind)}
                >
                  {takingBack && count > 0 && <Minus aria-hidden="true" className="size-3" />}
                  {count}
                </Button>
              )
            })}
          </div>
        ))}
      </div>
      {(climbs.length > 0 || takingBack) && (
        <Button
          variant={takingBack ? 'secondary' : 'ghost'}
          className={cn('h-11 self-end', !takingBack && 'text-muted-foreground')}
          aria-pressed={takingBack}
          onClick={() => setTakingBack(!takingBack)}
        >
          <Minus /> {t.takeBack}
        </Button>
      )}
    </div>
  )
}
