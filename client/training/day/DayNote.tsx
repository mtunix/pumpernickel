// The day's note on the Training screen, in its finish card (FinishCard.tsx): saved when the field is left.
import { useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '../../i18n/index.ts'

export function DayNote(props: { note: string; onSave: (note: string) => void }) {
  const [note, setNote] = useState(props.note)
  const t = useT().training.note
  return (
    <Textarea
      aria-label={t.label}
      placeholder={t.placeholder}
      rows={1}
      className="min-h-9 bg-background py-1.5"
      value={note}
      onChange={(e) => setNote(e.target.value)}
      onBlur={() => note !== props.note && props.onSave(note)}
    />
  )
}
