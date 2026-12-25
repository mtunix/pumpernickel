// The rest timer's bar on the Training screen, above the bottom bar: what is left of the rest after a set.
import { useEffect, useRef, useState } from 'react'
import { Pin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '../../i18n/index.ts'
import { longer, restLeft, type Rest } from '../rest.ts'
import { changeRest } from '../rest-state.ts'
import { useWakeLock, type Beeper } from '../timer-hooks.ts'
import { clockText } from '../timer.ts'

/** How long the bar says "Rest over", in ms; a page that wakes up later than that gives no signal any more. */
const overFor = 10_000

/**
 * Counts the rest down by the wall clock and keeps the screen on. At its end it vibrates, with `sound` beeps (as the
 * hang timer: the last 3 seconds and the end), says "Rest over" for a moment and goes. A rest that ended while nobody
 * looked (another page, a closed app) just goes. onKeep (undefined: can't be kept): makes the rest the exercise's own.
 * onSkip: ended by its button (which goes with the bar, so the focus needs another place); byKey: not by a tap.
 * tapped: the button that logged the set, scrolled out from under the bar if it is there.
 */
export function RestBar(props: {
  rest: Rest
  name?: string // whose rest it is; undefined: not loaded
  sound: boolean
  beeper: Beeper
  tapped: React.RefObject<Element | null>
  onKeep?: (seconds: number) => void
  onSkip?: (byKey: boolean) => void
}) {
  const { rest, tapped } = props
  const [now, setNow] = useState(() => Date.now())
  const t = useT()
  const beep = useRef<Beeper['beep']>(() => {})
  beep.current = props.sound ? props.beeper.beep : () => {}
  const seen = useRef<'nothing' | 'running' | 'over'>('nothing')
  const lastBeep = useRef(0)

  useEffect(() => {
    function tick() {
      const now = Date.now()
      setNow(now)
      if (now < rest.startedAt) return changeRest(rest, { ...rest, startedAt: now }) // the clock was moved back: from here
      const left = restLeft(rest, now)
      if (left > 0) {
        seen.current = 'running'
        const second = Math.ceil(left)
        if (second <= 3 && lastBeep.current !== second) beep.current(880, 0.12)
        lastBeep.current = second
        return
      }
      const late = now - rest.startedAt - rest.seconds * 1000 >= overFor
      if (late || seen.current === 'nothing') return changeRest(rest, null)
      if (seen.current === 'over') return
      seen.current = 'over'
      beep.current(1320, 0.35)
      navigator.vibrate?.(300)
    }
    tick()
    const id = setInterval(tick, 200)
    return () => clearInterval(id)
  }, [rest])

  useWakeLock(true)

  // What the page scrolls into view (a focused field too) ends above the bar.
  useEffect(() => {
    const { style } = document.documentElement
    style.scrollPaddingBottom = 'calc(8.5rem + env(safe-area-inset-bottom))'
    return () => void (style.scrollPaddingBottom = '')
  }, [])
  useEffect(() => {
    const button = tapped.current
    const keepInView = () => button?.isConnected && button.scrollIntoView?.({ block: 'nearest' })
    keepInView()
    // Again when what the set changed moves the page a moment later (the bar that says offline, Undo set).
    const layout = new ResizeObserver(keepInView)
    layout.observe(document.body)
    const settled = setTimeout(() => layout.disconnect(), 1500)
    return () => {
      clearTimeout(settled)
      layout.disconnect()
    }
  }, [rest.startedAt, tapped])

  const left = restLeft(rest, now)
  const over = left === 0
  const { onKeep } = props
  return (
    <>
      <div aria-hidden className="h-14" /> {/* the page's end can be scrolled out from under the bar */}
      <div className="rest-bar pointer-events-none fixed inset-x-0 bottom-[calc(3.5rem+1px+env(safe-area-inset-bottom))] z-10 px-3 pb-2 max-[375px]:px-1.5">
        <div
          role="group"
          aria-label={t.training.rest.label}
          className="pointer-events-auto relative mx-auto flex max-w-xl items-center gap-1.5 overflow-hidden rounded-xl bg-popover py-1.5 pr-1.5 pl-3.5 max-[375px]:gap-1 max-[375px]:pl-2.5 text-popover-foreground shadow-lg ring-1 ring-foreground/15"
        >
          {/* (as wide as the time: a long name is cut, never the time) */}
          <div className="flex flex-1 shrink-0 flex-col leading-tight">
            <span role="timer" className="font-semibold whitespace-nowrap tabular-nums">
              {over ? t.training.rest.over : t.training.rest.left(clockText(left))}
            </span>
            {props.name && <span className="w-0 min-w-full truncate text-[11px] text-muted-foreground">{props.name}</span>}
          </div>
          <span role="status" className="sr-only">
            {over ? t.training.rest.over : ''}
          </span>
          {onKeep && !over && rest.seconds > rest.usual && (
            <Button
              variant="ghost"
              className="h-11 px-2 text-primary max-[375px]:px-1.5"
              aria-label={(props.name ? t.training.rest.keepFor : t.training.rest.keep)(clockText(rest.seconds), props.name ?? '')}
              onClick={() => onKeep(rest.seconds)}
            >
              {/* on a narrow phone a pin says it, the time stays */}
              <span className="max-[375px]:hidden">{t.training.rest.keep(clockText(rest.seconds))}</span>
              <Pin className="min-[375px]:hidden" />
              <span className="min-[375px]:hidden">{clockText(rest.seconds)}</span>
            </Button>
          )}
          <Button variant="outline" className="h-11 tabular-nums" onClick={() => changeRest(rest, longer(rest, 30))}>
            {t.training.rest.more(30)}
          </Button>
          <Button
            variant="ghost"
            className="size-11"
            aria-label={over ? t.common.close : t.training.rest.skip}
            onClick={(event) => {
              changeRest(rest, null)
              props.onSkip?.(event.detail === 0)
            }}
          >
            <X />
          </Button>
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-0.5 bg-muted">
            <div className="h-full bg-primary" style={{ width: `${(left / rest.seconds) * 100}%` }} />
          </div>
        </div>
      </div>
    </>
  )
}
