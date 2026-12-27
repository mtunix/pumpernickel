import { useRef } from 'react'
import { Input } from '@/components/ui/input'

/**
 * A date. With onLeave it saves itself: at once when picked (a phone's picker, the calendar), but typed only when the
 * field is left or with Enter, as every digit on the way already makes a date ("20" of 2027 is the year 20).
 */
export function DateInput(props: { label: string; value: string; min?: string; required?: boolean; onChange: (value: string) => void; onLeave?: () => void }) {
  const { label, onChange, onLeave, ...input } = props
  const typing = useRef(false)
  return (
    <Input
      type="date"
      aria-label={label}
      className="w-44"
      {...input}
      onPointerDown={() => (typing.current = false)}
      onKeyDown={(event) => {
        typing.current = event.key !== ' ' // (it opens the calendar)
        if (event.key === 'Enter' && onLeave) event.currentTarget.blur()
      }}
      onChange={(event) => {
        onChange(event.target.value)
        if (!typing.current && event.target.value) onLeave?.() // (cleared: another one can be picked still)
      }}
      onBlur={onLeave}
    />
  )
}

/** What a field that saves itself keeps of a date typed: none, or one still being typed (the year 20), is the saved one. */
export const dateOr = (typed: string, saved: string) => (typed >= '1900' ? typed : saved)
