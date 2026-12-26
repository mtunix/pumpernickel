// When the figure is where in its movement: how much of its way is behind it (0…1, pace.ts) from the seconds it has
// played; of a loop and a hold, which keep their own time, t itself (types.ts, Move).
import type { Move } from './types.ts'

/** The rest at the start and at the turning point, in seconds. */
const pause = 0.25

export function positionAt(kind: Move['kind'], seconds: number, clock: number, rest = pause): number {
  const at = clock % seconds
  if (kind === 'loop') return at / seconds
  if (kind === 'hold') return (1 - Math.cos((at / seconds) * 2 * Math.PI)) / 2
  // The way against the weight is the quick one, the way back is slow, as the how-to texts ask.
  const moving = seconds - pause - rest
  const out = kind === 'path' ? moving / 2 : moving * (kind === 'lift' ? 0.4 : 0.6)
  if (at < pause) return 0
  if (at < pause + out) return eased(kind, (at - pause) / out)
  if (at < pause + out + rest) return 1
  return eased(kind, 1 - (at - pause - out - rest) / (moving - out))
}
/**
 * A soft start and end; on a long way only right at its ends. A repetition sets off the way a hand does by itself (the
 * way of least jerk): a straight elbow or knee opens fastest right at the start, and would snap open on a harder one.
 */
function eased(kind: Move['kind'], x: number) {
  if (kind !== 'path') return x ** 3 * (x * (6 * x - 15) + 10)
  const soft = 0.04
  const area = (v: number) => (v < soft ? (v * v) / (2 * soft) : v - soft / 2)
  return x < 0.5 ? area(x) / (2 * area(0.5)) : 1 - area(1 - x) / (2 * area(0.5))
}

/** The poses 1…`keys` in the order they are worked out: every other one first, with which it can already play. */
export function firstToLast(keys: number): { order: number[]; enough: number } {
  const all = Array.from({ length: keys }, (_, i) => i + 1)
  const rough = all.filter((i) => i % 2 === 0 || i === keys)
  return { order: [...rough, ...all.filter((i) => !rough.includes(i))], enough: rough.length }
}
