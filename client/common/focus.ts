// Where the focus goes when a change takes away what has it. Left alone it falls to the page, and a keyboard or a screen
// reader starts from the top again.
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'

type Found = HTMLElement | null | undefined

/**
 * Makes a change that takes away what has the focus (a form that closes, a row that goes), then focuses what `next`
 * finds after it, and scrolls there unless `preventScroll` says not to.
 */
export function focusAfter(change: () => void, next: () => Found, options?: FocusOptions) {
  flushSync(change)
  next()?.focus(options)
}

/**
 * The same for a change that shows later, once the server has it or a dialog has closed. Called with `next`, it waits
 * until the focus is lost and then focuses what `next` finds, without scrolling there; called without, it waits no more.
 */
export function useFocusWhenLost() {
  const waiting = useRef<() => Found>(undefined)
  useEffect(() => {
    if (!waiting.current || document.activeElement !== document.body) return
    waiting.current()?.focus({ preventScroll: true })
    waiting.current = undefined
  })
  return (next?: () => Found) => void (waiting.current = next)
}
