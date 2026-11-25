import { useEffect, useRef, useState } from 'react'
import { Play, Settings2, SkipForward, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetDescription, SheetTitle, focusSheet } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'
import { clock, nextPhase, type Phase, type Timer } from './timer.ts'

/** Seconds of "get ready" before the first hang. */
const readySeconds = 5

type Running = { phase: Phase; rep: number; startedAt: number }

const phaseLabel: Record<Phase, string> = { ready: 'Get ready', hang: 'Hang', rest: 'Off', setRest: 'Rest' }

/**
 * The hang timer of one exercise: get ready, then hang (counting down from the timer's hang seconds, or up until
 * stopped), off between the hangs of a set, rest between sets. Beeps for the last 3 seconds before a hang and at its
 * start and end, vibrates, and keeps the screen on. Each finished set is logged (onSetDone, with the seconds held when
 * a set is one hang); after the planned sets it stops.
 */
export function HangTimer(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  timer: Timer
  onSaveTimer: (timer: Timer) => void
  setsDone: number
  setsPlanned: number | null // stops after this many; null = until closed
  load: string // shown under the hang: "with 25 kg"
  onSetDone: (seconds: number | null) => void
}) {
  const { timer } = props
  const [running, setRunning] = useState<Running | null>(null)
  const [now, setNow] = useState(() => performance.now())
  const [showSettings, setShowSettings] = useState(false)
  const onSetDone = useRef(props.onSetDone)
  onSetDone.current = props.onSetDone
  const finished = props.setsPlanned !== null && props.setsDone >= props.setsPlanned && running === null
  const sound = useBeeper()

  const duration = (phase: Phase) =>
    phase === 'ready' ? readySeconds : phase === 'hang' ? timer.work : phase === 'rest' ? timer.restRep : timer.restSet
  const elapsed = running ? Math.max(0, (now - running.startedAt) / 1000) : 0
  const total = running ? duration(running.phase) : null
  const left = total === null ? null : total - elapsed

  function start() {
    sound.unlock()
    setShowSettings(false)
    setRunning({ phase: 'ready', rep: 1, startedAt: performance.now() })
  }

  function stop() {
    setRunning(null)
  }

  /** Ends the phase shown: a hang at `held` seconds (its full time, or when let go early). */
  function advance(current: Running, held: number) {
    const at = performance.now()
    if (current.phase !== 'hang') {
      sound.beep(1320, 0.35)
      navigator.vibrate?.(300)
      return setRunning({ ...nextPhase(timer, current.phase, current.rep), startedAt: at })
    }
    sound.beep(660, 0.5)
    navigator.vibrate?.([150, 80, 150])
    const next = nextPhase(timer, 'hang', current.rep)
    const early = timer.work !== null && held < timer.work
    if (next.phase === 'rest' && !early) return setRunning({ ...next, startedAt: at })
    // The set is over (all its hangs, or let go early).
    onSetDone.current(timer.reps === 1 ? Math.floor(held) : null)
    const last = props.setsPlanned !== null && props.setsDone + 1 >= props.setsPlanned
    setRunning(last ? null : { phase: 'setRest', rep: current.rep, startedAt: at })
  }

  // The clock: a tick every 100 ms while running; a phase with a length ends by itself, beeping its last 3 seconds.
  const lastBeep = useRef('')
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setNow(performance.now()), 100)
    return () => clearInterval(id)
  }, [running])
  useEffect(() => {
    if (!running || left === null) return
    if (left <= 0) return advance(running, total!)
    const second = Math.ceil(left)
    const key = `${running.startedAt}/${second}`
    if (running.phase !== 'hang' && second <= 3 && lastBeep.current !== key) {
      lastBeep.current = key
      sound.beep(880, 0.12)
    }
  })

  useWakeLock(props.open && running !== null)

  const plannedText = props.setsPlanned === null ? '' : ` of ${props.setsPlanned}`
  const setNumber = props.setsDone + (finished ? 0 : 1) // the set under way or next
  const shown = running === null ? null : left === null ? elapsed : left

  return (
    <Sheet
      open={props.open}
      onOpenChange={(open) => {
        if (!open) stop()
        props.onOpenChange(open)
      }}
    >
      <SheetContent
        side="bottom"
        className="mx-auto max-w-xl gap-0 pb-[env(safe-area-inset-bottom)] sm:rounded-t-xl"
        onOpenAutoFocus={focusSheet}
      >
        <div className="border-b px-4 py-3 pr-12">
          <SheetTitle>Timer: {props.name}</SheetTitle>
          <SheetDescription>{timerSummary(timer)}</SheetDescription>
        </div>
        <div className="flex flex-col items-center gap-2 px-4 py-6" aria-live="polite">
          <div className="text-sm text-muted-foreground tabular-nums">
            Set {setNumber}
            {plannedText}
            {running && timer.reps > 1 && running.phase !== 'setRest' && ` · hang ${running.rep} of ${timer.reps}`}
          </div>
          <div
            className={cn(
              'font-heading text-xl font-semibold',
              running?.phase === 'hang' ? 'text-primary' : 'text-muted-foreground',
            )}
          >
            {running ? phaseLabel[running.phase] : finished ? 'All sets done' : 'Ready when you are'}
          </div>
          <div
            role="timer"
            aria-label="Time"
            className={cn('text-7xl font-semibold tabular-nums', running?.phase === 'hang' && 'text-primary')}
          >
            {shown === null ? clock(timer.work ?? 0) : clock(shown)}
          </div>
          {props.load && <div className="text-sm text-muted-foreground">{props.load}</div>}
          {running && total !== null && (
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn('h-full rounded-full', running.phase === 'hang' ? 'bg-primary' : 'bg-muted-foreground/50')}
                style={{ width: `${Math.min(100, (elapsed / Math.max(total, 0.001)) * 100)}%` }}
              />
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 px-4 pb-4">
          {!running && (
            <Button size="lg" variant={finished ? 'outline' : 'default'} className="h-12" onClick={start}>
              <Play /> {finished ? 'One more set' : props.setsDone > 0 ? `Start set ${props.setsDone + 1}` : 'Start'}
            </Button>
          )}
          {running?.phase === 'hang' && (
            <Button size="lg" className="h-12" onClick={() => advance(running, Math.max(0, (performance.now() - running.startedAt) / 1000))}>
              <Square /> {timer.work === null ? 'Done' : 'Let go'}
            </Button>
          )}
          {running && running.phase !== 'hang' && (
            <Button size="lg" variant="outline" className="h-12" onClick={() => advance(running, 0)}>
              <SkipForward /> {running.phase === 'ready' ? 'Start now' : 'Skip rest'}
            </Button>
          )}
          {running && (
            <Button variant="ghost" onClick={stop}>
              Stop timer
            </Button>
          )}
          {!running && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              aria-expanded={showSettings}
              onClick={() => setShowSettings(!showSettings)}
            >
              <Settings2 /> Settings
            </Button>
          )}
          {!running && showSettings && <TimerSettings timer={timer} onSave={props.onSaveTimer} />}
          <p className="text-center text-xs text-muted-foreground">
            Each finished set is logged{timer.reps === 1 ? ' with the seconds held' : ''}.
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/** "10 s hang, 3:00 rest", "6 × 7 s on / 3 s off, 3:00 rest", "Count up, 2:00 rest". */
export function timerSummary(timer: Timer) {
  const rest = `${clock(timer.restSet)}${timer.restSet < 60 ? ' s' : ''} rest`
  if (timer.work === null) return `Count up until you stop, ${rest}`
  if (timer.reps === 1) return `${timer.work} s hang, ${rest}`
  return `${timer.reps} × ${timer.work} s on / ${timer.restRep} s off, ${rest}`
}

/** The timer's numbers, each saved when its field is left. Hang empty = count up. */
function TimerSettings(props: { timer: Timer; onSave: (timer: Timer) => void }) {
  const fields: { key: keyof Timer; label: string; min: number; empty?: boolean }[] = [
    { key: 'work', label: 'Hang (s, empty: count up)', min: 1, empty: true },
    { key: 'reps', label: 'Hangs per set', min: 1 },
    { key: 'restRep', label: 'Off between hangs (s)', min: 0 },
    { key: 'restSet', label: 'Rest between sets (s)', min: 0 },
  ]
  return (
    <div className="grid grid-cols-2 gap-3 rounded-lg bg-muted p-3">
      {fields.map((field) => (
        <NumberField
          key={`${field.key}/${props.timer[field.key]}`}
          label={field.label}
          value={props.timer[field.key]}
          onSave={(value) => {
            if (value === null && !field.empty) return false
            if (value !== null && value < field.min) return false
            props.onSave({ ...props.timer, [field.key]: value })
            return true
          }}
        />
      ))}
    </div>
  )
}

function NumberField(props: { label: string; value: number | null; onSave: (value: number | null) => boolean }) {
  const [text, setText] = useState(props.value === null ? '' : String(props.value))

  function save() {
    const trimmed = text.trim()
    const value = trimmed === '' ? null : /^\d{1,4}$/.test(trimmed) ? Number(trimmed) : undefined
    if (value === props.value) return
    if (value === undefined || !props.onSave(value)) setText(props.value === null ? '' : String(props.value))
  }

  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {props.label}
      <Input
        inputMode="numeric"
        className="h-9 bg-background tabular-nums"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
      />
    </label>
  )
}

/** Short beeps through Web Audio; unlock() on the tap that starts the timer, as phones only allow sound after one. */
function useBeeper() {
  const context = useRef<AudioContext | null>(null)
  return {
    unlock() {
      try {
        context.current ??= new AudioContext()
        void context.current.resume()
      } catch {
        context.current = null // no sound then; the screen and vibration still work
      }
    },
    beep(frequency: number, seconds: number) {
      const audio = context.current
      if (!audio) return
      try {
        const oscillator = audio.createOscillator()
        const gain = audio.createGain()
        oscillator.frequency.value = frequency
        gain.gain.setValueAtTime(0.3, audio.currentTime)
        gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + seconds)
        oscillator.connect(gain).connect(audio.destination)
        oscillator.start()
        oscillator.stop(audio.currentTime + seconds)
      } catch {
        // a beep less is no reason to stop the timer
      }
    },
  }
}

/** Keeps the screen on while active (where the browser can), and again after the app comes back to the front. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let ended = false
    const request = () =>
      navigator.wakeLock.request('screen').then(
        (sentinel) => (ended ? void sentinel.release() : (lock = sentinel)),
        () => {},
      )
    const onVisible = () => document.visibilityState === 'visible' && request()
    request()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [active])
}
