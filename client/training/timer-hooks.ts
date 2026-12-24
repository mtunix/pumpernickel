// What the timers of the Training screen (HangTimer.tsx, day/RestBar.tsx) ask of the phone: beeps and a screen that
// stays on. (Vibrating is one call, navigator.vibrate.)
import { useEffect, useRef } from 'react'

export type Beeper = ReturnType<typeof useBeeper>

/** Short beeps through Web Audio; unlock() on the tap that starts the timer, as phones only allow sound after one. */
export function useBeeper() {
  const context = useRef<AudioContext | null>(null)
  useEffect(
    () => () => {
      void context.current?.close().catch(() => {}) // (a browser runs only a few at once)
      context.current = null
    },
    [],
  )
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
export function useWakeLock(active: boolean) {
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
