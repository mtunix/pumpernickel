// The hang timer's settings and phases, as pure functions (the screen is HangTimer.tsx).
import type { Timer } from '../../shared/training/rules.ts'
import type { Exercise } from './types.ts'

export type { Timer }

/** The rest between sets the plan's reps name, in seconds: "10 s, 3 min rest" (or "Pause", in German) → 180; null when they name none. */
export function plannedRest(plannedReps: string) {
  const rest = plannedReps.toLowerCase().match(/(\d+(?:[.,]\d+)?)\s*min\s*(?:rest|pause)/)
  return rest && Math.round(Number(rest[1].replace(',', '.')) * 60)
}

/**
 * The timer an exercise starts with: its saved one, else what the plan's reps say ("10 s, 3 min rest" → hang 10 s,
 * 3 min rest; "~10 min, 10 s on / 20 s off" → 20 hangs of 10 s with 20 s off), else count up with 2 min rest.
 */
export function timerFor(exercise: Pick<Exercise, 'timer'> | undefined, plannedReps: string): Timer {
  if (exercise?.timer) return exercise.timer
  const text = plannedReps.toLowerCase()
  const onOff = text.match(/(\d+)\s*s\s*on\s*\/\s*(\d+)\s*s\s*off/)
  if (onOff) {
    const work = Number(onOff[1])
    const restRep = Number(onOff[2])
    const minutes = text.match(/(\d+)\s*min(?!\s*(?:rest|pause))/)
    const reps = minutes ? Math.max(1, Math.round((Number(minutes[1]) * 60) / (work + restRep))) : 6
    return { work, reps, restRep, restSet: 180 }
  }
  const work = text.match(/^\s*(\d+)\s*s\b/)
  return {
    work: work ? Number(work[1]) : null,
    reps: 1,
    restRep: 0,
    restSet: plannedRest(plannedReps) ?? 120,
  }
}

/** Whether a card offers the timer: holds (seconds), exercises with a saved timer, or "s on / s off" in the plan. */
export const offersTimer = (exercise: Pick<Exercise, 'timer' | 'measure'> | undefined, plannedReps: string) =>
  exercise?.measure === 'seconds' || !!exercise?.timer || /\d+\s*s\s*on\s*\/\s*\d+\s*s\s*off/i.test(plannedReps)

export type Phase = 'ready' | 'hang' | 'rest' | 'setRest'

/** What comes after a phase ends: another hang of the set, the set's rest, or (after the set rest) a new set. */
export function nextPhase(timer: Timer, phase: Phase, rep: number): { phase: Phase; rep: number; seconds: number | null } {
  if (phase === 'ready' || phase === 'rest' || phase === 'setRest') return { phase: 'hang', rep: phase === 'rest' ? rep + 1 : 1, seconds: timer.work }
  if (rep < timer.reps) return { phase: 'rest', rep, seconds: timer.restRep }
  return { phase: 'setRest', rep, seconds: timer.restSet }
}

/** "3:00", "0:07", "45" for under a minute. */
export function clock(seconds: number) {
  const whole = Math.max(0, Math.ceil(seconds))
  if (whole < 60) return String(whole)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** A time in a text: "3:00", "45 s". */
export const clockText = (seconds: number) => `${clock(seconds)}${Math.ceil(seconds) < 60 ? ' s' : ''}`
