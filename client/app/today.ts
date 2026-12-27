// Which day the app calls today. It is worked out when the app starts, each time it comes back to the front (a phone
// keeps it open for days), and in front once nobody has touched it for an hour (a window left open over night). Never
// while it is used: a day logged past midnight goes on as it is.
import { useEffect, useRef, useState } from 'react'
import { localToday } from '../common/dates.ts'
import { navigate, type Route } from './router.ts'

/** Away, or in front untouched, for less than this, a person goes on with what they were doing; longer, with the day it is now. */
const stayMs = 3_600_000

/**
 * The day a page shows when the person comes back to the app, as the address names it (undefined: today).
 * shown: the day it showed as today when it was left, also when the app has named it in the address since; now: the
 * device's date; chosen: the date the person opened; typing: something typed on the page is not sent yet, so it stays
 * on its day.
 */
export function onReturn(back: { shown: string; now: string; chosen?: string; awayMs: number; typing: boolean }): string | undefined {
  const stays = back.typing || back.awayMs < stayMs
  const date = back.chosen ?? (stays ? back.shown : back.now)
  return date === back.now ? undefined : date
}

/** How often a window left in front is looked at. */
const lookMs = 60_000

/**
 * Calls touched before the page hears of a touch, click or key. Answers it true, the page doesn't hear of it: nor of
 * the click that a press ends in (none, once the press has become a scroll: pointercancel).
 */
function beforeTouches(touched: () => boolean) {
  let dropClick = false
  const types = ['pointerdown', 'pointercancel', 'keydown', 'click', 'wheel']
  function onTouch(event: Event) {
    const drop = touched()
    if (event.type === 'wheel') return // changes nothing on the page
    const isClick = event.type === 'click'
    const dropped = drop || (isClick && dropClick)
    dropClick = drop && event.type === 'pointerdown'
    if (!dropped) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  for (const type of types) window.addEventListener(type, onTouch, { capture: true, passive: type === 'wheel' })
  return () => {
    for (const type of types) window.removeEventListener(type, onTouch, { capture: true })
  }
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
 * afresh with it). A page that showed today and stays on its day gets it as the date in the address (onReturn): not one
 * the person chose, so the next return after an hour leaves it. (A reload forgets the difference.)
 */
export function useToday(route: Route) {
  const [state, setState] = useState(() => ({ today: localToday(), opened: localToday() }))
  const latest = useRef({ route, today: state.today })
  latest.current = { route, today: state.today }
  const named = useRef<string>(undefined) // the date in the address, when the app put it there
  useEffect(() => {
    if (route.date !== named.current) named.current = undefined // another page or day was opened since
  }, [route.date])

  useEffect(() => {
    const { typing, stop } = watchTyping()
    let leftAt = 0 // (opened in the background: long ago)
    let lastTouch = Date.now()

    /** The person is back, or nobody is there, after awayMs: answers whether the page shown went to the new day. */
    function comeBack(awayMs: number) {
      const { route, today } = latest.current
      const now = localToday()
      const shown = named.current ?? today
      if (now === shown) return false
      const chosen = named.current ? undefined : route.date
      const date = onReturn({ shown, now, chosen, awayMs, typing: typing() })
      if (now === today && date === route.date) return false // it stays where it is
      const stays = date !== undefined || chosen === now // (tomorrow, opened yesterday: the day shown is the same one)
      // A field that saves when it is left (the day's note, training minutes) saves to its own day.
      if (!stays && document.activeElement instanceof HTMLElement) document.activeElement.blur()
      const ofADay = route.tab === 'today' || route.tab === 'training'
      if (ofADay) {
        if (!chosen) named.current = date
        navigate({ ...route, date }, { replace: true })
      }
      setState((state) => ({ today: now, opened: stays ? state.opened : now }))
      return ofADay && !stays
    }

    function onVisibility() {
      if (document.visibilityState !== 'visible') {
        leftAt = Date.now()
        return
      }
      lastTouch = Date.now()
      comeBack(Date.now() - leftAt)
    }

    /** In front all the time: nothing happens while it is used. */
    function lookAtTheDay() {
      const untouchedMs = Date.now() - lastTouch
      return document.visibilityState === 'visible' && untouchedMs >= stayMs && comeBack(untouchedMs)
    }
    const looking = setInterval(lookAtTheDay, lookMs)
    // A device that slept wakes with yesterday's page, and the interval may come only after the first tap: that would
    // log to yesterday. So it is looked at first, and a tap that finds the page gone to the new day does only that.
    const stopTouches = beforeTouches(() => {
      const moved = lookAtTheDay()
      lastTouch = Date.now()
      return moved
    })
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      clearInterval(looking)
      stopTouches()
      stop()
    }
  }, [])

  return state
}
