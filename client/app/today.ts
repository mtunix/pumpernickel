// Which day the app calls today. It is worked out when the app starts and again each time it comes back to the front
// (a phone keeps it open for days), never while it is in front: a day logged past midnight goes on as it is.
import { useEffect, useRef, useState } from 'react'
import { localToday } from '../common/dates.ts'
import { navigate, type Route } from './router.ts'

/** Away for less than this, a person comes back to what they were doing; longer, to the day it is now. */
const stayMs = 3_600_000

/**
 * Today, and the date a page shows (none: today), when the app comes back to the front.
 * today: the one so far; now: the device's date; date: the one in the address; typing: something typed on the page is
 * not sent yet, so it stays on its day.
 */
export function onReturn(back: { today: string; now: string; date?: string; awayMs: number; typing: boolean }): { today: string; date?: string } {
  const { today, now } = back
  const stays = now !== today && (back.typing || back.awayMs < stayMs)
  const date = back.date ?? (stays ? today : undefined)
  return { today: now, ...(date && date !== now && { date }) }
}

/** Follows what is typed: answers whether something is that would be lost with another day. */
function watchTyping() {
  const forms = new Set<HTMLFormElement>() // typed in, not sent since
  const formOf = (event: Event) => (event.target as Partial<HTMLInputElement>).form ?? undefined
  const onInput = (event: Event) => {
    for (const form of forms) if (!form.isConnected) forms.delete(form) // saved or closed
    const form = formOf(event)
    if (form) forms.add(form)
  }
  const onSubmit = (event: Event) => void forms.delete(event.target as HTMLFormElement)
  document.addEventListener('input', onInput)
  document.addEventListener('submit', onSubmit)
  return {
    typing: () => [...forms].some((form) => form.isConnected) || document.querySelector('[role="dialog"]') !== null,
    stop() {
      document.removeEventListener('input', onInput)
      document.removeEventListener('submit', onSubmit)
    },
  }
}

/**
 * Today for the pages, and `opened`: the day the app last went to by itself, another one each time (Training starts
 * afresh with it). A page that showed today and stays on its day gets it as the date in the address (onReturn).
 */
export function useToday(route: Route) {
  const [state, setState] = useState(() => ({ today: localToday(), opened: localToday() }))
  const latest = useRef({ route, today: state.today })
  latest.current = { route, today: state.today }

  useEffect(() => {
    const { typing, stop } = watchTyping()
    let leftAt = 0 // (opened in the background: long ago)
    function onVisibility() {
      if (document.visibilityState !== 'visible') {
        leftAt = Date.now()
        return
      }
      const { route, today } = latest.current
      const now = localToday()
      if (now === today) return
      const next = onReturn({ today, now, date: route.date, awayMs: Date.now() - leftAt, typing: typing() })
      const newDay = !next.date
      // A field that saves when it is left (the day's note, training minutes) saves to its own day.
      if (newDay && document.activeElement instanceof HTMLElement) document.activeElement.blur()
      if (route.tab === 'today' || route.tab === 'training') navigate({ ...route, date: next.date }, { replace: true })
      setState((state) => ({ today: now, opened: newDay ? now : state.opened }))
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
    }
  }, [])

  return state
}
