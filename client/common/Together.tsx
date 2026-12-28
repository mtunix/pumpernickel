// Parts of a page that each load their own data, shown at once when all have it: shown one by one, each would push down
// those below it, away from under a finger.
import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'

/** Takes a part that waits for its data; what it returns is called once it has it, or can't have it. */
const Parts = createContext<(() => () => void) | undefined>(undefined)

/** Says that the component waits for its data, to the Together it is in, if any (usePageData does it for what it loads). */
export function useWaits(waiting: boolean) {
  const wait = useContext(Parts)
  useLayoutEffect(() => (waiting ? wait?.() : undefined), [waiting, wait])
}

/**
 * Hides its children until none of them waits any more, a part included that only comes with another's answer. Shown,
 * they stay so while they load again, until `of` changes (another day). className: of the element around them.
 */
export function Together({ of, className, children }: { of: string; className?: string; children: ReactNode }) {
  const [shown, setShown] = useState<string>()
  const [, look] = useState({})
  const waiting = useRef(new Set<object>())
  const wait = useMemo(
    () => () => {
      const part = {}
      waiting.current.add(part)
      return () => {
        waiting.current.delete(part)
        look({})
      }
    },
    [],
  )
  // Before the browser paints, and after the parts' own effects: those that wait have said so.
  useLayoutEffect(() => {
    if (shown !== of && !waiting.current.size) setShown(of)
  })
  return (
    <div hidden={shown !== of} className={className}>
      <Parts value={wait}>{children}</Parts>
    </div>
  )
}
