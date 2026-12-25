import { flushSync } from 'react-dom'

/** Makes a change that takes away what has the focus (a form that closes, a row that goes), then focuses what `next` finds after it. */
export function focusAfter(change: () => void, next: () => HTMLElement | null | undefined) {
  flushSync(change)
  next()?.focus()
}
