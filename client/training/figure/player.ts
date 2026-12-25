// When the figure is where in its movement: t (0…1, types.ts, Move) from the seconds it has played.
import type { Move } from './types.ts'
import { smooth } from './vec.ts'

/** The rest at the start and at the turning point, in seconds. */
const pause = 0.35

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
/** A soft start and end; on a long way only right at its ends. */
function eased(kind: Move['kind'], x: number) {
  if (kind !== 'path') return smooth(x)
  const soft = 0.04
  const area = (v: number) => (v < soft ? (v * v) / (2 * soft) : v - soft / 2)
  return x < 0.5 ? area(x) / (2 * area(0.5)) : 1 - area(1 - x) / (2 * area(0.5))
}
