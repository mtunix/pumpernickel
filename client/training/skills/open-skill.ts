// Opening a skill's page from anywhere: the list of skills, another skill, or an exercise that is a step of it; and coming
// back to where one was on it.
import { useLayoutEffect } from 'react'
import { navigate } from '../../app/router.ts'

/** What the history entry of a page a skill was opened from keeps beside the router's: how far down it was. */
type Left = { scrolledTo?: number } | null

export function openSkill(id: string) {
  window.history.replaceState({ ...window.history.state, scrolledTo: window.scrollY } satisfies Left, '')
  navigate({ tab: 'more', page: 'skills', skill: id })
  window.scrollTo?.({ top: 0 }) // (the page it is opened from may be scrolled down)
}

/** Back on a page a skill was opened from: as far down as then, once it shows what it had (the browser tries too early). */
export function useScrolledBack(isShown: boolean) {
  useLayoutEffect(() => {
    const top = (window.history.state as Left)?.scrolledTo
    if (isShown && top) window.scrollTo?.({ top })
  }, [isShown])
}
