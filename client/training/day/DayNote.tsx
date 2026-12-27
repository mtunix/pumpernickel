// The day's note on the Training screen, in its finish card (FinishCard.tsx).
import { Textarea } from '@/components/ui/textarea'
import { useDraft } from '../../common/use-draft.ts'
import { useT } from '../../i18n/index.ts'

export function DayNote(props: { note: string; onSave: (note: string) => Promise<boolean> }) {
  const { field } = useDraft({ note: props.note }, ({ note }) => props.onSave(note))
  const t = useT().training.note
  return <Textarea aria-label={t.label} placeholder={t.placeholder} rows={1} className="min-h-9 bg-background py-1.5" {...field('note')} />
}
