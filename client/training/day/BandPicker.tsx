// The bands of a set on the Training screen (EntryCard.tsx: the next set, and a done set under Details), for exercises
// that track bands: the person's bands as chips, and the combination picked with its range ("Red + Blue · 18–39 kg").
// What a set's bands may be is shared/training/bands.ts's; the server checks it again.
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { bandIdsOf, bandLimits, combinationRange, type Band } from '../../../shared/training/bands.ts'
import { useT } from '../../i18n/index.ts'
import { useUnits } from '../../common/units.ts'
import { bandRangeText, combinationText } from '../bands.ts'
import { BandSwatch } from '../exercises/BandsCard.tsx'

const chip = 'h-9 rounded-full bg-background'
/** Pressed as the other toggles (RPE): filled, in dark mode too (the outline's dark:bg-input/30 hid it). */
const pressed =
  'border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground dark:border-primary dark:bg-primary dark:hover:bg-primary/90'

/**
 * A set's bands as chips: a tap adds one more of a band, while they have more of it and the set has fewer than 3;
 * else it takes that band off. Archived bands are offered only to take them off a set that has them. Of an assisted
 * exercise (the bands help) a set can be without any too: "No band" is a chip of its own, and only that one says so. The
 * last band tapped off is a mistake taken back, not a set without help, which would count as the better one.
 */
export function BandPicker({
  name,
  ids,
  bands,
  assisted = false,
  onChange,
}: {
  name: string // the group's name: "Bands of next set"
  ids: number[] | null | undefined // sorted; null: none; undefined: not picked yet
  bands: readonly Band[] // all of the person's, archived ones too
  assisted?: boolean
  onChange: (ids: number[] | null | undefined) => void // undefined: the last band taken off where they help, not picked (yet)
}) {
  const units = useUnits()
  const t = useT().training.fields
  const chosen = ids ?? []
  const count = (id: number) => chosen.filter((chosenId) => chosenId === id).length
  const offered = bands.filter((band) => !band.archived || count(band.id) > 0)
  const range = combinationRange(chosen, bands)
  const summary = chosen.length
    ? [combinationText(chosen, bands), range && bandRangeText(range.minKg, range.maxKg, units)].filter(Boolean).join(' · ')
    : !assisted
      ? t.noBands
      : ids === undefined
        ? t.pickBands
        : t.noBand

  function tap(band: Band) {
    const more = !band.archived && count(band.id) < band.owned && chosen.length < bandLimits.perSet
    const next = bandIdsOf(more ? [...chosen, band.id] : chosen.filter((id) => id !== band.id))
    onChange(assisted && !next?.length ? undefined : next)
  }

  return (
    <div role="group" aria-label={name} className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2 text-xs">
        <span className="text-muted-foreground">{t.bands}</span>
        <span className="font-medium tabular-nums">{summary}</span>
      </div>
      {(offered.length > 0 || assisted) && (
        <div className="flex flex-wrap gap-1.5">
          {assisted && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={ids !== undefined && !chosen.length}
              className={cn(chip, ids !== undefined && !chosen.length && pressed)}
              onClick={() => onChange(null)}
            >
              {t.noBand}
            </Button>
          )}
          {offered.map((band) => {
            const n = count(band.id)
            return (
              <Button
                key={band.id}
                type="button"
                variant="outline"
                size="sm"
                aria-label={band.name}
                aria-pressed={n > 0}
                disabled={n === 0 && chosen.length >= bandLimits.perSet}
                className={cn(chip, n > 0 && pressed)}
                onClick={() => tap(band)}
              >
                <BandSwatch colour={band.colour} />
                {band.name}
                {n > 1 && <span className="tabular-nums">×{n}</span>}
              </Button>
            )
          })}
        </div>
      )}
      {!offered.length && <span className="text-xs text-muted-foreground">{t.noBandsYet}</span>}
    </div>
  )
}

/** A set's bands in a tile: their swatches, named for screen readers ("Red + Blue"). */
export function BandDots({ ids, bands }: { ids: number[]; bands: readonly Band[] }) {
  return (
    <span role="img" aria-label={combinationText(ids, bands)} className="inline-flex shrink-0 items-center -space-x-1">
      {ids.map((id, i) => (
        <BandSwatch key={i} colour={bands.find((band) => band.id === id)?.colour} className="size-3" />
      ))}
    </span>
  )
}
