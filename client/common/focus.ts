// Where the focus goes when a change takes away what has it. Left alone it falls to the page, and a keyboard or a screen
// reader starts from the top again.
import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useOpened } from './opened.ts'
import { useBusyEach } from './use-busy.ts'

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

/**
 * For a list whose rows go when a button of theirs is tapped (deleted, archived, restored), at once or once the server
 * has it. Put `data-goes={id}` on the button and call what this gives with the row's id as it is tapped: the focus then
 * goes to the button that takes its place (the next row's, after the last one the one before's), without any left to
 * what `other` finds.
 */
export function useFocusWhenRowGoes(list: React.RefObject<HTMLElement | null>, other: () => Found) {
  const whenFocusLost = useFocusWhenLost()
  const buttons = () => [...(list.current?.querySelectorAll<HTMLElement>('[data-goes]') ?? [])]
  const placeOf = (id: number) => buttons().findIndex((button) => button.dataset.goes === String(id))

  return (id: number) => {
    const place = placeOf(id)
    whenFocusLost(() => {
      if (placeOf(id) >= 0) return // (refused: it is still there)
      const left = buttons()
      return left[place] ?? left.at(-1) ?? other()
    })
  }
}

/**
 * The form of a list's row, open in its place, or under the list for a new one ('new'). Closed, the focus goes back to
 * what opened it: put `list` around the rows, `data-edit={id}` on their Edit buttons and `addButton` on the one for a new
 * row. The form takes the focus itself.
 *
 * A form may be left while its save is on its way, and another opened: `run` its save, and `busy` is only of the form
 * open now. The `close` it calls once saved closes only its own form, and takes the focus only where that went with it.
 */
export function useRowForm<Row extends { id: number }>() {
  const [editing, open, closeOpened] = useOpened<Row | 'new'>()
  const [busy, runEach] = useBusyEach()
  const list = useRef<HTMLUListElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)

  function close() {
    focusAfter(closeOpened, () => {
      if (document.activeElement !== document.body) return // (in another form by now)
      return editing === 'new' ? addButton.current : list.current?.querySelector<HTMLElement>(`[data-edit="${editing?.id}"]`)
    })
  }

  const form = editing === 'new' ? 'new' : String(editing?.id)
  return { editing, open, close, busy: busy(form), run: (save: () => unknown) => runEach(form, save), list, addButton }
}
