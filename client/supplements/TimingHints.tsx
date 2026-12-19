// The supplements' timing hints (supplement-hints.ts) on More → Supplements: above the list (SupplementsPage.tsx) and,
// for the one being edited, in its form (SupplementForm.tsx).
import { Info } from 'lucide-react'
import { useT } from '../i18n/index.ts'
import type { Hint } from './supplement-hints.ts'

/** Timing hints above the list (none: nothing shown). */
export function TimingHints({ hints }: { hints: Hint[] }) {
  const t = useT()
  if (!hints.length) return null
  return (
    <section aria-label={t.supplements.hints.title} className="rounded-lg border border-dashed p-3">
      <HintLines hints={hints} />
    </section>
  )
}

/** "Zinc and Calcium compete for absorption: …", "Vitamin D3 is taken up better with a meal that has some fat." */
export function HintLines({ hints }: { hints: Hint[] }) {
  const t = useT()
  return hints.map((hint) => {
    const text = hint.kind === 'apart' ? t.supplements.hints.apart(...hint.names) : t.supplements.hints.withMeal(hint.name)
    return (
      <p key={text} className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        <span>{text}</span>
      </p>
    )
  })
}
