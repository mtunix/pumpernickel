import { useRef, useState } from 'react'
import { TrendingUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { focusAfter } from '../../common/focus.ts'
import { formatNumber } from '../../common/units.ts'
import { useT } from '../../i18n/index.ts'
import { type Band, bandIdsOf } from '../../../shared/training/bands.ts'
import { combinationText } from '../bands.ts'
import { type Hint, hintedKg, percentOfBody } from '../progression.ts'
import { settingText } from '../sets.ts'
import type { Exercise } from '../types.ts'
import type { NextSet } from './use-next-set.ts'

/**
 * The next step from last time (progression.ts), cut to two lines until tapped, with a button that does what it says:
 * fills in the next set's bands (not once it has them), saves the harder setting, or opens the sheet to another step of
 * a skill. The kg it says are offered under their field (set-inputs.tsx SetSteppers).
 */
export function NextStepHint(props: {
  hint: Hint
  exercise?: Exercise
  bodyKg: number | null // on this date, for % of body weight
  bands: readonly Band[]
  next: NextSet
  onSaveSetting: (value: number) => void
  onStep?: (skill: string, to: string[]) => void // missing on any day but today: the plan changes from today on
}) {
  const { hint, exercise, bodyKg, bands, next } = props
  const [open, setOpen] = useState(false) // in full, not cut to two lines
  const text = useRef<HTMLButtonElement>(null)
  const t = useT()
  const tt = t.training
  const kg = hintedKg(hint)
  // Whether the next set has the bands the hint says already: then there is nothing to use.
  const hasBands = hint.kind === 'bands' && next.typed.bands !== undefined && String(bandIdsOf(next.typed.bands)) === String(bandIdsOf(hint.bands))

  return (
    // On a small phone its button goes below the text, which would have too little room beside it.
    <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 rounded-lg bg-primary/10 py-1.5 pr-2.5 pl-2 text-[13px]" aria-label={tt.nextStep}>
      <div className="flex min-w-[min(100%,15rem)] flex-1 items-center gap-2">
        <TrendingUp className="size-3.5 shrink-0 text-primary" />
        <button
          ref={text}
          type="button"
          className={cn('min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50', !open && 'line-clamp-2')}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {hint.text}
          {kg != null && exercise?.bodyweight && bodyKg ? ` (${tt.percentOfBody(formatNumber(percentOfBody(kg, bodyKg) ?? 0, { digits: 0 }))})` : ''}
        </button>
      </div>
      {(hint.kind === 'nextStep' || hint.kind === 'stepBack') && props.onStep && (
        <Button variant="link" size="sm" className="h-auto shrink-0 p-0 font-semibold" onClick={() => props.onStep!(hint.skill, hint.to)}>
          {hint.kind === 'nextStep' ? t.skills.actions.next : t.skills.actions.back}
        </Button>
      )}
      {hint.kind === 'setting' && (
        <Button variant="link" size="sm" className="h-auto shrink-0 p-0 font-semibold" onClick={() => props.onSaveSetting(hint.value)}>
          {tt.use(settingText(hint.value, exercise?.setting))}
        </Button>
      )}
      {hint.kind === 'bands' && !hasBands && (
        // Its button goes once the bands are picked, so the focus goes on to the hint itself.
        <Button
          variant="link"
          size="sm"
          className="h-auto shrink-0 p-0 font-semibold"
          onClick={() =>
            focusAfter(
              () => next.pickBands(bandIdsOf(hint.bands)),
              () => text.current,
            )
          }
        >
          {tt.use(hint.bands.length ? combinationText(hint.bands, bands) : t.sets.noBand)}
        </Button>
      )}
    </div>
  )
}
