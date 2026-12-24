// The day's note on the Training screen, in its finish card (FinishCard.tsx): saved when the field is left
// after typing.
import { useRef, useState } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { useT } from '../../i18n/index.ts'

export function DayNote(props: { note: string; onSave: (note: string) => void }) {
  const [typed, setTyped] = useState<string>() // unset: the day's note, also one changed elsewhere meanwhile
  const unsaved = useRef(false) // typed since the field was last left: only then does leaving it save
  const note = typed ?? props.note
  const t = useT().training.note
  return (
    <Textarea
      aria-label={t.label}
      placeholder={t.placeholder}
      rows={1}
      className="min-h-9 bg-background py-1.5"
      value={note}
      onChange={(e) => {
        setTyped(e.target.value)
        unsaved.current = true
      }}
      onBlur={() => {
        if (unsaved.current && note !== props.note) props.onSave(note)
        unsaved.current = false
      }}
    />
  )
}
