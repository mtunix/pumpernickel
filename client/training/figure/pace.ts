// How a movement is spread over its time: by the way the body really goes, so that no stretch of it is rushed through
// (the foot that steps ahead in a lunge, the trunk that rolls up in a sit-up), whatever t its `pose` puts it at. The
// stored poses are spread the same way, so none is far from the next and the drawing can blend them.
import { solve } from './skeleton.ts'
import { type Move, sides } from './types.ts'
import { type V, add, len, mul, sub } from './vec.ts'

/** Moments of a movement and how much of the whole way (0…1) is behind it at each; both rise. */
export type Pace = { times: number[]; way: number[] }

/** What the way is measured at: every joint, both ends of the feet, the hands and what they hold, and how both are turned. */
function marks(move: Move, t: number): V[] {
  const k = solve(move.pose(t))
  const all: V[] = [k.F.D.o, add(k.F.D.o, mul(k.F.D.X, 0.1)), k.spine(0).c, ...k.hands]
  for (const s of sides) {
    for (const name of ['S', 'F', 'K', 'A', 'W'] as const) all.push(k.F[`${name}${s}`].o)
    all.push(add(k.F[`A${s}`].o, k.shoe[s].ball), add(k.F[`A${s}`].o, k.shoe[s].heel))
    for (const axis of ['X', 'Z'] as const) all.push(add(k.F[`W${s}`].o, mul(k.F[`W${s}`][axis], 0.1)))
  }
  return all
}

export function paceOf(move: Move, samples = 72): Pace {
  if (move.kind === 'hold') return { times: [0, 1], way: [0, 1] }
  const there = move.kind === 'rep' || move.kind === 'lift'
  // (a repetition is looked at more closely at its ends, where a straight elbow or knee opens fastest)
  const times = Array.from({ length: samples + 1 }, (_, i) => (there ? (1 - Math.cos((i / samples) * Math.PI)) / 2 : i / samples))
  const places = times.map((t) => marks(move, t))
  // Between two moments: nearly what the mark that goes farthest does, but without a jump where another one takes over.
  const steps = times.slice(1).map((_, i) => places[i].reduce((all, p, m) => all + len(sub(places[i + 1][m], p)) ** 4, 0) ** 0.25)
  const whole = steps.reduce((a, b) => a + b, 0) || 1
  const way = [0]
  // A quarter goes by t itself, so that what is small (a finger that lets go) has its time too.
  for (const [i, step] of steps.entries()) way.push(way[i] + 0.75 * (step / whole) + 0.25 * (times[i + 1] - times[i]))
  return { times, way: way.map((w) => w / way.at(-1)!) }
}

/** The value of a line through (xs, ys) at x; xs rise. */
export function along(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number {
  let [a, b] = [0, xs.length - 1]
  while (b - a > 1) {
    const middle = (a + b) >> 1
    if (xs[middle] <= x) a = middle
    else b = middle
  }
  const u = Math.min(1, Math.max(0, (x - xs[a]) / (xs[b] - xs[a] || 1)))
  return ys[a] + (ys[b] - ys[a]) * u
}
