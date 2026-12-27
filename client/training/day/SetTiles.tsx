import { Trophy } from 'lucide-react'
import { cn } from '@/lib/utils'
import { type UnitSystem, useUnits, weightUnit } from '../../common/units.ts'
import { getT, useT } from '../../i18n/index.ts'
import type { Band } from '../../../shared/training/bands.ts'
import { setRange } from '../../../shared/training/rules.ts'
import { loadText, notesSets } from '../sets.ts'
import type { DayEntry, Exercise, SetDetail } from '../types.ts'
import { BandDots } from './BandPicker.tsx'

/**
 * An exercise's sets as tiles, today's over last time's: one per planned set (the ones over the lower end dashed), more
 * once more are done; an extra shows the next one too. record: the number of the set that is a new best.
 */
export function SetTiles({ entry, exercise, bands, record }: { entry: DayEntry; exercise?: Exercise; bands: readonly Band[]; record: number | undefined }) {
  const units = useUnits()
  const tt = useT().training
  const measure = exercise?.measure ?? 'reps'
  const tracked = notesSets(exercise?.track)
  const { min, max } = setRange(entry.sets)
  const nextSet = entry.setsDone + 1
  const tiles = Array.from({ length: entry.sets ? Math.max(max, entry.setsDone) : nextSet }, (_, i) => i + 1)
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(Math.max(tiles.length, 2), 4)}, minmax(0, 1fr))` }}>
      {tiles.map((n) => {
        const doneSet = n <= entry.setsDone
        const doneTile = tileOf(
          entry.details.find((d) => d.setNumber === n),
          measure,
          units,
        )
        const today = doneSet ? doneTile.text || (doneTile.bands ? '' : '✓') : n === nextSet ? tt.tileNext : '–'
        const was = tracked
          ? tileOf(
              entry.previous?.details.find((d) => d.setNumber === n),
              measure,
              units,
            )
          : null
        return (
          <div
            key={n}
            className={cn(
              // (taller when its parts don't fit beside each other: they go on a line below, nothing is cut)
              'flex min-h-10 min-w-0 flex-col items-center justify-center rounded-lg border px-1 py-0.5 text-center leading-tight',
              doneSet ? 'border-success/30 bg-success/10' : n === nextSet ? 'border-primary bg-background' : 'bg-background',
              !doneSet && n > min && 'border-dashed',
            )}
          >
            <span
              className={cn(
                'flex max-w-full flex-wrap items-center justify-center gap-x-1 text-[13px] font-semibold tabular-nums',
                !doneSet && 'font-medium text-muted-foreground',
              )}
            >
              <span>{today}</span>
              {doneSet && doneTile.bands && <BandDots ids={doneTile.bands} bands={bands} />}
              {doneSet && record === n && <Trophy role="img" aria-label={tt.badges.newBest} className="size-3 text-success" />}
            </span>
            {was?.bands ? (
              <span className="flex max-w-full flex-wrap items-center justify-center gap-x-1 text-[11px] text-muted-foreground tabular-nums">
                <span>
                  {tt.tileWas} <span className="inline-block">{was.text}</span>
                </span>
                <BandDots ids={was.bands} bands={bands} />
              </span>
            ) : (
              was?.text && (
                <span className="max-w-full text-[11px] text-muted-foreground tabular-nums">
                  {tt.tileWas} <span className="inline-block">{was.text}</span>
                </span>
              )
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * A set in a tile: "12 × 20", "4+4", "45 s", "12 in 45 s"; "" for nothing noted. With bands: the amount ("12 ×", with
 * kg too "5 × 60"), and the bands to show after it as swatches (BandDots).
 */
function tileOf(detail: SetDetail | undefined, measure: Exercise['measure'], units: UnitSystem): { text: string; bands: number[] | null } {
  const bands = detail?.bands?.length ? detail.bands : null
  const text = tileText(detail, measure, units)
  return { text: bands && text && detail?.weightKg === null ? `${text} ×` : text, bands }
}

/** A set's amount and kg in a tile. */
function tileText(detail: SetDetail | undefined, measure: Exercise['measure'], units: UnitSystem) {
  if (!detail) return ''
  const t = getT().sets
  const reps = detail.reps === null ? '' : detail.easierReps === null ? String(detail.reps) : `${detail.reps}+${detail.easierReps}`
  const amount =
    detail.timedReps != null
      ? reps
        ? t.inTime(String(detail.timedReps), `${reps} ${t.secondsUnit}`)
        : String(detail.timedReps)
      : reps && measure === 'seconds'
        ? `${reps} ${t.secondsUnit}`
        : reps
  if (detail.weightKg === null) return amount
  return amount ? `${amount} × ${loadText(detail.weightKg, units)}` : `${loadText(detail.weightKg, units)} ${weightUnit(units)}`
}
